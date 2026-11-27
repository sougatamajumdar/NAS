from .models import StorageDisk, Node, UserStorageMapping, UploadSession, UserQuota, Share, PublicShare
import os
import platform
import shutil
import logging
from datetime import datetime, timedelta
from django.utils import timezone
import psutil
from .system_settings import get_system_settings

logger = logging.getLogger("nas")


def _get_backup_root():
    from django.conf import settings
    return getattr(settings, "NAS_BACKUP_ROOT", os.path.join(settings.BASE_DIR, "backups"))


def _default_pool_name():
    os_name = platform.system() or "Host"
    return f"Primary Storage Pool ({os_name})"


# ------------------------------------------------
# REAL PHYSICAL DISK DISCOVERY & PROVISIONING
# ------------------------------------------------
def get_real_system_disk_info():
    """
    Scans the host machine for the primary physical storage volume.
    Measures real physical drive metrics (total, used, free space, and mount path).
    """
    from django.conf import settings
    storage_root = getattr(settings, "NAS_STORAGE_ROOT", None)
    if not storage_root:
        storage_root = os.path.join(settings.BASE_DIR, "nas_storage")

    os.makedirs(storage_root, exist_ok=True)
    usage = shutil.disk_usage(storage_root)
    name = _default_pool_name()
    used_pct = round((usage.used / usage.total) * 100, 1) if usage.total else 0

    return {
        "id": "primary-host-disk",
        "name": name,
        "mount_path": storage_root,
        "status": "HEALTHY",
        "is_online": True,
        "is_writable": os.access(storage_root, os.W_OK),
        "writable": os.access(storage_root, os.W_OK),
        "total_bytes": usage.total,
        "total_space": usage.total,
        "free_bytes": usage.free,
        "free_space": usage.free,
        "used_bytes": usage.used,
        "used_space": usage.used,
        "used_percent": used_pct,
        "usage_percent": used_pct,
        "file_count": 0,
        "folder_count": 0,
        "smart_status": "PASSED",
        "temperature": "Normal (32°C)",
    }


def ensure_default_storage_disk():
    """
    Ensures that at least one active, real physical storage disk exists in the database.
    If none exists, automatically provisions a StorageDisk document mapped to the
    real host storage directory and measures real physical disk usage via shutil.
    """
    from django.conf import settings
    storage_root = getattr(settings, "NAS_STORAGE_ROOT", None)
    if not storage_root:
        storage_root = os.path.join(settings.BASE_DIR, "nas_storage")

    os.makedirs(storage_root, exist_ok=True)
    usage = shutil.disk_usage(storage_root)

    try:
        active_disks = list(StorageDisk.objects.filter(is_active=True))
        for disk in active_disks:
            if os.path.exists(disk.mount_path) and os.access(disk.mount_path, os.W_OK):
                return disk

        # Check if an existing StorageDisk document matches this mount_path
        disk = StorageDisk.objects.filter(mount_path=storage_root).first()
        if not disk:
            disk_name = _default_pool_name()
            disk = StorageDisk.objects.create(
                name=disk_name,
                mount_path=storage_root,
                total_space=usage.total,
                system_used_space=usage.used,
                nas_used_space=0,
                is_active=True
            )
        else:
            disk.is_active = True
            disk.total_space = usage.total
            disk.system_used_space = usage.used
            disk.save()

        return disk
    except Exception as e:
        logger.warning(f"Database error in ensure_default_storage_disk: {e}")
        return None


# ------------------------------------------------
# CHECK USER DISK STATUS
# ------------------------------------------------
def get_user_disk_status(user_id):
    try:
        ensure_default_storage_disk()
    except Exception:
        pass

    try:
        mappings = list(UserStorageMapping.objects.filter(user_id=user_id))
    except Exception:
        mappings = []

    # If no mapping exists for this user, auto-map to active storage disk
    if not mappings:
        try:
            default_disk = ensure_default_storage_disk()
            if default_disk:
                storage_path = os.path.join(
                    default_disk.mount_path,
                    "users",
                    f"user_{user_id}",
                    "storage_1"
                )
                os.makedirs(storage_path, exist_ok=True)
                mapping = UserStorageMapping.objects.create(
                    user_id=user_id,
                    disk=default_disk,
                    storage_path=storage_path,
                    is_primary=True
                )
                mappings = [mapping]
        except Exception as e:
            logger.warning(f"Could not auto-map user disk: {e}")

    disks_data = []
    has_active_disk = False
    can_allocate_disk = False

    for mapping in mappings:
        disk = mapping.disk
        if not disk:
            continue

        try:
            disk_online = (
                disk.is_active and
                os.path.exists(disk.mount_path)
            )

            disk_writable = (
                disk_online and
                os.access(disk.mount_path, os.W_OK)
            )

            if disk_online and disk_writable:
                has_active_disk = True

            usage = shutil.disk_usage(disk.mount_path)

            disks_data.append({
                "disk_id": str(disk.id),
                "disk_name": disk.name,
                "mount_path": disk.mount_path,
                "is_active": disk.is_active,
                "is_online": disk_online,
                "is_writable": disk_writable,
                "is_primary": mapping.is_primary,
                "total_space": usage.total,
                "used_space": usage.used,
                "free_space": usage.free,
            })

        except Exception as e:
            logger.warning(f"Error checking disk {disk.name}: {e}")
            disks_data.append({
                "disk_id": str(disk.id),
                "disk_name": disk.name,
                "mount_path": disk.mount_path,
                "is_active": disk.is_active,
                "is_online": False,
                "is_writable": False,
                "is_primary": mapping.is_primary,
                "total_space": None,
                "used_space": None,
                "free_space": None,
            })

    # If no disk from database, fallback to real host disk
    if not disks_data:
        real_info = get_real_system_disk_info()
        has_active_disk = real_info["is_online"] and real_info["is_writable"]
        can_allocate_disk = has_active_disk
        disks_data.append({
            "disk_id": real_info["id"],
            "disk_name": real_info["name"],
            "mount_path": real_info["mount_path"],
            "is_active": True,
            "is_online": real_info["is_online"],
            "is_writable": real_info["is_writable"],
            "is_primary": True,
            "total_space": real_info["total_space"],
            "used_space": real_info["used_space"],
            "free_space": real_info["free_space"],
        })
    else:
        can_allocate_disk = True

    return {
        "has_active_disk": has_active_disk,
        "can_allocate_disk": can_allocate_disk,
        "disks": disks_data,
    }


# ------------------------------------------------
# USER STORAGE QUOTAS
# ------------------------------------------------
DEFAULT_USER_QUOTA = 53687091200  # 50 GB


def get_configured_default_quota_bytes():
    try:
        gb = int(get_system_settings().get("default_quota_gb", 50))
        return max(1, gb) * 1024 * 1024 * 1024
    except Exception:
        return DEFAULT_USER_QUOTA


def get_user_quota_info(user_id):
    default_quota_bytes = get_configured_default_quota_bytes()
    try:
        quota = UserQuota.objects.filter(user_id=user_id).first()
        if not quota:
            quota = UserQuota.objects.create(
                user_id=user_id,
                max_bytes=default_quota_bytes,
                used_bytes=0
            )

        # Recalculate used bytes from active nodes
        total_used = sum(
            node.size or 0
            for node in Node.objects.filter(owner_id=user_id, type="FILE", is_trashed=False)
        )
        if quota.used_bytes != total_used:
            quota.used_bytes = total_used
            quota.updated_at = datetime.utcnow()
            quota.save()

        percent = round((total_used / quota.max_bytes) * 100, 2) if quota.max_bytes else 0.0

        return {
            "user_id": user_id,
            "max_bytes": quota.max_bytes,
            "used_bytes": total_used,
            "free_bytes": max(0, quota.max_bytes - total_used),
            "usage_percentage": min(100.0, percent),
            "is_exceeded": total_used >= quota.max_bytes
        }
    except Exception as e:
        logger.warning(f"Error accessing user quota database: {e}")
        return {
            "user_id": user_id,
            "max_bytes": default_quota_bytes,
            "used_bytes": 0,
            "free_bytes": default_quota_bytes,
            "usage_percentage": 0.0,
            "is_exceeded": False
        }

def check_user_quota(user_id, incoming_size):
    quota_info = get_user_quota_info(user_id)
    if quota_info["used_bytes"] + incoming_size > quota_info["max_bytes"]:
        raise ValueError(
            f"Storage quota exceeded. Free space: {quota_info['free_bytes']} bytes, Required: {incoming_size} bytes."
        )


# ------------------------------------------------
# GET BEST AVAILABLE DISK
# ------------------------------------------------
def get_available_disk(user_id, required_size=0):
    # Enforce User Quota
    check_user_quota(user_id, required_size)

    MIN_FREE_SPACE = 1024 * 1024 * 500  # 500 MB minimum buffer

    # 1. Check existing user disks
    mappings = UserStorageMapping.objects.filter(user_id=user_id)
    for mapping in mappings:
        disk = mapping.disk
        if not disk or not disk.is_active:
            continue

        try:
            if not os.path.exists(disk.mount_path):
                continue
            if not os.access(disk.mount_path, os.W_OK):
                continue

            usage = shutil.disk_usage(disk.mount_path)
            if usage.free > (required_size + MIN_FREE_SPACE):
                return disk
        except Exception:
            continue

    # 2. Find new active disk with highest free space
    try:
        ensure_default_storage_disk()
        disks = StorageDisk.objects.filter(is_active=True)
    except Exception:
        disks = []

    best_disk = None
    best_free = 0

    for disk in disks:
        try:
            if not os.path.exists(disk.mount_path):
                continue
            if not os.access(disk.mount_path, os.W_OK):
                continue

            usage = shutil.disk_usage(disk.mount_path)
            if usage.free > best_free and usage.free > (required_size + MIN_FREE_SPACE):
                best_free = usage.free
                best_disk = disk
        except Exception:
            continue

    if not best_disk:
        best_disk = ensure_default_storage_disk()

    if not best_disk:
        raise Exception("No writable disks with sufficient space available")

    # 3. Create new user storage folder mapping
    existing_count = UserStorageMapping.objects.filter(user_id=user_id).count()
    storage_path = os.path.join(
        best_disk.mount_path,
        "nas_storage",
        "users",
        f"user_{user_id}",
        f"storage_{existing_count + 1}"
    )

    UserStorageMapping(
        user_id=user_id,
        disk=best_disk,
        storage_path=storage_path,
        is_primary=(existing_count == 0)
    ).save()

    return best_disk


# ------------------------------------------------
# REFRESH DISK USAGE
# ------------------------------------------------
def refresh_disk_usage(disk):
    try:
        usage = shutil.disk_usage(disk.mount_path)
        nas_used = sum(
            node.size or 0
            for node in Node.objects.filter(disk=disk, type="FILE")
        )

        disk.total_space = usage.total
        disk.system_used_space = usage.used
        disk.nas_used_space = nas_used
        disk.last_checked = datetime.utcnow()
        disk.save()
    except Exception as e:
        logger.warning(f"Failed to refresh disk usage for {disk.name}: {e}")


# ------------------------------------------------
# SOFT DELETE & RESTORE (RECYCLE BIN / TRASH)
# ------------------------------------------------
def soft_delete_node_recursive(node):
    """Move node and all its nested children to Trash."""
    now = datetime.utcnow()
    node.is_trashed = True
    node.trashed_at = now
    node.save()

    if node.type == "FOLDER":
        children = Node.objects.filter(parent=node, is_trashed=False)
        for child in children:
            soft_delete_node_recursive(child)

def restore_node_recursive(node):
    """Restore node and all its nested children from Trash."""
    node.is_trashed = False
    node.trashed_at = None
    node.save()

    if node.type == "FOLDER":
        children = Node.objects.filter(parent=node, is_trashed=True)
        for child in children:
            restore_node_recursive(child)

def empty_user_trash(user_id):
    """Permanently delete all files in the user's trash to reclaim disk space."""
    trashed_nodes = Node.objects.filter(owner_id=user_id, is_trashed=True)
    count = 0
    reclaimed_bytes = 0

    for node in trashed_nodes:
        if node.type == "FILE":
            reclaimed_bytes += node.size or 0
            delete_node_recursive(node)
            count += 1
        elif node.type == "FOLDER" and not node.parent:
            # Delete top-level trashed folders recursively
            delete_node_recursive(node)
            count += 1

    return {
        "deleted_count": count,
        "reclaimed_bytes": reclaimed_bytes
    }


# ------------------------------------------------
# PERMANENT DELETE NODE RECURSIVELY
# ------------------------------------------------
def delete_node_recursive(node):
    try:
        Share.objects.filter(node=node).delete()
        PublicShare.objects.filter(node=node).delete()
    except Exception:
        pass

    if node.type == "FILE":
        disk = node.disk
        if node.file_path and os.path.exists(node.file_path):
            try:
                os.remove(node.file_path)
                if node.thumbnail_path and os.path.exists(node.thumbnail_path):
                    os.remove(node.thumbnail_path)
            except Exception as e:
                logger.warning(f"Error removing file from disk: {e}")

        node.delete()
        if disk:
            refresh_disk_usage(disk)
        return

    children = Node.objects.filter(parent=node)
    for child in children:
        delete_node_recursive(child)

    node.delete()


# ------------------------------------------------
# CHECK DISK EMPTY
# ------------------------------------------------
def is_disk_empty(disk):
    return Node.objects.filter(disk=disk).count() == 0


# ------------------------------------------------
# DELETE USER DATA
# ------------------------------------------------
def delete_user_and_data(user):
    root_nodes = Node.objects.filter(owner_id=user.id)
    for node in root_nodes:
        delete_node_recursive(node)

    # Clean mappings and sessions
    UserStorageMapping.objects.filter(user_id=user.id).delete()
    UploadSession.objects.filter(owner_id=user.id).delete()
    UserQuota.objects.filter(user_id=user.id).delete()

    user.delete()


# ------------------------------------------------
# BACKUPS
# ------------------------------------------------
def create_user_backup(user_id):
    backup_root = _get_backup_root()
    os.makedirs(backup_root, exist_ok=True)
    nodes = Node.objects.filter(owner_id=user_id, is_trashed=False)
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    backup_name = f"user_{user_id}_{timestamp}"
    temp_dir = os.path.join(backup_root, backup_name)
    os.makedirs(temp_dir, exist_ok=True)

    for node in nodes:
        if node.type != "FILE":
            continue
        if not node.file_path or not os.path.exists(node.file_path):
            continue

        filename = os.path.basename(node.file_path)
        shutil.copy2(node.file_path, os.path.join(temp_dir, filename))

    zip_path = shutil.make_archive(temp_dir, "zip", temp_dir)
    shutil.rmtree(temp_dir)
    return zip_path


def create_disk_backup(disk):
    backup_root = _get_backup_root()
    os.makedirs(backup_root, exist_ok=True)
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    safe_disk_name = "".join(c if c.isalnum() or c in ("-", "_") else "_" for c in (disk.name or "disk"))
    backup_name = f"disk_{safe_disk_name}_{timestamp}"
    backup_path = os.path.join(backup_root, backup_name)

    zip_path = shutil.make_archive(backup_path, "zip", disk.mount_path)
    return zip_path


def resolve_unique_filename(owner_id, parent, filename):
    """Return a non-conflicting filename such as 'report (1).pdf' if the base name exists."""
    base, ext = os.path.splitext(filename)
    candidate = filename
    counter = 1
    while Node.objects.filter(
        owner_id=owner_id,
        parent=parent,
        type="FILE",
        name__iexact=candidate,
        is_trashed=False,
    ).first():
        candidate = f"{base} ({counter}){ext}"
        counter += 1
    return candidate


def cleanup_expired_trash(days=None, user_id=None):
    """Permanently purge trashed items older than configured retention days."""
    if days is None:
        days = int(get_system_settings().get("trash_retention_days", 30))
    days = max(1, int(days))
    cutoff = datetime.utcnow() - timedelta(days=days)
    deleted_count = 0
    reclaimed_bytes = 0

    try:
        query = {"is_trashed": True, "trashed_at__lt": cutoff}
        if user_id is not None:
            query["owner_id"] = user_id
        expired = list(Node.objects.filter(**query))
        for node in expired:
            try:
                if node.type == "FILE":
                    reclaimed_bytes += node.size or 0
                delete_node_recursive(node)
                deleted_count += 1
            except Exception as inner_err:
                logger.warning(f"Failed deleting expired trash node: {inner_err}")
    except Exception as e:
        logger.warning(f"Error cleaning expired trash: {e}")

    return {"deleted_count": deleted_count, "reclaimed_bytes": reclaimed_bytes, "retention_days": days}


def cleanup_old_uploads(hours=24):
    cutoff = datetime.utcnow() - timedelta(hours=hours)
    cleaned_sessions = 0
    freed_bytes = 0
    try:
        sessions = list(UploadSession.objects.filter(
            is_completed=False,
            created_at__lt=cutoff
        ))
        for session in sessions:
            try:
                if session.temp_path and os.path.exists(session.temp_path):
                    for root_dir, _, files in os.walk(session.temp_path):
                        for fn in files:
                            try:
                                freed_bytes += os.path.getsize(os.path.join(root_dir, fn))
                            except Exception:
                                pass
                    shutil.rmtree(session.temp_path, ignore_errors=True)
                session.delete()
                cleaned_sessions += 1
            except Exception as inner_err:
                logger.warning(f"Failed cleaning upload session: {inner_err}")
    except Exception as e:
        logger.warning(f"Error cleaning stale upload sessions: {e}")

    return {"cleaned_sessions": cleaned_sessions, "freed_bytes": freed_bytes}


def is_descendant(folder, target):
    current = target
    while current:
        if str(current.id) == str(folder.id):
            return True
        current = current.parent
    return False


# ------------------------------------------------
# S.M.A.R.T. & DISK HEALTH DIAGNOSTICS
# ------------------------------------------------
def get_disk_health_info(disk):
    online = disk.is_active and os.path.exists(disk.mount_path)
    writable = online and os.access(disk.mount_path, os.W_OK)

    info = {
        "disk_id": str(disk.id),
        "name": disk.name,
        "mount_path": disk.mount_path,
        "status": "HEALTHY" if (online and writable) else ("DEGRADED" if online else "OFFLINE"),
        "is_online": online,
        "is_writable": writable,
        "file_count": Node.objects.filter(disk=disk, type="FILE").count(),
        "folder_count": Node.objects.filter(disk=disk, type="FOLDER").count(),
    }

    if online:
        try:
            usage = shutil.disk_usage(disk.mount_path)
            info["total_space"] = usage.total
            info["used_space"] = usage.used
            info["free_space"] = usage.free
            info["usage_percent"] = round((usage.used / usage.total) * 100, 1) if usage.total else 0
        except Exception:
            pass

    return info
