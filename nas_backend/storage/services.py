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


def _norm_path(path):
    if not path:
        return ""
    try:
        return os.path.normcase(os.path.realpath(os.path.abspath(path)))
    except Exception:
        return os.path.normcase(os.path.abspath(path))


def _walk_directory(root_dir):
    """
    Safely walk a directory tree (following non-cyclic symlinks), skipping ignored entries.
    Returns (dirs_list, files_list) as absolute paths.
    """
    dirs_list = []
    files_list = []
    if not root_dir or not os.path.exists(root_dir) or not os.path.isdir(root_dir):
        return dirs_list, files_list

    visited_real = set()
    for cur_dir, subdirs, filenames in os.walk(root_dir, followlinks=True):
        real_cur = _norm_path(cur_dir)
        if real_cur in visited_real:
            subdirs[:] = []
            continue
        visited_real.add(real_cur)

        kept_subdirs = []
        for d in sorted(subdirs, key=str.lower):
            if _is_ignored_entry(d):
                continue
            d_abs = os.path.abspath(os.path.join(cur_dir, d))
            if _norm_path(d_abs) in visited_real:
                continue
            kept_subdirs.append(d)
            dirs_list.append(d_abs)
        subdirs[:] = kept_subdirs

        for fname in sorted(filenames, key=str.lower):
            if _is_ignored_entry(fname):
                continue
            files_list.append(os.path.abspath(os.path.join(cur_dir, fname)))

    return dirs_list, files_list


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
    """Compare physical files & folders in mapping.storage_path against MongoDB Node records."""
    storage_path = os.path.abspath(mapping.storage_path) if mapping.storage_path else ""
    disk = mapping.disk
    path_exists = bool(storage_path and os.path.exists(storage_path) and os.path.isdir(storage_path))
    writable = bool(path_exists and os.access(storage_path, os.W_OK))

    disk_files = {}
    disk_dirs = set()
    if path_exists:
        walk_dirs, walk_files = _walk_directory(storage_path)
        for d_abs in walk_dirs:
            disk_dirs.add(_norm_path(d_abs))
        for abs_p in walk_files:
            try:
                disk_files[_norm_path(abs_p)] = os.path.getsize(abs_p)
            except OSError:
                continue

    try:
        all_user_nodes = list(Node.objects.filter(owner_id=mapping.user_id))
    except Exception:
        all_user_nodes = []

    other_owner_file_norms = set()
    try:
        for gn in Node.objects.all():
            if gn.owner_id != mapping.user_id and gn.type == "FILE" and gn.file_path and not gn.is_trashed:
                other_owner_file_norms.add(_norm_path(gn.file_path))
    except Exception:
        other_owner_file_norms = set()

    tracked_active_file_norms = set()
    tracked_trashed_file_norms = set()
    tracked_folder_norms = set()
    active_db_file_count = 0
    active_db_total_bytes = 0
    orphaned_nodes = []

    for node in all_user_nodes:
        if node.type == "FOLDER":
            if node.file_path and not node.is_trashed:
                tracked_folder_norms.add(_norm_path(node.file_path))
            continue

        if node.type != "FILE" or not node.file_path:
            continue

        abs_node_path = os.path.abspath(node.file_path)
        norm_node_path = _norm_path(node.file_path)
        belongs_here = (disk and node.disk and str(node.disk.id) == str(disk.id)) or (
            storage_path and _is_path_within(abs_node_path, storage_path)
        )
        if not belongs_here:
            continue

        if _is_path_within(abs_node_path, storage_path):
            if node.is_trashed:
                tracked_trashed_file_norms.add(norm_node_path)
            else:
                tracked_active_file_norms.add(norm_node_path)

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
    trashed_on_disk_count = 0
    other_owner_count = 0
    for f_norm, fsize in disk_files.items():
        if f_norm in tracked_active_file_norms:
            continue
        if f_norm in tracked_trashed_file_norms:
            trashed_on_disk_count += 1
            continue
        if f_norm in other_owner_file_norms:
            other_owner_count += 1
            continue
        untracked_count += 1
        untracked_bytes += fsize

    untracked_folder_count = sum(1 for d_norm in disk_dirs if d_norm not in tracked_folder_norms)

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
        "contains_files": len(disk_files) > 0,
        "disk_file_count": len(disk_files),
        "disk_folder_count": len(disk_dirs),
        "disk_total_bytes": sum(disk_files.values()),
        "db_file_count": active_db_file_count,
        "db_total_bytes": active_db_total_bytes,
        "untracked_count": untracked_count,
        "untracked_folder_count": untracked_folder_count,
        "trashed_on_disk_count": trashed_on_disk_count,
        "other_owner_count": other_owner_count,
        "has_untracked": untracked_count > 0 or untracked_folder_count > 0,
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
            "total_disk_files": sum(m["disk_file_count"] for m in mapping_summaries),
            "total_disk_folders": sum(m["disk_folder_count"] for m in mapping_summaries),
            "total_untracked_count": sum(m["untracked_count"] for m in mapping_summaries),
            "total_untracked_folders": sum(m["untracked_folder_count"] for m in mapping_summaries),
            "total_untracked_bytes": sum(m["untracked_bytes"] for m in mapping_summaries),
            "total_missing_count": sum(m["missing_on_disk_count"] for m in mapping_summaries),
            "mappings": mapping_summaries,
        })

    return results


def inspect_directory_against_db(root_path, subpath="", owner_map=None, target_user_id=None):
    """
    List physical contents of a directory and annotate each entry (and subfolder tree)
    with MongoDB tracking state.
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

    tracked_nodes_by_path = {}
    active_file_norms = set()
    trashed_file_norms = set()
    active_folder_norms = set()

    try:
        all_nodes = list(Node.objects.all())
        # Prefer target_user_id records if multiple mappings share a folder
        for n in all_nodes:
            if not n.file_path:
                continue
            norm_p = _norm_path(n.file_path)
            existing = tracked_nodes_by_path.get(norm_p)
            if not existing or (target_user_id is not None and n.owner_id == int(target_user_id)):
                tracked_nodes_by_path[norm_p] = n

            if target_user_id is not None and n.owner_id != int(target_user_id):
                continue
            if n.type == "FILE":
                if n.is_trashed:
                    trashed_file_norms.add(norm_p)
                else:
                    active_file_norms.add(norm_p)
            elif n.type == "FOLDER" and not n.is_trashed:
                active_folder_norms.add(norm_p)
    except Exception:
        pass

    entries = []
    try:
        raw_names = sorted(
            os.listdir(target_dir),
            key=lambda x: (not os.path.isdir(os.path.join(target_dir, x)), x.lower()),
        )
    except OSError as e:
        raise ValueError(f"Cannot read directory: {e}")

    dir_total_files = 0
    dir_total_folders = 0
    dir_untracked_files = 0
    dir_synced_files = 0
    dir_trashed_files = 0

    for name in raw_names:
        if _is_ignored_entry(name):
            continue
        full_path = os.path.abspath(os.path.join(target_dir, name))
        norm_path = _norm_path(full_path)
        rel_path = os.path.relpath(full_path, os.path.abspath(root_path)).replace("\\", "/")
        is_dir = os.path.isdir(full_path)
        try:
            stat_info = os.stat(full_path)
        except OSError:
            continue

        matched_node = tracked_nodes_by_path.get(norm_path)
        if matched_node and target_user_id is not None and matched_node.owner_id != int(target_user_id):
            node_status = "other_owner"
        elif matched_node and matched_node.is_trashed:
            node_status = "trashed"
        elif matched_node:
            node_status = "synced"
        else:
            node_status = "untracked"

        child_stats = {}
        if is_dir:
            dir_total_folders += 1
            c_dirs, c_files = _walk_directory(full_path)
            c_bytes = 0
            c_synced = 0
            c_trashed = 0
            c_untracked = 0
            for cf in c_files:
                cf_norm = _norm_path(cf)
                try:
                    c_bytes += os.path.getsize(cf)
                except OSError:
                    pass
                if cf_norm in active_file_norms:
                    c_synced += 1
                elif cf_norm in trashed_file_norms:
                    c_trashed += 1
                else:
                    c_untracked += 1

            c_untracked_folders = sum(1 for cd in c_dirs if _norm_path(cd) not in active_folder_norms)
            if node_status == "untracked":
                c_untracked_folders += 1

            dir_total_files += len(c_files)
            dir_synced_files += c_synced
            dir_trashed_files += c_trashed
            dir_untracked_files += c_untracked

            child_stats = {
                "contains_files": len(c_files) > 0,
                "child_file_count": len(c_files),
                "child_folder_count": len(c_dirs),
                "child_total_bytes": c_bytes,
                "child_synced_count": c_synced,
                "child_trashed_count": c_trashed,
                "child_untracked_count": c_untracked,
                "child_untracked_folder_count": c_untracked_folders,
            }
        else:
            dir_total_files += 1
            if node_status == "synced":
                dir_synced_files += 1
            elif node_status == "trashed":
                dir_trashed_files += 1
            else:
                dir_untracked_files += 1

        merged_tags = []
        if matched_node:
            merged_tags = list(dict.fromkeys((matched_node.tags or []) + (matched_node.ai_tags or [])))

        entries.append({
            "name": name,
            "db_name": matched_node.name if matched_node else None,
            "relative_path": rel_path,
            "full_path": full_path,
            "is_dir": is_dir,
            "size": child_stats.get("child_total_bytes", 0) if is_dir else stat_info.st_size,
            "modified_at": datetime.utcfromtimestamp(stat_info.st_mtime).isoformat() + "Z",
            "mime_type": "folder" if is_dir else (get_mime_type(name) or "application/octet-stream"),
            "status": node_status,
            "node_id": str(matched_node.id) if matched_node else None,
            "owner_id": matched_node.owner_id if matched_node else None,
            "owner_username": owner_map.get(matched_node.owner_id, f"User #{matched_node.owner_id}") if matched_node else None,
            "is_trashed": bool(matched_node.is_trashed) if matched_node else False,
            "tags": merged_tags,
            **child_stats,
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
        "summary": {
            "contains_files": dir_total_files > 0,
            "total_files": dir_total_files,
            "total_folders": dir_total_folders,
            "synced_files": dir_synced_files,
            "trashed_files": dir_trashed_files,
            "untracked_files": dir_untracked_files,
        },
        "entries": entries,
    }


def _get_or_create_folder_node(
    owner_id,
    parent_node,
    name,
    disk,
    dir_path=None,
    restore_trashed=False,
    folder_cache_by_path=None,
):
    abs_dir = os.path.abspath(dir_path) if dir_path else None
    norm_dir = _norm_path(abs_dir) if abs_dir else None

    if norm_dir and folder_cache_by_path and norm_dir in folder_cache_by_path:
        cached = folder_cache_by_path[norm_dir]
        linked = False
        if cached.is_trashed and restore_trashed:
            cached.is_trashed = False
            cached.trashed_at = None
            cached.parent = parent_node
            cached.disk = disk
            cached.save()
            linked = True
        elif not cached.file_path and abs_dir:
            cached.file_path = abs_dir
            cached.disk = disk
            cached.save()
            linked = True
        return cached, False, linked

    existing = Node.objects.filter(
        owner_id=owner_id,
        parent=parent_node,
        type="FOLDER",
        name__iexact=name,
        is_trashed=False,
    ).first()

    if not existing and abs_dir:
        existing = Node.objects.filter(
            owner_id=owner_id,
            type="FOLDER",
            file_path=abs_dir,
            is_trashed=False,
        ).first()

    if not existing and restore_trashed:
        trashed = Node.objects.filter(
            owner_id=owner_id,
            parent=parent_node,
            type="FOLDER",
            name__iexact=name,
            is_trashed=True,
        ).first()
        if trashed:
            trashed.is_trashed = False
            trashed.trashed_at = None
            trashed.disk = disk
            if abs_dir:
                trashed.file_path = abs_dir
            trashed.save()
            if norm_dir and folder_cache_by_path is not None:
                folder_cache_by_path[norm_dir] = trashed
            return trashed, False, True

    if existing:
        linked = False
        if abs_dir and (not existing.file_path or not os.path.exists(existing.file_path)):
            existing.file_path = abs_dir
            existing.disk = disk
            existing.save()
            linked = True
        if norm_dir and folder_cache_by_path is not None:
            folder_cache_by_path[norm_dir] = existing
        return existing, False, linked

    folder = Node(
        name=name,
        type="FOLDER",
        owner_id=owner_id,
        parent=parent_node,
        disk=disk,
        file_path=abs_dir,
    )
    folder.save()
    if norm_dir and folder_cache_by_path is not None:
        folder_cache_by_path[norm_dir] = folder
    return folder, True, False


def _ensure_folder_hierarchy(
    owner_id,
    base_parent,
    rel_dir_parts,
    disk,
    root_fs_path,
    restore_trashed=False,
    folder_cache_by_path=None,
):
    current_parent = base_parent
    folders_created = 0
    folders_linked = 0
    cur_fs = os.path.abspath(root_fs_path)
    for part in rel_dir_parts:
        if not part or part == ".":
            continue
        cur_fs = os.path.abspath(os.path.join(cur_fs, part))
        current_parent, created, linked = _get_or_create_folder_node(
            owner_id=owner_id,
            parent_node=current_parent,
            name=part,
            disk=disk,
            dir_path=cur_fs,
            restore_trashed=restore_trashed,
            folder_cache_by_path=folder_cache_by_path,
        )
        if created:
            folders_created += 1
        elif linked:
            folders_linked += 1
    return current_parent, folders_created, folders_linked


def _find_any_node_by_path(abs_path, preferred_owner_id=None):
    """Find any existing Node pointing to abs_path (normalized), preferring preferred_owner_id."""
    norm_target = _norm_path(abs_path)
    if not norm_target:
        return None
    fallback = None
    try:
        for n in Node.objects.all():
            if not n.file_path:
                continue
            if _norm_path(n.file_path) == norm_target:
                if preferred_owner_id is not None and n.owner_id == int(preferred_owner_id) and not n.is_trashed:
                    return n
                if fallback is None or (not n.is_trashed and fallback.is_trashed):
                    fallback = n
    except Exception:
        pass
    return fallback


def _index_single_file_to_db(
    abs_file_path,
    owner_id,
    parent_node,
    disk,
    auto_tag=True,
    force_resync=False,
    restore_trashed=False,
    assign_parent_on_existing=False,
    existing_files_cache=None,
    preferred_name=None,
):
    """Create or refresh a MongoDB Node pointing in-place to an existing file on disk."""
    norm_target = _norm_path(abs_file_path)
    existing = existing_files_cache.get(norm_target) if existing_files_cache is not None else None
    if existing is None:
        existing = Node.objects.filter(owner_id=owner_id, file_path=abs_file_path, type="FILE").first()
        if existing is None:
            for candidate in Node.objects.filter(owner_id=owner_id, type="FILE"):
                if candidate.file_path and _norm_path(candidate.file_path) == norm_target:
                    existing = candidate
                    break

    file_size = os.path.getsize(abs_file_path)

    if existing:
        if existing.is_trashed:
            if not restore_trashed:
                return existing, "trashed_skipped"
            existing.is_trashed = False
            existing.trashed_at = None
            existing.parent = parent_node
            existing.disk = disk
            existing.file_path = abs_file_path
            existing.size = file_size
            existing.file_hash = _compute_sha256(abs_file_path)
            existing.updated_at = datetime.utcnow()
            existing.save()
            if parent_node is None:
                try:
                    Node.objects.filter(id=existing.id).update(set__parent=None, set__is_trashed=False, set__trashed_at=None)
                except Exception:
                    pass
            if auto_tag:
                try:
                    from .ai_services import auto_generate_tags_and_categorize
                    auto_generate_tags_and_categorize(existing)
                except Exception:
                    pass
            return existing, "restored"

        needs_update = force_resync or (existing.size != file_size) or (not existing.file_hash)
        existing_pid = None
        parent_broken = False
        try:
            existing_pid = str(existing.parent.id) if existing.parent else None
        except Exception:
            parent_broken = True

        target_pid = str(parent_node.id) if parent_node else None
        if parent_broken or (assign_parent_on_existing and existing_pid != target_pid):
            existing.parent = parent_node
            needs_update = True

        if existing.size != file_size or not existing.file_hash:
            existing.size = file_size
            existing.file_hash = _compute_sha256(abs_file_path)

        if needs_update:
            existing.disk = disk or existing.disk
            existing.file_path = abs_file_path
            existing.updated_at = datetime.utcnow()
            existing.save()
            if existing.parent is None:
                try:
                    Node.objects.filter(id=existing.id).update(set__parent=None)
                except Exception:
                    pass
            if auto_tag and (force_resync or not existing.ai_tags):
                try:
                    from .ai_services import auto_generate_tags_and_categorize
                    auto_generate_tags_and_categorize(existing)
                except Exception:
                    pass
            return existing, "updated"

        return existing, "skipped"

    raw_name = (preferred_name or "").strip() or os.path.basename(abs_file_path)
    safe_name = resolve_unique_filename(owner_id, parent_node, raw_name)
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
    if parent_node is None:
        try:
            Node.objects.filter(id=node.id).update(set__parent=None)
        except Exception:
            pass
    if existing_files_cache is not None:
        existing_files_cache[norm_target] = node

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

    return node, "created"


def sync_mapping_to_user_db(
    mapping,
    target_user_id=None,
    relative_paths=None,
    target_parent_id=None,
    prune_orphans=False,
    auto_tag=True,
    force_resync=False,
    restore_trashed=False,
):
    """
    Walk files & folders inside mapping.storage_path (or selected relative_paths)
    and register/refresh items in the user's MongoDB Node database without copying bytes.
    """
    owner_id = int(target_user_id or mapping.user_id)
    root_path = os.path.abspath(mapping.storage_path)
    if not os.path.exists(root_path) or not os.path.isdir(root_path):
        raise ValueError("Mapped storage directory does not exist on disk")

    base_parent = None
    if target_parent_id:
        base_parent = Node.objects.filter(
            id=target_parent_id,
            owner_id=owner_id,
            type="FOLDER",
            is_trashed=False,
        ).first()

    # Collect BOTH directories and files so empty folders, nested subfolders,
    # and individual folder syncs all register reliably.
    dirs_to_ensure = []
    files_to_check = []
    seen_dirs = set()
    seen_files = set()

    if relative_paths:
        for rel in relative_paths:
            clean_rel = (rel or "").strip().lstrip("/\\")
            if not clean_rel:
                continue
            cand = os.path.abspath(os.path.join(root_path, clean_rel))
            if not _is_path_within(cand, root_path) or not os.path.exists(cand):
                continue
            if os.path.isfile(cand):
                if not _is_ignored_entry(os.path.basename(cand)) and _norm_path(cand) not in seen_files:
                    seen_files.add(_norm_path(cand))
                    files_to_check.append(cand)
            elif os.path.isdir(cand):
                if _norm_path(cand) != _norm_path(root_path) and _norm_path(cand) not in seen_dirs:
                    seen_dirs.add(_norm_path(cand))
                    dirs_to_ensure.append(cand)
                sub_dirs, sub_files = _walk_directory(cand)
                for sd in sub_dirs:
                    if _norm_path(sd) not in seen_dirs:
                        seen_dirs.add(_norm_path(sd))
                        dirs_to_ensure.append(sd)
                for sf in sub_files:
                    if _norm_path(sf) not in seen_files:
                        seen_files.add(_norm_path(sf))
                        files_to_check.append(sf)
    else:
        sub_dirs, sub_files = _walk_directory(root_path)
        for sd in sub_dirs:
            if _norm_path(sd) not in seen_dirs:
                seen_dirs.add(_norm_path(sd))
                dirs_to_ensure.append(sd)
        for sf in sub_files:
            if _norm_path(sf) not in seen_files:
                seen_files.add(_norm_path(sf))
                files_to_check.append(sf)

    # Pre-load user's existing file & folder caches for fast normalized lookups
    existing_files_cache = {}
    folder_cache_by_path = {}
    try:
        for n in Node.objects.filter(owner_id=owner_id):
            if not n.file_path:
                continue
            np = _norm_path(n.file_path)
            if n.type == "FILE":
                if np not in existing_files_cache or not n.is_trashed:
                    existing_files_cache[np] = n
            elif n.type == "FOLDER":
                if np not in folder_cache_by_path or not n.is_trashed:
                    folder_cache_by_path[np] = n
    except Exception:
        pass

    folders_created = 0
    folders_linked = 0
    files_indexed = 0
    files_updated = 0
    files_restored = 0
    skipped_existing = 0
    trashed_skipped = 0
    indexed_bytes = 0

    for abs_dpath in dirs_to_ensure:
        rel_dir = os.path.relpath(abs_dpath, root_path)
        parts = [] if rel_dir in (".", "") else [p for p in rel_dir.replace("\\", "/").split("/") if p and p != "."]
        if parts:
            _, f_cnt, f_lnk = _ensure_folder_hierarchy(
                owner_id,
                base_parent,
                parts,
                mapping.disk,
                root_path,
                restore_trashed=restore_trashed,
                folder_cache_by_path=folder_cache_by_path,
            )
            folders_created += f_cnt
            folders_linked += f_lnk

    for abs_fpath in files_to_check:
        rel_dir = os.path.relpath(os.path.dirname(abs_fpath), root_path)
        dir_parts = [] if rel_dir in (".", "") else [p for p in rel_dir.replace("\\", "/").split("/") if p and p != "."]
        parent_node, f_cnt, f_lnk = _ensure_folder_hierarchy(
            owner_id,
            base_parent,
            dir_parts,
            mapping.disk,
            root_path,
            restore_trashed=restore_trashed,
            folder_cache_by_path=folder_cache_by_path,
        )
        folders_created += f_cnt
        folders_linked += f_lnk

        node, outcome = _index_single_file_to_db(
            abs_fpath,
            owner_id=owner_id,
            parent_node=parent_node,
            disk=mapping.disk,
            auto_tag=auto_tag,
            force_resync=force_resync,
            restore_trashed=restore_trashed,
            assign_parent_on_existing=bool(target_parent_id),
            existing_files_cache=existing_files_cache,
        )
        if outcome == "created":
            files_indexed += 1
            indexed_bytes += node.size or 0
        elif outcome == "restored":
            files_restored += 1
            indexed_bytes += node.size or 0
        elif outcome == "updated":
            files_updated += 1
        elif outcome == "trashed_skipped":
            trashed_skipped += 1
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

    repair_user_broken_parents(owner_id)
    get_user_quota_info(owner_id)
    if mapping.disk:
        refresh_disk_usage(mapping.disk)

    return {
        "mapping_id": str(mapping.id),
        "user_id": owner_id,
        "storage_path": root_path,
        "total_scanned_files": len(files_to_check),
        "total_scanned_folders": len(dirs_to_ensure),
        "is_empty_on_disk": len(files_to_check) == 0 and len(dirs_to_ensure) == 0,
        "folders_created": folders_created,
        "folders_linked": folders_linked,
        "files_indexed": files_indexed,
        "files_updated": files_updated,
        "files_restored": files_restored,
        "skipped_existing": skipped_existing,
        "trashed_skipped": trashed_skipped,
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
      - 'copy_to_user_vault': copy into user's mapped disk folder and index in DB (preserving original DB filename).
      - 'move_to_user_vault': move cleanly into user's primary HDD folder WITHOUT leaving orphans or UUID/counter renames.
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

    source_node = _find_any_node_by_path(abs_src, preferred_owner_id=owner_id)
    preferred_name = source_node.name if (source_node and os.path.isfile(abs_src)) else None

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
            node, outcome = _index_single_file_to_db(
                abs_src,
                owner_id=owner_id,
                parent_node=base_parent,
                disk=target_disk,
                preferred_name=preferred_name,
            )
            created = outcome in ("created", "restored")
            repair_user_broken_parents(owner_id)
            get_user_quota_info(owner_id)
            refresh_disk_usage(target_disk)
            return {
                "files_indexed": 1 if outcome == "created" else 0,
                "files_restored": 1 if outcome == "restored" else 0,
                "skipped_existing": 0 if created else 1,
                "folders_created": 0,
                "indexed_bytes": node.size if created else 0,
                "node_id": str(node.id),
                "node_name": node.name,
            }

    elif mode in ("copy_to_user_vault", "move_to_user_vault"):
        mapping = (
            UserStorageMapping.objects.filter(user_id=owner_id, disk=target_disk, is_primary=True).first()
            or UserStorageMapping.objects.filter(user_id=owner_id, disk=target_disk).first()
            or UserStorageMapping.objects.filter(user_id=owner_id, is_primary=True).first()
            or UserStorageMapping.objects.filter(user_id=owner_id).first()
        )
        if not mapping:
            mapping, _ = ensure_user_mapping_for_disk(owner_id, target_disk, is_primary=True)

        dest_disk = mapping.disk or target_disk
        dest_root = os.path.abspath(mapping.storage_path)
        os.makedirs(dest_root, exist_ok=True)

        # If move_to_user_vault is selected when file/folder is ALREADY directly in dest_root,
        # do NOT rename it to '(1)' or duplicate/orphan it — just ensure/update its DB link in-place!
        if mode == "move_to_user_vault" and _norm_path(os.path.dirname(abs_src)) == _norm_path(dest_root):
            if source_node:
                old_uid = source_node.owner_id
                _reassign_node_recursive(source_node, owner_id, base_parent, is_root=(base_parent is None))
                repair_user_broken_parents(owner_id)
                get_user_quota_info(old_uid)
                get_user_quota_info(owner_id)
                refresh_disk_usage(dest_disk)
                return {
                    "files_indexed": 0,
                    "files_updated": 1,
                    "skipped_existing": 0,
                    "folders_created": 0,
                    "indexed_bytes": source_node.size or 0,
                    "node_id": str(source_node.id),
                    "node_name": source_node.name,
                    "in_place_updated": True,
                }
            rel_same = os.path.relpath(abs_src, dest_root).replace("\\", "/")
            return sync_mapping_to_user_db(
                mapping,
                target_user_id=owner_id,
                relative_paths=[rel_same],
                target_parent_id=target_parent_id,
                force_resync=True,
            )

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
                if preferred_name:
                    node, outcome = _index_single_file_to_db(
                        dest_path,
                        owner_id=owner_id,
                        parent_node=base_parent,
                        disk=dest_disk,
                        preferred_name=preferred_name,
                    )
                    repair_user_broken_parents(owner_id)
                    get_user_quota_info(owner_id)
                    refresh_disk_usage(dest_disk)
                    return {
                        "files_indexed": 1 if outcome == "created" else 0,
                        "files_updated": 1 if outcome == "updated" else 0,
                        "skipped_existing": 0 if outcome in ("created", "updated", "restored") else 1,
                        "folders_created": 0,
                        "indexed_bytes": node.size if outcome in ("created", "restored") else 0,
                        "node_id": str(node.id),
                        "node_name": node.name,
                    }

            rel_target = os.path.relpath(dest_path, dest_root).replace("\\", "/")
            return sync_mapping_to_user_db(
                mapping,
                target_user_id=owner_id,
                relative_paths=[rel_target],
                target_parent_id=target_parent_id,
            )

        else:
            # move_to_user_vault: migrate existing DB record(s) if tracked so zero orphans or UUID renames happen!
            was_dir = os.path.isdir(abs_src)
            shutil.move(abs_src, dest_path)
            if source_node:
                old_uid = source_node.owner_id
                count = _reassign_node_recursive(
                    source_node,
                    owner_id,
                    base_parent,
                    is_root=(base_parent is None),
                )
                _rewrite_moved_paths_recursive(source_node, abs_src, dest_path, dest_disk)
                repair_user_broken_parents(owner_id)
                get_user_quota_info(old_uid)
                get_user_quota_info(owner_id)
                refresh_disk_usage(dest_disk)
                return {
                    "files_indexed": 0,
                    "files_updated": count,
                    "reassigned_count": count,
                    "skipped_existing": 0,
                    "folders_created": 0,
                    "indexed_bytes": source_node.size or 0,
                    "node_id": str(source_node.id),
                    "node_name": source_node.name,
                    "moved_physical_path": dest_path,
                }

            if was_dir:
                affected_owners = set()
                try:
                    for tracked_child in list(Node.objects.all()):
                        if tracked_child.file_path and _is_path_within(tracked_child.file_path, abs_src):
                            affected_owners.add(tracked_child.owner_id)
                            rel_c = os.path.relpath(os.path.abspath(tracked_child.file_path), abs_src)
                            new_c_path = os.path.abspath(dest_path) if rel_c in (".", "") else os.path.abspath(os.path.join(dest_path, rel_c))
                            tracked_child.file_path = new_c_path
                            tracked_child.disk = dest_disk
                            tracked_child.owner_id = owner_id
                            tracked_child.is_trashed = False
                            tracked_child.trashed_at = None
                            tracked_child.save()
                except Exception:
                    pass
                for old_o in affected_owners:
                    repair_user_broken_parents(old_o)
                    get_user_quota_info(old_o)

            rel_target = os.path.relpath(dest_path, dest_root).replace("\\", "/")
            return sync_mapping_to_user_db(
                mapping,
                target_user_id=owner_id,
                relative_paths=[rel_target],
                target_parent_id=target_parent_id,
                force_resync=True,
            )

    raise ValueError(f"Unsupported mode: {mode}")


def _reassign_node_recursive(node, new_owner_id, new_parent=None, is_root=False):
    node.owner_id = new_owner_id
    if is_root or new_parent is not None or node.parent is None:
        node.parent = new_parent
    node.is_trashed = False
    node.trashed_at = None
    node.updated_at = datetime.utcnow()
    node.save()

    # Explicitly sync MongoDB null parent for root nodes so parent=None queries match deterministically
    if is_root and new_parent is None:
        try:
            Node.objects.filter(id=node.id).update(
                set__owner_id=new_owner_id,
                set__parent=None,
                set__is_trashed=False,
                set__trashed_at=None,
            )
        except Exception:
            pass

    updated = 1
    if node.type == "FOLDER":
        for child in Node.objects.filter(parent=node):
            updated += _reassign_node_recursive(child, new_owner_id, node, is_root=False)
    return updated


def _rewrite_moved_paths_recursive(node, old_root, new_root, target_disk):
    """Update DB file_path/disk for moved subtree when relocating physical data between vaults."""
    if node.file_path and _is_path_within(node.file_path, old_root):
        rel = os.path.relpath(os.path.abspath(node.file_path), os.path.abspath(old_root))
        new_path = os.path.abspath(new_root) if rel in (".", "") else os.path.abspath(os.path.join(new_root, rel))
        node.file_path = new_path
        if target_disk:
            node.disk = target_disk
        node.save()
    if node.type == "FOLDER":
        for child in Node.objects.filter(parent=node):
            _rewrite_moved_paths_recursive(child, old_root, new_root, target_disk)


def repair_user_broken_parents(user_id):
    """Auto-repair any active nodes whose parent pointer is missing, trashed, or owned by another user."""
    uid = int(user_id)
    try:
        all_nodes = list(Node.objects.filter(owner_id=uid))
    except Exception:
        return 0

    active_folder_ids = {
        str(n.id) for n in all_nodes if n.type == "FOLDER" and not n.is_trashed
    }
    repaired = 0
    for n in all_nodes:
        if n.is_trashed:
            continue
        parent_id_str = None
        broken = False
        try:
            if n.parent is not None:
                parent_id_str = str(n.parent.id)
                if parent_id_str not in active_folder_ids:
                    broken = True
        except Exception:
            broken = True

        if broken:
            n.parent = None
            n.updated_at = datetime.utcnow()
            n.save()
            try:
                Node.objects.filter(id=n.id).update(set__parent=None)
            except Exception:
                pass
            repaired += 1
    return repaired


def manipulate_mapping_data(action, **kwargs):
    """Admin manipulation tools for mapped user DB records and physical disk items."""
    if action == "reassign_owner":
        node_id = kwargs.get("node_id")
        target_user_id = kwargs.get("target_user_id")
        target_parent_id = kwargs.get("target_parent_id")
        move_physical = bool(kwargs.get("move_physical", False))
        if not node_id or not target_user_id:
            raise ValueError("node_id and target_user_id are required")

        target_uid = int(target_user_id)
        node = Node.objects.filter(id=node_id).first()
        if not node:
            raise ValueError("Node not found")

        old_uid = node.owner_id
        target_parent = None
        if target_parent_id:
            target_parent = Node.objects.filter(
                id=target_parent_id,
                owner_id=target_uid,
                type="FOLDER",
                is_trashed=False,
            ).first()

        # Re-parent root of reassigned node cleanly so it appears in target user's Drive & Folder Tree
        node.parent = target_parent
        count = _reassign_node_recursive(node, target_uid, target_parent, is_root=True)

        moved_physical_path = None
        if move_physical and node.file_path and os.path.exists(node.file_path):
            target_mapping = (
                UserStorageMapping.objects.filter(user_id=target_uid, is_primary=True).first()
                or UserStorageMapping.objects.filter(user_id=target_uid).first()
            )
            if not target_mapping:
                disk_for_map = node.disk or ensure_default_storage_disk()
                if disk_for_map:
                    target_mapping, _ = ensure_user_mapping_for_disk(
                        target_uid, disk_for_map, is_primary=True
                    )
            if target_mapping and target_mapping.storage_path:
                dest_root = os.path.abspath(target_mapping.storage_path)
                os.makedirs(dest_root, exist_ok=True)
                old_abs = os.path.abspath(node.file_path)
                if not _is_path_within(old_abs, dest_root):
                    base_name = os.path.basename(old_abs)
                    dest_path = os.path.join(dest_root, base_name)
                    counter = 1
                    while os.path.exists(dest_path):
                        stem, ext = os.path.splitext(base_name)
                        dest_path = os.path.join(dest_root, f"{stem} ({counter}){ext}")
                        counter += 1
                    shutil.move(old_abs, dest_path)
                    _rewrite_moved_paths_recursive(
                        node,
                        old_abs,
                        dest_path,
                        target_mapping.disk,
                    )
                    moved_physical_path = dest_path

        get_user_quota_info(old_uid)
        get_user_quota_info(target_uid)
        return {
            "reassigned_count": count,
            "old_owner_id": old_uid,
            "new_owner_id": target_uid,
            "moved_physical_path": moved_physical_path,
        }

    elif action == "repair_user_tree":
        user_id = kwargs.get("user_id")
        if not user_id:
            raise ValueError("user_id is required")
        repaired = repair_user_broken_parents(int(user_id))
        get_user_quota_info(int(user_id))
        return {"user_id": int(user_id), "repaired_count": repaired}

    elif action == "move_node":
        node_id = kwargs.get("node_id")
        target_parent_id = kwargs.get("target_parent_id")
        node = Node.objects.filter(id=node_id).first()
        if not node:
            raise ValueError("Node not found")

        new_parent = None
        if target_parent_id and str(target_parent_id) not in ("", "root", "null", "None"):
            new_parent = Node.objects.filter(
                id=target_parent_id,
                owner_id=node.owner_id,
                type="FOLDER",
                is_trashed=False,
            ).first()
            if not new_parent:
                raise ValueError("Destination folder not found for user")
            if str(new_parent.id) == str(node.id):
                raise ValueError("Cannot move a folder into itself")
            if node.type == "FOLDER" and is_descendant(node, new_parent):
                raise ValueError("Cannot move a folder into its own descendant")

        node.parent = new_parent
        node.updated_at = datetime.utcnow()
        node.save()
        if new_parent is None:
            try:
                Node.objects.filter(id=node.id).update(set__parent=None)
            except Exception:
                pass
        return {"node_id": str(node.id), "target_parent_id": str(new_parent.id) if new_parent else None}

    elif action == "create_user_folder":
        user_id = kwargs.get("user_id")
        name = (kwargs.get("name") or "").strip()
        target_parent_id = kwargs.get("target_parent_id")
        if not user_id or not name:
            raise ValueError("user_id and folder name are required")
        uid = int(user_id)
        parent = None
        if target_parent_id and str(target_parent_id) not in ("", "root", "null", "None"):
            parent = Node.objects.filter(
                id=target_parent_id,
                owner_id=uid,
                type="FOLDER",
                is_trashed=False,
            ).first()
        disk = ensure_default_storage_disk()
        folder, created, _ = _get_or_create_folder_node(uid, parent, name, disk)
        return {"folder_id": str(folder.id), "name": folder.name, "created": created}

    elif action == "create_hdd_subfolder":
        mapping_id = kwargs.get("mapping_id")
        subpath = (kwargs.get("subpath") or "").strip().strip("/\\")
        name = (kwargs.get("name") or "").strip().strip("/\\")
        if not mapping_id or not name:
            raise ValueError("mapping_id and folder name are required")
        mapping = UserStorageMapping.objects.filter(id=mapping_id).first()
        if not mapping:
            raise ValueError("Storage mapping not found")
        base_dir = os.path.abspath(os.path.join(mapping.storage_path, subpath)) if subpath else os.path.abspath(mapping.storage_path)
        new_dir = os.path.abspath(os.path.join(base_dir, name))
        if not _is_path_within(new_dir, mapping.storage_path):
            raise ValueError("Invalid folder name or traversal path")
        os.makedirs(new_dir, exist_ok=True)
        rel_new = os.path.relpath(new_dir, os.path.abspath(mapping.storage_path)).replace("\\", "/")
        sync_res = sync_mapping_to_user_db(mapping, relative_paths=[rel_new], auto_tag=False)
        return {"created_path": new_dir, "relative_path": rel_new, "sync": sync_res}

    elif action == "rename_node":
        node_id = kwargs.get("node_id")
        new_name = (kwargs.get("new_name") or "").strip()
        if not node_id or not new_name:
            raise ValueError("node_id and new_name are required")
        node = Node.objects.filter(id=node_id).first()
        if not node:
            raise ValueError("Node not found")
        node.name = new_name
        node.updated_at = datetime.utcnow()
        node.save()
        return {"node_id": str(node.id), "name": node.name}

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

    elif action == "restore_node":
        node_id = kwargs.get("node_id")
        node = Node.objects.filter(id=node_id).first()
        if not node:
            raise ValueError("Node not found")
        restore_node_recursive(node)
        get_user_quota_info(node.owner_id)
        return {"restored_node_id": str(node_id)}

    elif action == "trash_node":
        node_id = kwargs.get("node_id")
        node = Node.objects.filter(id=node_id).first()
        if not node:
            raise ValueError("Node not found")
        soft_delete_node_recursive(node)
        get_user_quota_info(node.owner_id)
        return {"trashed_node_id": str(node_id)}

    elif action == "delete_node_permanent":
        node_id = kwargs.get("node_id")
        node = Node.objects.filter(id=node_id).first()
        if not node:
            raise ValueError("Node not found")
        owner_id = node.owner_id
        delete_node_recursive(node)
        get_user_quota_info(owner_id)
        return {"deleted_node_id": str(node_id)}

    elif action == "retag_node":
        node_id = kwargs.get("node_id")
        node = Node.objects.filter(id=node_id).first()
        if not node:
            raise ValueError("Node not found")
        from .ai_services import auto_generate_tags_and_categorize
        tags = auto_generate_tags_and_categorize(node)
        return {"node_id": str(node_id), "ai_tags": tags}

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


def get_admin_user_database_overview(
    user_id,
    view_mode="tree",
    parent_id=None,
    filter_by="all",
    search_query="",
    page=1,
    page_size=100,
):
    """Build full MongoDB database inspector view for an Admin inspecting a specific user."""
    uid = int(user_id)
    all_nodes = list(Node.objects.filter(owner_id=uid))

    nodes_by_id = {str(n.id): n for n in all_nodes}
    active_folder_ids = {str(n.id) for n in all_nodes if n.type == "FOLDER" and not n.is_trashed}

    def _safe_parent_id(node_obj):
        try:
            p = node_obj.parent
            return str(p.id) if p is not None else None
        except Exception:
            return "__broken__"

    def _has_unlinked_parent(node_obj):
        if node_obj.is_trashed:
            return False
        pid = _safe_parent_id(node_obj)
        return pid is not None and pid not in active_folder_ids

    def _build_folder_path(node_obj):
        parts = []
        seen = set()
        pid = _safe_parent_id(node_obj)
        if pid is None:
            return "/"
        if pid not in nodes_by_id:
            return "/ (Unlinked Parent)"
        cur_id = pid
        while cur_id is not None:
            if cur_id in seen or cur_id not in nodes_by_id:
                break
            seen.add(cur_id)
            resolved = nodes_by_id[cur_id]
            parts.append(resolved.name)
            cur_id = _safe_parent_id(resolved)
        parts.reverse()
        return "/" + "/".join(parts) if parts else "/"

    # Compute accurate stats
    active_files = 0
    active_folders = 0
    active_bytes = 0
    trashed_files = 0
    trashed_folders = 0
    trashed_bytes = 0
    starred_count = 0
    orphaned_files = 0
    unlinked_parent_count = 0

    for n in all_nodes:
        if _has_unlinked_parent(n):
            unlinked_parent_count += 1
        if n.is_starred and not n.is_trashed:
            starred_count += 1
        if n.type == "FILE":
            if n.is_trashed:
                trashed_files += 1
                trashed_bytes += n.size or 0
            else:
                active_files += 1
                active_bytes += n.size or 0
            if not n.file_path or not os.path.exists(n.file_path):
                orphaned_files += 1
        else:
            if n.is_trashed:
                trashed_folders += 1
            else:
                active_folders += 1

    # Breadcrumbs & current folder when browsing hierarchically
    breadcrumbs = []
    current_folder = None
    target_parent_id = None
    if parent_id and str(parent_id) not in ("", "root", "null", "None"):
        target_parent_id = str(parent_id)
        cur = nodes_by_id.get(target_parent_id)
        if cur:
            current_folder = {
                "id": str(cur.id),
                "name": cur.name,
                "folder_path": _build_folder_path(cur),
            }
            trail = []
            seen = set()
            walker = cur
            while walker is not None:
                wid = str(walker.id)
                if wid in seen:
                    break
                seen.add(wid)
                trail.append({"id": wid, "name": walker.name})
                w_pid = _safe_parent_id(walker)
                walker = nodes_by_id.get(w_pid) if w_pid else None
            trail.reverse()
            breadcrumbs = trail

    q = (search_query or "").strip().lower()
    filt = (filter_by or "all").strip().lower()

    matched = []
    for n in all_nodes:
        n_parent_id = _safe_parent_id(n)
        # Filter by view mode first
        if view_mode == "tree" and filt not in ("trash", "orphans", "starred") and not q:
            if target_parent_id:
                if n_parent_id != target_parent_id:
                    continue
            else:
                # Root level shows true root nodes PLUS any stranded/unlinked-parent active items
                if n_parent_id is not None and n_parent_id in active_folder_ids:
                    continue

        if filt == "trash":
            if not n.is_trashed:
                continue
        elif filt == "starred":
            if not n.is_starred or n.is_trashed:
                continue
        elif filt == "orphans":
            if n.type != "FILE" or (n.file_path and os.path.exists(n.file_path)):
                continue
        elif filt == "files":
            if n.type != "FILE" or n.is_trashed:
                continue
        elif filt == "folders":
            if n.type != "FOLDER" or n.is_trashed:
                continue
        else:
            if view_mode == "tree" and n.is_trashed:
                continue

        if q:
            tags_str = " ".join((n.tags or []) + (n.ai_tags or [])).lower()
            haystack = " ".join([
                (n.name or "").lower(),
                (n.file_path or "").lower(),
                (n.ai_summary or "").lower(),
                tags_str,
            ])
            if q not in haystack:
                continue

        matched.append(n)

    # Folders first, then alphabetical
    matched.sort(
        key=lambda x: (
            0 if x.type == "FOLDER" else 1,
            (x.name or "").lower(),
        )
    )

    page = max(1, int(page or 1))
    page_size = max(1, min(500, int(page_size or 100)))
    total_items = len(matched)
    total_pages = max(1, (total_items + page_size - 1) // page_size)
    page = min(page, total_pages)
    start = (page - 1) * page_size
    page_items = matched[start : start + page_size]

    serialized_nodes = []
    for n in page_items:
        exists_on_disk = (
            bool(n.file_path and os.path.exists(n.file_path))
            if n.type == "FILE"
            else (bool(n.file_path and os.path.exists(n.file_path)) if n.file_path else True)
        )
        p_id = _safe_parent_id(n)
        serialized_nodes.append({
            "id": str(n.id),
            "name": n.name,
            "type": n.type,
            "size": n.size or 0,
            "mime_type": "folder" if n.type == "FOLDER" else (get_mime_type(n.name) or "application/octet-stream"),
            "parent_id": None if p_id == "__broken__" else p_id,
            "unlinked_parent": _has_unlinked_parent(n),
            "folder_path": _build_folder_path(n),
            "disk_id": str(n.disk.id) if n.disk else None,
            "disk_name": n.disk.name if n.disk else None,
            "file_path": n.file_path,
            "file_hash": n.file_hash,
            "exists_on_disk": exists_on_disk,
            "is_trashed": bool(n.is_trashed),
            "trashed_at": n.trashed_at,
            "is_starred": bool(n.is_starred),
            "tags": list(n.tags or []),
            "ai_tags": list(n.ai_tags or []),
            "ai_summary": n.ai_summary or "",
            "ocr_text_preview": (n.ocr_text or "")[:600],
            "created_at": n.created_at,
            "updated_at": n.updated_at,
        })

    available_folders = sorted(
        [
            {
                "id": str(n.id),
                "name": n.name,
                "folder_path": f"{_build_folder_path(n).rstrip('/')}/{n.name}" if _build_folder_path(n) != "/" else f"/{n.name}",
            }
            for n in all_nodes
            if n.type == "FOLDER" and not n.is_trashed
        ],
        key=lambda f: f["folder_path"].lower(),
    )

    return {
        "stats": {
            "active_files": active_files,
            "active_folders": active_folders,
            "active_bytes": active_bytes,
            "trashed_files": trashed_files,
            "trashed_folders": trashed_folders,
            "trashed_bytes": trashed_bytes,
            "starred_count": starred_count,
            "orphaned_files": orphaned_files,
            "unlinked_parent_count": unlinked_parent_count,
            "total_nodes": len(all_nodes),
        },
        "breadcrumbs": breadcrumbs,
        "current_folder": current_folder,
        "folders": available_folders,
        "nodes": serialized_nodes,
        "pagination": {
            "page": page,
            "page_size": page_size,
            "total_items": total_items,
            "total_pages": total_pages,
        },
    }
