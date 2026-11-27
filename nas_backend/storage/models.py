from mongoengine import *
import datetime


# -------------------------------
# Storage Disk Model
# -------------------------------
class StorageDisk(Document):

    name = StringField(required=True)

    mount_path = StringField(
        required=True,
        unique=True
    )

    total_space = LongField(required=True)

    system_used_space = LongField(default=0)

    nas_used_space = LongField(default=0)

    is_active = BooleanField(default=True)

    created_at = DateTimeField(
        default=datetime.datetime.utcnow
    )

    last_checked = DateTimeField(
        default=datetime.datetime.utcnow
    )

    meta = {
        "collection": "storage_disks",
        "indexes": [
            "is_active",
            "mount_path",
        ]
    }
    

# -------------------------------
# User Storage Mapping
# -------------------------------
class UserStorageMapping(Document):

    user_id = IntField(
        required=True
    )

    disk = ReferenceField(
        StorageDisk,
        required=True
    )

    storage_path = StringField(
        required=True
    )

    is_primary = BooleanField(
        default=False
    )

    created_at = DateTimeField(
        default=datetime.datetime.utcnow
    )

    meta = {
        "collection": "user_storage_mappings",
        "indexes": [
            "user_id",
            "disk",
            ("user_id", "disk"),
        ]
    }


# -------------------------------
# Node Model (Files & Folders)
# -------------------------------
class Node(Document):

    NODE_TYPE = ("FILE", "FOLDER")

    name = StringField(required=True)

    type = StringField(
        required=True,
        choices=NODE_TYPE
    )

    owner_id = IntField(required=True)

    parent = ReferenceField(
        "self",
        null=True
    )

    disk = ReferenceField(
        StorageDisk,
        null=True
    )

    file_path = StringField()

    size = LongField(default=0)

    file_hash = StringField()
    
    thumbnail_path = StringField()

    # Soft delete / Recycle Bin
    is_trashed = BooleanField(default=False)
    trashed_at = DateTimeField(null=True)

    # Organization & Starred
    is_starred = BooleanField(default=False)
    tags = ListField(StringField(), default=list)
    color = StringField(null=True)

    # AI Metadata & Search
    ocr_text = StringField(null=True)
    ai_summary = StringField(null=True)
    ai_tags = ListField(StringField(), default=list)
    
    created_at = DateTimeField(
        default=datetime.datetime.utcnow
    )

    updated_at = DateTimeField(
        default=datetime.datetime.utcnow
    )

    meta = {
        "collection": "nodes",
        "indexes": [
            "owner_id",
            "parent",
            "is_trashed",
            "is_starred",
            "tags",
            ("owner_id", "parent"),
            ("owner_id", "name"),
            ("owner_id", "is_trashed"),
            ("disk", "type"),
            {
                "fields": ["$name", "$ocr_text", "$ai_summary"],
                "default_language": "english"
            }
        ]
    }


# -------------------------------
# Upload Session
# -------------------------------
class UploadSession(Document):

    upload_id = StringField(
        required=True,
        unique=True
    )

    owner_id = IntField(required=True)

    filename = StringField(required=True)

    total_size = LongField(required=True)

    total_chunks = IntField(required=True)

    uploaded_chunks = ListField(
        IntField(),
        default=list
    )

    chunk_size = IntField(required=True)

    parent = ReferenceField(
        Node,
        null=True
    )

    disk = ReferenceField(
        StorageDisk,
        required=True
    )

    temp_path = StringField(required=True)

    is_completed = BooleanField(default=False)

    created_at = DateTimeField(
        default=datetime.datetime.utcnow
    )
    file_hash = StringField()

    meta = {
        "collection": "upload_sessions",
        "indexes": [
            "upload_id",
            "owner_id",
            "is_completed",
        ]
    }


# -------------------------------
# Internal User Share Model
# -------------------------------
class Share(Document):
    
    node = ReferenceField(
        Node,
        required=True,
        reverse_delete_rule=CASCADE
    )

    shared_by_id = IntField(required=True) 

    shared_with_id = IntField(required=True)

    permission = StringField(default="VIEW", choices=["VIEW", "CONTRIBUTOR", "ADMIN"])

    created_at = DateTimeField(
        default=datetime.datetime.utcnow
    )

    meta = {
        "collection": "shares",
        "indexes": [
            "shared_by_id",  
            "shared_with_id",
            "node",
            {
                "fields": [
                    "shared_with_id",
                    "node"
                ],
                "unique": True
            }
        ]
    }


# -------------------------------
# Public Share Link Model
# -------------------------------
class PublicShare(Document):

    node = ReferenceField(
        Node,
        required=True,
        reverse_delete_rule=CASCADE
    )

    share_token = StringField(
        required=True,
        unique=True
    )

    password_hash = StringField(null=True)

    expires_at = DateTimeField(null=True)

    max_downloads = IntField(null=True)

    download_count = IntField(default=0)

    created_by = IntField(required=True)

    is_active = BooleanField(default=True)

    allow_download = BooleanField(default=True)

    created_at = DateTimeField(
        default=datetime.datetime.utcnow
    )

    meta = {
        "collection": "public_shares",
        "indexes": [
            "share_token",
            "created_by",
            "is_active",
            "expires_at"
        ]
    }


# -------------------------------
# User Storage Quota Model
# -------------------------------
class UserQuota(Document):

    user_id = IntField(
        required=True,
        unique=True
    )

    max_bytes = LongField(
        default=53687091200  # Default 50 GB
    )

    used_bytes = LongField(default=0)

    updated_at = DateTimeField(
        default=datetime.datetime.utcnow
    )

    meta = {
        "collection": "user_quotas",
        "indexes": [
            "user_id"
        ]
    }


# -------------------------------
# Activity / Audit Log Model
# -------------------------------
class ActivityLog(Document):

    user_id = IntField(null=True)

    username = StringField(null=True)

    action = StringField(
        required=True
    )  # e.g., UPLOAD, DELETE, TRASH, RESTORE, SHARE, DOWNLOAD, RENAME, MOVE, AI_ANALYZE

    target_id = StringField(null=True)

    target_name = StringField(null=True)

    details = DictField(default=dict)

    ip_address = StringField(null=True)

    created_at = DateTimeField(
        default=datetime.datetime.utcnow
    )

    meta = {
        "collection": "activity_logs",
        "indexes": [
            "user_id",
            "action",
            "created_at",
            ("user_id", "created_at")
        ]
    }


# -------------------------------
# Backup Record Model
# -------------------------------
class BackupRecord(Document):

    backup_type = StringField(
        required=True,
        choices=["USER", "DISK"]
    )

    user_id = IntField()

    disk = ReferenceField(
        StorageDisk,
        required=False,
        null=True
    )

    backup_file = StringField(required=True)

    created_by = IntField(required=True)

    created_at = DateTimeField(
        default=datetime.datetime.utcnow
    )

    meta = {
        "collection": "backup_records",
        "indexes": [
            "backup_type",
            "created_at",
        ]
    }
