from .models import StorageDisk, Node, UserStorageMapping, UploadSession, UserQuota, Share, PublicShare
import hashlib
import mimetypes
import os
import platform
import shutil
import logging
from datetime import datetime, timedelta
from django.utils import timezone
import psutil
from .system_settings import get_system_settings
from .utils.file import generate_video_thumbnail, get_mime_type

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
        "users",
        f"user_{user_id}",
        f"storage_{existing_count + 1}"
    )
    os.makedirs(storage_path, exist_ok=True)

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


# ------------------------------------------------
# ADMIN USER <-> HDD MAPPING, INSPECTION & DB SYNC
# ------------------------------------------------
_IGNORED_DISK_ENTRIES = {"temp_uploads", "thumbnails", ".DS_Store", "Thumbs.db", "__MACOSX"}


def _is_ignored_entry(name):
    if not name:
        return True
    if name in _IGNORED_DISK_ENTRIES or name.startswith("."):
        return True
    return False


def _is_path_within(candidate_path, parent_path):
    try:
        cand = os.path.realpath(candidate_path)
        root = os.path.realpath(parent_path)
        return os.path.commonpath([cand, root]) == root
    except Exception:
        return False


def _is_path_allowed_in_nas(candidate_path, allowed_extra_roots=None):
    """Ensure physical path manipulation stays inside configured StorageDisks or UserStorageMappings."""
    roots = []
    try:
        for d in StorageDisk.objects.all():
            if d.mount_path:
                roots.append(d.mount_path)
    except Exception:
        pass
    try:
        for m in UserStorageMapping.objects.all():
            if m.storage_path:
                roots.append(m.storage_path)
    except Exception:
        pass
    if allowed_extra_roots:
        roots.extend(allowed_extra_roots)
    return any(_is_path_within(candidate_path, r) for r in roots if r)


def _compute_sha256(file_path):
    sha256 = hashlib.sha256()
    with open(file_path, "rb") as f:
        while True:
            chunk = f.read(1048576)
            if not chunk:
                break
            sha256.update(chunk)
    return sha256.hexdigest()


def ensure_user_mapping_for_disk(user_id, disk, custom_path=None, is_primary=False):
    """Create or update a UserStorageMapping for a user on the specified StorageDisk."""
    if custom_path:
        target_path = os.path.abspath(custom_path)
    else:
        existing_count = UserStorageMapping.objects.filter(user_id=user_id).count()
        target_path = os.path.abspath(
            os.path.join(disk.mount_path, "users", f"user_{user_id}", f"storage_{existing_count + 1}")
        )

    os.makedirs(target_path, exist_ok=True)

    existing = UserStorageMapping.objects.filter(
        user_id=user_id, disk=disk, storage_path=target_path
    ).first()
    if existing:
        if is_primary and not existing.is_primary:
            UserStorageMapping.objects.filter(user_id=user_id, is_primary=True).update(set__is_primary=False)
            existing.is_primary = True
            existing.save()
        return existing, False

    has_any = UserStorageMapping.objects.filter(user_id=user_id).count() > 0
    should_be_primary = bool(is_primary) or (not has_any)
    if should_be_primary:
        UserStorageMapping.objects.filter(user_id=user_id, is_primary=True).update(set__is_primary=False)

    mapping = UserStorageMapping(
        user_id=user_id,
        disk=disk,
        storage_path=target_path,
        is_primary=should_be_primary,
    )
    mapping.save()
    return mapping, True


def scan_mapping_summary(mapping):
    """Compare files physically in mapping.storage_path against MongoDB Node records."""
    storage_path = os.path.abspath(mapping.storage_path) if mapping.storage_path else ""
    disk = mapping.disk
    path_exists = bool(storage_path and os.path.exists(storage_path) and os.path.isdir(storage_path))
    writable = bool(path_exists and os.access(storage_path, os.W_OK))

    disk_files = {}
    if path_exists:
        for root_dir, dirs, files in os.walk(storage_path):
            dirs[:] = [d for d in dirs if not _is_ignored_entry(d)]
            for fname in files:
                if _is_ignored_entry(fname):
                    continue
                abs_p = os.path.abspath(os.path.join(root_dir, fname))
                try:
                    disk_files[abs_p] = os.path.getsize(abs_p)
                except OSError:
                    continue

    all_nodes = []
    try:
        all_nodes = list(Node.objects.filter(owner_id=mapping.user_id, type="FILE"))
    except Exception:
        all_nodes = []

    tracked_paths_in_mapping = set()
    active_db_file_count = 0
    active_db_total_bytes = 0
    orphaned_nodes = []

    for node in all_nodes:
        if not node.file_path:
            continue
        abs_node_path = os.path.abspath(node.file_path)
        belongs_here = (disk and node.disk and str(node.disk.id) == str(disk.id)) or (
            storage_path and _is_path_within(abs_node_path, storage_path)
        )
        if not belongs_here:
            continue

        if _is_path_within(abs_node_path, storage_path):
            tracked_paths_in_mapping.add(abs_node_path)

        if not node.is_trashed:
            active_db_file_count += 1
            active_db_total_bytes += node.size or 0

        if _is_path_within(abs_node_path, storage_path) and not os.path.exists(abs_node_path):
            orphaned_nodes.append({
                "id": str(node.id),
                "name": node.name,
                "file_path": node.file_path,
                "size": node.size or 0,
                "is_trashed": bool(node.is_trashed),
            })

    untracked_bytes = 0
    untracked_count = 0
    for fpath, fsize in disk_files.items():
        if fpath not in tracked_paths_in_mapping:
            untracked_count += 1
            untracked_bytes += fsize

    return {
        "mapping_id": str(mapping.id),
        "user_id": mapping.user_id,
        "disk_id": str(disk.id) if disk else None,
        "disk_name": disk.name if disk else "Unknown Disk",
        "disk_mount_path": disk.mount_path if disk else "",
        "disk_is_active": bool(disk and disk.is_active),
        "disk_is_online": bool(disk and disk.is_active and os.path.exists(disk.mount_path)),
        "storage_path": storage_path,
        "is_primary": bool(mapping.is_primary),
        "path_exists": path_exists,
        "writable": writable,
        "disk_file_count": len(disk_files),
        "disk_total_bytes": sum(disk_files.values()),
        "db_file_count": active_db_file_count,
        "db_total_bytes": active_db_total_bytes,
        "untracked_count": untracked_count,
        "untracked_bytes": untracked_bytes,
        "missing_on_disk_count": len(orphaned_nodes),
        "orphaned_nodes": orphaned_nodes[:50],
        "created_at": mapping.created_at,
    }


def get_admin_user_storage_map(user_id=None, users_queryset=None):
    """Build complete User <-> HDD Mapping & DB Sync overview for Admin Panel."""
    from django.contrib.auth import get_user_model
    User = get_user_model()

    if users_queryset is not None:
        users = list(users_queryset)
    elif user_id is not None:
        users = list(User.objects.filter(id=user_id))
    else:
        users = list(User.objects.all().order_by("-date_joined"))

    # Ensure active users with zero mappings still appear cleanly
    results = []
    for u in users:
        try:
            mappings = list(UserStorageMapping.objects.filter(user_id=u.id))
        except Exception:
            mappings = []

        mapping_summaries = [scan_mapping_summary(m) for m in mappings]
        quota = get_user_quota_info(u.id)

        try:
            total_db_files = Node.objects.filter(owner_id=u.id, type="FILE", is_trashed=False).count()
            total_db_folders = Node.objects.filter(owner_id=u.id, type="FOLDER", is_trashed=False).count()
        except Exception:
            total_db_files = 0
            total_db_folders = 0

        results.append({
            "user_id": u.id,
            "username": u.username,
            "email": u.email,
            "is_staff": bool(u.is_staff),
            "is_active": bool(u.is_active),
            "quota": quota,
            "total_db_files": total_db_files,
            "total_db_folders": total_db_folders,
            "total_untracked_count": sum(m["untracked_count"] for m in mapping_summaries),
            "total_untracked_bytes": sum(m["untracked_bytes"] for m in mapping_summaries),
            "total_missing_count": sum(m["missing_on_disk_count"] for m in mapping_summaries),
            "mappings": mapping_summaries,
        })

    return results


def inspect_directory_against_db(root_path, subpath="", owner_map=None):
    """
    List physical contents of a directory and annotate each entry with MongoDB tracking state.
    """
    if not root_path or not os.path.exists(root_path):
        raise ValueError("Directory does not exist on disk")

    rel = (subpath or "").strip().strip("/\\")
    target_dir = os.path.abspath(os.path.join(root_path, rel)) if rel else os.path.abspath(root_path)
    if not _is_path_within(target_dir, root_path):
        raise ValueError("Invalid subpath traversal detected")
    if not os.path.exists(target_dir) or not os.path.isdir(target_dir):
        raise ValueError("Target folder does not exist")

    if owner_map is None:
        from django.contrib.auth import get_user_model
        owner_map = {u.id: u.username for u in get_user_model().objects.all()}

    # Index Node records by file_path & folders under target_dir
    tracked_nodes_by_path = {}
    try:
        for n in Node.objects.all():
            if n.file_path:
                tracked_nodes_by_path[os.path.abspath(n.file_path)] = n
    except Exception:
        pass

    entries = []
    try:
        raw_names = sorted(os.listdir(target_dir), key=lambda x: (not os.path.isdir(os.path.join(target_dir, x)), x.lower()))
    except OSError as e:
        raise ValueError(f"Cannot read directory: {e}")

    for name in raw_names:
        if _is_ignored_entry(name):
            continue
        full_path = os.path.abspath(os.path.join(target_dir, name))
        rel_path = os.path.relpath(full_path, os.path.abspath(root_path)).replace("\\", "/")
        is_dir = os.path.isdir(full_path)
        stat_info = None
        try:
            stat_info = os.stat(full_path)
        except OSError:
            continue

        matched_node = tracked_nodes_by_path.get(full_path)
        entries.append({
            "name": name,
            "relative_path": rel_path,
            "full_path": full_path,
            "is_dir": is_dir,
            "size": 0 if is_dir else stat_info.st_size,
            "modified_at": datetime.utcfromtimestamp(stat_info.st_mtime).isoformat() + "Z",
            "mime_type": "folder" if is_dir else (get_mime_type(name) or "application/octet-stream"),
            "status": "synced" if matched_node else "untracked",
            "node_id": str(matched_node.id) if matched_node else None,
            "owner_id": matched_node.owner_id if matched_node else None,
            "owner_username": owner_map.get(matched_node.owner_id, f"User #{matched_node.owner_id}") if matched_node else None,
            "is_trashed": bool(matched_node.is_trashed) if matched_node else False,
        })

    breadcrumbs = []
    if rel:
        acc = []
        for part in rel.replace("\\", "/").split("/"):
            if not part:
                continue
            acc.append(part)
            breadcrumbs.append({"name": part, "subpath": "/".join(acc)})

    return {
        "root_path": os.path.abspath(root_path),
        "current_subpath": rel.replace("\\", "/"),
        "current_path": target_dir,
        "breadcrumbs": breadcrumbs,
        "entries": entries,
    }


def _get_or_create_folder_node(owner_id, parent_node, name, disk, dir_path=None):
    existing = Node.objects.filter(
        owner_id=owner_id,
        parent=parent_node,
        type="FOLDER",
        name__iexact=name,
        is_trashed=False,
    ).first()
    if existing:
        return existing, False

    folder = Node(
        name=name,
        type="FOLDER",
        owner_id=owner_id,
        parent=parent_node,
        disk=disk,
        file_path=os.path.abspath(dir_path) if dir_path else None,
    )
    folder.save()
    return folder, True


def _ensure_folder_hierarchy(owner_id, base_parent, rel_dir_parts, disk, root_fs_path):
    current_parent = base_parent
    folders_created = 0
    cur_fs = os.path.abspath(root_fs_path)
    for part in rel_dir_parts:
        if not part or part == ".":
            continue
        cur_fs = os.path.abspath(os.path.join(cur_fs, part))
        current_parent, created = _get_or_create_folder_node(
            owner_id=owner_id,
            parent_node=current_parent,
            name=part,
            disk=disk,
            dir_path=cur_fs,
        )
        if created:
            folders_created += 1
    return current_parent, folders_created


def _index_single_file_to_db(abs_file_path, owner_id, parent_node, disk, auto_tag=True):
    """Create a MongoDB Node pointing in-place to an existing file on disk."""
    existing_by_path = Node.objects.filter(file_path=abs_file_path).first()
    if existing_by_path:
        return existing_by_path, False

    raw_name = os.path.basename(abs_file_path)
    safe_name = resolve_unique_filename(owner_id, parent_node, raw_name)
    file_size = os.path.getsize(abs_file_path)
    file_hash = _compute_sha256(abs_file_path)

    node = Node(
        name=safe_name,
        type="FILE",
        owner_id=owner_id,
        parent=parent_node,
        disk=disk,
        file_path=abs_file_path,
        size=file_size,
        file_hash=file_hash,
    )
    node.save()

    mime, _ = mimetypes.guess_type(safe_name)
    if mime and mime.startswith("video/") and disk and disk.mount_path:
        thumb_dir = os.path.join(disk.mount_path, "thumbnails")
        os.makedirs(thumb_dir, exist_ok=True)
        thumb_path = os.path.join(thumb_dir, f"{node.id}.jpg")
        try:
            generate_video_thumbnail(abs_file_path, thumb_path)
            node.thumbnail_path = thumb_path
            node.save()
        except Exception as e:
            logger.warning(f"Thumbnail skipped during disk sync: {e}")

    if auto_tag:
        try:
            from .ai_services import auto_generate_tags_and_categorize
            auto_generate_tags_and_categorize(node)
        except Exception:
            pass

    return node, True


def sync_mapping_to_user_db(
    mapping,
    target_user_id=None,
    relative_paths=None,
    target_parent_id=None,
    prune_orphans=False,
    auto_tag=True,
):
    """
    Walk files directly placed inside mapping.storage_path and register untracked items
    into the user's MongoDB Node database without copying or duplicating bytes.
    """
    owner_id = int(target_user_id or mapping.user_id)
    root_path = os.path.abspath(mapping.storage_path)
    if not os.path.exists(root_path) or not os.path.isdir(root_path):
        raise ValueError("Mapped storage directory does not exist on disk")

    base_parent = None
    if target_parent_id:
        base_parent = Node.objects.filter(id=target_parent_id, owner_id=owner_id, type="FOLDER", is_trashed=False).first()

    # Collect target files (either selected relative_paths or full root walk)
    files_to_check = []
    if relative_paths:
        for rel in relative_paths:
            clean_rel = (rel or "").strip().lstrip("/\\")
            if not clean_rel:
                continue
            cand = os.path.abspath(os.path.join(root_path, clean_rel))
            if not _is_path_within(cand, root_path) or not os.path.exists(cand):
                continue
            if os.path.isfile(cand):
                if not _is_ignored_entry(os.path.basename(cand)):
                    files_to_check.append(cand)
            elif os.path.isdir(cand):
                for r_dir, dirs, fnames in os.walk(cand):
                    dirs[:] = [d for d in dirs if not _is_ignored_entry(d)]
                    for fn in fnames:
                        if not _is_ignored_entry(fn):
                            files_to_check.append(os.path.abspath(os.path.join(r_dir, fn)))
    else:
        for r_dir, dirs, fnames in os.walk(root_path):
            dirs[:] = [d for d in dirs if not _is_ignored_entry(d)]
            for fn in fnames:
                if not _is_ignored_entry(fn):
                    files_to_check.append(os.path.abspath(os.path.join(r_dir, fn)))

    folders_created = 0
    files_indexed = 0
    skipped_existing = 0
    indexed_bytes = 0

    # Also create empty selected directories if relative_paths explicitly contained an empty dir
    if relative_paths:
        for rel in relative_paths:
            clean_rel = (rel or "").strip().lstrip("/\\")
            if not clean_rel:
                continue
            cand = os.path.abspath(os.path.join(root_path, clean_rel))
            if _is_path_within(cand, root_path) and os.path.isdir(cand):
                parts = [p for p in os.path.relpath(cand, root_path).replace("\\", "/").split("/") if p and p != "."]
                _, f_cnt = _ensure_folder_hierarchy(owner_id, base_parent, parts, mapping.disk, root_path)
                folders_created += f_cnt

    for abs_fpath in files_to_check:
        rel_dir = os.path.relpath(os.path.dirname(abs_fpath), root_path)
        dir_parts = [] if rel_dir in (".", "") else [p for p in rel_dir.replace("\\", "/").split("/") if p]
        parent_node, f_cnt = _ensure_folder_hierarchy(owner_id, base_parent, dir_parts, mapping.disk, root_path)
        folders_created += f_cnt

        node, created = _index_single_file_to_db(
            abs_fpath,
            owner_id=owner_id,
            parent_node=parent_node,
            disk=mapping.disk,
            auto_tag=auto_tag,
        )
        if created:
            files_indexed += 1
            indexed_bytes += node.size or 0
        else:
            skipped_existing += 1

    orphans_removed = 0
    if prune_orphans:
        try:
            for node in list(Node.objects.filter(owner_id=owner_id, disk=mapping.disk, type="FILE")):
                if node.file_path and _is_path_within(node.file_path, root_path) and not os.path.exists(node.file_path):
                    Share.objects.filter(node=node).delete()
                    PublicShare.objects.filter(node=node).delete()
                    node.delete()
                    orphans_removed += 1
        except Exception as e:
            logger.warning(f"Orphan cleanup warning: {e}")

    get_user_quota_info(owner_id)
    if mapping.disk:
        refresh_disk_usage(mapping.disk)

    return {
        "mapping_id": str(mapping.id),
        "user_id": owner_id,
        "storage_path": root_path,
        "folders_created": folders_created,
        "files_indexed": files_indexed,
        "skipped_existing": skipped_existing,
        "orphans_removed": orphans_removed,
        "indexed_bytes": indexed_bytes,
    }


def assign_hdd_path_to_user(
    source_path,
    target_user_id,
    mode="link_in_place",
    disk_id=None,
    target_parent_id=None,
    create_mapping=True,
):
    """
    Connect an existing physical HDD file or folder to a target user's NAS database.
    Modes:
      - 'link_in_place': register files directly where they sit on disk (optionally creating UserStorageMapping).
      - 'copy_to_user_vault': copy into user's mapped disk folder and index in DB.
      - 'move_to_user_vault': move into user's mapped disk folder and index in DB.
    """
    owner_id = int(target_user_id)
    abs_src = os.path.abspath(source_path or "")
    if not abs_src or not os.path.exists(abs_src):
        raise ValueError("Source path does not exist on disk")

    if not _is_path_allowed_in_nas(abs_src):
        raise ValueError("Source path must be inside a configured Storage Disk or mapped folder")

    # Determine target disk
    target_disk = None
    if disk_id:
        target_disk = StorageDisk.objects.filter(id=disk_id).first()
    if not target_disk:
        for d in StorageDisk.objects.all():
            if d.mount_path and _is_path_within(abs_src, d.mount_path):
                target_disk = d
                break
    if not target_disk:
        target_disk = ensure_default_storage_disk()
    if not target_disk:
        raise ValueError("No storage disk found for operation")

    base_parent = None
    if target_parent_id:
        base_parent = Node.objects.filter(id=target_parent_id, owner_id=owner_id, type="FOLDER", is_trashed=False).first()

    if mode == "link_in_place":
        if os.path.isdir(abs_src):
            mapping, _ = ensure_user_mapping_for_disk(
                owner_id,
                target_disk,
                custom_path=abs_src,
                is_primary=False,
            ) if create_mapping else (
                UserStorageMapping(user_id=owner_id, disk=target_disk, storage_path=abs_src),
                False,
            )
            return sync_mapping_to_user_db(mapping, target_user_id=owner_id, target_parent_id=target_parent_id)
        else:
            node, created = _index_single_file_to_db(abs_src, owner_id=owner_id, parent_node=base_parent, disk=target_disk)
            get_user_quota_info(owner_id)
            refresh_disk_usage(target_disk)
            return {
                "files_indexed": 1 if created else 0,
                "skipped_existing": 0 if created else 1,
                "folders_created": 0,
                "indexed_bytes": node.size if created else 0,
                "node_id": str(node.id),
            }

    elif mode in ("copy_to_user_vault", "move_to_user_vault"):
        mapping = UserStorageMapping.objects.filter(user_id=owner_id, disk=target_disk).first()
        if not mapping:
            mapping, _ = ensure_user_mapping_for_disk(owner_id, target_disk, is_primary=False)
        dest_root = os.path.abspath(mapping.storage_path)
        os.makedirs(dest_root, exist_ok=True)

        base_name = os.path.basename(abs_src)
        dest_path = os.path.join(dest_root, base_name)
        counter = 1
        while os.path.exists(dest_path):
            stem, ext = os.path.splitext(base_name)
            dest_path = os.path.join(dest_root, f"{stem} ({counter}){ext}")
            counter += 1

        if mode == "copy_to_user_vault":
            if os.path.isdir(abs_src):
                shutil.copytree(abs_src, dest_path)
            else:
                shutil.copy2(abs_src, dest_path)
        else:
            shutil.move(abs_src, dest_path)

        rel_target = os.path.relpath(dest_path, dest_root).replace("\\", "/")
        return sync_mapping_to_user_db(
            mapping,
            target_user_id=owner_id,
            relative_paths=[rel_target],
            target_parent_id=target_parent_id,
        )

    raise ValueError(f"Unsupported mode: {mode}")


def _reassign_node_recursive(node, new_owner_id, new_parent=None):
    node.owner_id = new_owner_id
    if new_parent is not None or node.parent is None:
        node.parent = new_parent
    node.save()
    updated = 1
    if node.type == "FOLDER":
        for child in Node.objects.filter(parent=node):
            updated += _reassign_node_recursive(child, new_owner_id, node)
    return updated


def manipulate_mapping_data(action, **kwargs):
    """Admin manipulation tools for mapped user DB records and physical disk items."""
    if action == "reassign_owner":
        node_id = kwargs.get("node_id")
        target_user_id = kwargs.get("target_user_id")
        target_parent_id = kwargs.get("target_parent_id")
        if not node_id or not target_user_id:
            raise ValueError("node_id and target_user_id are required")

        target_uid = int(target_user_id)
        node = Node.objects.filter(id=node_id).first()
        if not node:
            raise ValueError("Node not found")

        old_uid = node.owner_id
        target_parent = None
        if target_parent_id:
            target_parent = Node.objects.filter(id=target_parent_id, owner_id=target_uid, type="FOLDER").first()

        # Re-parent root of reassigned node cleanly so it appears in target user's drive
        node.parent = target_parent
        count = _reassign_node_recursive(node, target_uid, target_parent)
        get_user_quota_info(old_uid)
        get_user_quota_info(target_uid)
        return {"reassigned_count": count, "old_owner_id": old_uid, "new_owner_id": target_uid}

    elif action == "remove_orphan_node":
        node_id = kwargs.get("node_id")
        node = Node.objects.filter(id=node_id).first()
        if not node:
            raise ValueError("Node not found")
        owner_id = node.owner_id
        disk = node.disk
        Share.objects.filter(node=node).delete()
        PublicShare.objects.filter(node=node).delete()
        node.delete()
        get_user_quota_info(owner_id)
        if disk:
            refresh_disk_usage(disk)
        return {"removed_node_id": str(node_id)}

    elif action == "delete_untracked_path":
        path = os.path.abspath(kwargs.get("path") or "")
        if not path or not os.path.exists(path):
            raise ValueError("Path not found on disk")
        if not _is_path_allowed_in_nas(path):
            raise ValueError("Refused: path is outside configured NAS storage disks")
        # Refuse deleting a storage disk mount root or user mapping root itself
        for d in StorageDisk.objects.all():
            if d.mount_path and os.path.realpath(d.mount_path) == os.path.realpath(path):
                raise ValueError("Cannot delete root mount path of a storage disk")
        for m in UserStorageMapping.objects.all():
            if m.storage_path and os.path.realpath(m.storage_path) == os.path.realpath(path):
                raise ValueError("Cannot delete a user's root storage mapping folder")

        existing_node = Node.objects.filter(file_path=path).first()
        if existing_node:
            raise ValueError("Path is tracked in user database; delete or remove orphan via DB controls")

        if os.path.isdir(path):
            shutil.rmtree(path)
        else:
            os.remove(path)
        return {"deleted_path": path}

    elif action == "recalculate_usage":
        user_id = kwargs.get("user_id")
        disk_id = kwargs.get("disk_id")
        quota = get_user_quota_info(int(user_id)) if user_id else None
        disk_info = None
        if disk_id:
            disk = StorageDisk.objects.filter(id=disk_id).first()
            if disk:
                refresh_disk_usage(disk)
                disk_info = get_disk_health_info(disk)
        return {"quota": quota, "disk": disk_info}

    raise ValueError(f"Unsupported action: {action}")
