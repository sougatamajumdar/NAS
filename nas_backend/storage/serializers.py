import mimetypes
from rest_framework import serializers
from django.contrib.auth import get_user_model
from .models import Node, Share, StorageDisk, PublicShare, UserQuota
from django.contrib.auth import authenticate
import os

User = get_user_model()


class CreateFolderSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=255)
    parent_id = serializers.CharField(required=False, allow_null=True)

    def validate(self, data):
        request = self.context["request"]
        parent_id = data.get("parent_id")
        parent = None

        if parent_id:
            try:
                parent = Node.objects.get(
                    id=parent_id,
                    owner_id=request.user.id
                )
            except Node.DoesNotExist:
                raise serializers.ValidationError("Parent not found")

            if parent.type != "FOLDER":
                raise serializers.ValidationError("Parent must be a folder")

        existing = Node.objects.filter(
            owner_id=request.user.id,
            parent=parent,
            name=data["name"],
            is_trashed=False
        ).first()

        if existing:
            raise serializers.ValidationError("Folder already exists")

        data["parent"] = parent
        return data


class NodeListSerializer(serializers.Serializer):
    id = serializers.CharField(source="pk")
    name = serializers.CharField()
    type = serializers.CharField()
    size = serializers.IntegerField(default=0)
    created_at = serializers.DateTimeField()
    
    parent_id = serializers.SerializerMethodField()
    parent_name = serializers.SerializerMethodField()
    mime_type = serializers.SerializerMethodField()
    thumbnail_url = serializers.SerializerMethodField()

    is_trashed = serializers.BooleanField(default=False)
    trashed_at = serializers.DateTimeField(required=False, allow_null=True)
    is_starred = serializers.BooleanField(default=False)
    tags = serializers.ListField(child=serializers.CharField(), default=list)
    color = serializers.CharField(required=False, allow_null=True)

    ocr_text = serializers.CharField(required=False, allow_null=True)
    ai_summary = serializers.CharField(required=False, allow_null=True)
    ai_tags = serializers.ListField(child=serializers.CharField(), default=list)

    def get_parent_id(self, obj):
        try:
            return str(obj.parent.id) if obj.parent else None
        except Exception:
            return None

    def get_parent_name(self, obj):
        try:
            return obj.parent.name if obj.parent else None
        except Exception:
            return None

    def get_mime_type(self, obj):
        if obj.type != "FILE":
            return None
        mime, _ = mimetypes.guess_type(obj.name)
        return mime or "application/octet-stream"

    def get_thumbnail_url(self, obj):
        request = self.context.get("request")
        if obj.type != "FILE":
            return None

        mime, _ = mimetypes.guess_type(obj.name)
        if not mime:
            return None

        if mime.startswith("image/") or mime.startswith("video/"):
            if request:
                return request.build_absolute_uri(f"/api/thumbnail/{obj.id}/")
            return f"/api/thumbnail/{obj.id}/"

        return None


class FileUploadSerializer(serializers.Serializer):
    file = serializers.FileField()
    parent_id = serializers.CharField(required=False, allow_null=True)
    conflict_mode = serializers.ChoiceField(
        choices=["fail", "keep_both", "overwrite"],
        default="fail",
        required=False
    )

    def validate(self, data):
        request = self.context["request"]
        parent_id = data.get("parent_id")
        conflict_mode = data.get("conflict_mode", "fail")

        if parent_id:
            try:
                parent = Node.objects.get(id=parent_id, owner_id=request.user.id)
            except Node.DoesNotExist:
                raise serializers.ValidationError("Parent folder not found")

            if parent.type != "FOLDER":
                raise serializers.ValidationError("Parent must be a folder")

            data["parent"] = parent
        else:
            data["parent"] = None

        existing = Node.objects.filter(
            owner_id=request.user.id,
            parent=data["parent"],
            name=data["file"].name,
            type="FILE",
            is_trashed=False
        ).first()

        if existing and conflict_mode == "fail":
            raise serializers.ValidationError("File already exists")

        data["existing_node"] = existing
        return data


class ShareSerializer(serializers.Serializer):
    node_id = serializers.CharField()
    user_id = serializers.IntegerField()
    permission = serializers.ChoiceField(
        choices=["VIEW", "CONTRIBUTOR", "ADMIN"],
        default="VIEW",
        required=False
    )

    def validate(self, data):
        request = self.context["request"]

        try:
            node = Node.objects.get(id=data["node_id"])
        except Node.DoesNotExist:
            raise serializers.ValidationError("Node not found")

        if node.owner_id != request.user.id:
            raise serializers.ValidationError("Only owner can share")

        try:
            user = User.objects.get(id=data["user_id"])
        except User.DoesNotExist:
            raise serializers.ValidationError("User not found")

        if user.id == request.user.id:
            raise serializers.ValidationError("Cannot share with yourself")

        existing = Share.objects.filter(
            node=node,
            shared_with_id=user.id
        ).first()

        if existing:
            raise serializers.ValidationError("Already shared with this user")

        data["node"] = node
        data["shared_user"] = user
        return data


class SharedNodeSerializer(serializers.Serializer):
    id = serializers.SerializerMethodField()
    share_id = serializers.CharField(source="pk")
    name = serializers.SerializerMethodField()
    type = serializers.SerializerMethodField()
    size = serializers.SerializerMethodField()
    owner = serializers.SerializerMethodField()
    mime_type = serializers.SerializerMethodField()
    thumbnail_url = serializers.SerializerMethodField()
    created_at = serializers.SerializerMethodField()
    permission = serializers.CharField(default="VIEW")

    def _safe_node(self, obj):
        try:
            return obj.node
        except Exception:
            return None

    def get_id(self, obj):
        node = self._safe_node(obj)
        return str(node.id) if node else None

    def get_name(self, obj):
        node = self._safe_node(obj)
        return node.name if node else "Deleted Item"

    def get_type(self, obj):
        node = self._safe_node(obj)
        return node.type if node else "FILE"

    def get_size(self, obj):
        node = self._safe_node(obj)
        return node.size if node else 0

    def get_created_at(self, obj):
        node = self._safe_node(obj)
        return node.created_at if node else obj.created_at

    def get_mime_type(self, obj):
        node = self._safe_node(obj)
        if not node or node.type != "FILE":
            return None
        mime, _ = mimetypes.guess_type(node.name)
        return mime or "application/octet-stream"

    def get_owner(self, obj):
        node = self._safe_node(obj)
        if not node:
            return None
        try:
            user = User.objects.get(id=node.owner_id)
            return {
                "id": user.id,
                "username": user.username
            }
        except User.DoesNotExist:
            return None

    def get_thumbnail_url(self, obj):
        node = self._safe_node(obj)
        request = self.context.get("request")
        if not node or node.type != "FILE":
            return None

        mime, _ = mimetypes.guess_type(node.name)
        if not mime:
            return None

        if mime.startswith("image/") or mime.startswith("video/"):
            if request:
                return request.build_absolute_uri(f"/api/thumbnail/{node.id}/")
            return f"/api/thumbnail/{node.id}/"

        return None


class StorageDiskSerializer(serializers.Serializer):
    mount_path = serializers.CharField()

    def validate_mount_path(self, value):
        if not os.path.exists(value):
            raise serializers.ValidationError("Mount path does not exist")
        if not os.path.isdir(value):
            raise serializers.ValidationError("Mount path must be directory")
        if not os.access(value, os.W_OK):
            raise serializers.ValidationError("Mount path is not writable")

        existing = StorageDisk.objects.filter(mount_path=value).first()
        if existing:
            raise serializers.ValidationError("Disk already added")

        return value


class StorageDiskListSerializer(serializers.Serializer):
    id = serializers.CharField(source="pk")
    name = serializers.CharField()
    mount_path = serializers.CharField()
    total_space = serializers.IntegerField()
    system_used_space = serializers.IntegerField()
    nas_used_space = serializers.IntegerField()
    available_space = serializers.SerializerMethodField()
    is_active = serializers.BooleanField()
    created_at = serializers.DateTimeField()
    last_checked = serializers.DateTimeField()

    def get_available_space(self, obj):
        return obj.total_space - obj.system_used_space


class AdminCreateUserSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=150)
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, min_length=6)
    is_staff = serializers.BooleanField(default=False)
    is_superuser = serializers.BooleanField(default=False)

    def validate_username(self, value):
        if User.objects.filter(username=value).exists():
            raise serializers.ValidationError("Username already exists")
        return value

    def validate_email(self, value):
        if User.objects.filter(email=value).exists():
            raise serializers.ValidationError("Email already exists")
        return value


class AdminUserListSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = (
            "id",
            "username",
            "email",
            "is_staff",
            "is_superuser",
            "is_active",
            "date_joined",
        )


class BackupCreateSerializer(serializers.Serializer):
    backup_type = serializers.ChoiceField(choices=["USER", "DISK"])
    user_id = serializers.IntegerField(required=False)
    disk_id = serializers.CharField(required=False)

    def validate(self, data):
        backup_type = data["backup_type"]
        if backup_type == "USER" and not data.get("user_id"):
            raise serializers.ValidationError("user_id required")
        if backup_type == "DISK" and not data.get("disk_id"):
            raise serializers.ValidationError("disk_id required")
        return data


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField()
    password = serializers.CharField()

    def validate(self, data):
        user = authenticate(
            username=data["username"],
            password=data["password"]
        )
        if not user:
            raise serializers.ValidationError("Invalid credentials")
        if not user.is_active:
            raise serializers.ValidationError("User disabled")
        data["user"] = user
        return data


class InitiateUploadSerializer(serializers.Serializer):
    filename = serializers.CharField()
    total_size = serializers.IntegerField(min_value=1)
    total_chunks = serializers.IntegerField(min_value=1)
    chunk_size = serializers.IntegerField(min_value=1)
    file_hash = serializers.CharField()
    parent_id = serializers.CharField(required=False, allow_null=True)
    conflict_mode = serializers.ChoiceField(
        choices=["fail", "keep_both", "overwrite"],
        default="fail",
        required=False
    )

    def validate(self, data):
        request = self.context["request"]
        parent_id = data.get("parent_id")

        if parent_id:
            try:
                parent = Node.objects.get(
                    id=parent_id,
                    owner_id=request.user.id
                )
            except Node.DoesNotExist:
                raise serializers.ValidationError("Parent folder not found")

            if parent.type != "FOLDER":
                raise serializers.ValidationError("Parent must be a folder")

            data["parent"] = parent
        else:
            data["parent"] = None

        return data


class MySharedNodeSerializer(serializers.Serializer):
    id = serializers.SerializerMethodField()
    share_id = serializers.CharField(source="pk")
    user_id = serializers.IntegerField(source="shared_with_id")
    username = serializers.SerializerMethodField()
    name = serializers.SerializerMethodField()
    type = serializers.SerializerMethodField()
    size = serializers.SerializerMethodField()
    mime_type = serializers.SerializerMethodField()
    created_at = serializers.SerializerMethodField()
    thumbnail_url = serializers.SerializerMethodField()
    permission = serializers.CharField(default="VIEW")

    def _safe_node(self, obj):
        try:
            return obj.node
        except Exception:
            return None

    def get_username(self, obj):
        try:
            user = User.objects.get(id=obj.shared_with_id)
            return user.username
        except User.DoesNotExist:
            return None

    def get_id(self, obj):
        node = self._safe_node(obj)
        return str(node.id) if node else None

    def get_name(self, obj):
        node = self._safe_node(obj)
        return node.name if node else "Deleted Item"

    def get_type(self, obj):
        node = self._safe_node(obj)
        return node.type if node else "FILE"

    def get_size(self, obj):
        node = self._safe_node(obj)
        return node.size if node else 0

    def get_created_at(self, obj):
        return obj.created_at

    def get_mime_type(self, obj):
        node = self._safe_node(obj)
        if not node or node.type != "FILE":
            return None
        mime, _ = mimetypes.guess_type(node.name)
        return mime or "application/octet-stream"

    def get_thumbnail_url(self, obj):
        node = self._safe_node(obj)
        request = self.context.get("request")
        if not node or node.type != "FILE":
            return None
        mime, _ = mimetypes.guess_type(node.name)
        if not mime:
            return None
        if mime.startswith("image/") or mime.startswith("video/"):
            if request:
                return request.build_absolute_uri(f"/api/thumbnail/{node.id}/")
            return f"/api/thumbnail/{node.id}/"
        return None


# ========================================================
# NEW FEATURE SERIALIZERS
# ========================================================

class PublicShareCreateSerializer(serializers.Serializer):
    node_id = serializers.CharField()
    password = serializers.CharField(required=False, allow_blank=True, allow_null=True, write_only=True)
    expires_in_hours = serializers.IntegerField(required=False, allow_null=True, min_value=1, default=168)
    expires_at = serializers.DateTimeField(required=False, allow_null=True)
    allow_download = serializers.BooleanField(required=False, default=True)
    max_downloads = serializers.IntegerField(required=False, allow_null=True, min_value=1)


class PublicShareListSerializer(serializers.Serializer):
    id = serializers.CharField(source="pk")
    share_token = serializers.CharField()
    token = serializers.CharField(source="share_token")
    node_id = serializers.SerializerMethodField()
    node_name = serializers.SerializerMethodField()
    node_type = serializers.SerializerMethodField()
    node_size = serializers.SerializerMethodField()
    has_password = serializers.SerializerMethodField()
    is_password_protected = serializers.SerializerMethodField()
    allow_download = serializers.SerializerMethodField()
    expires_at = serializers.DateTimeField()
    download_count = serializers.IntegerField()
    max_downloads = serializers.IntegerField()
    is_active = serializers.BooleanField()
    created_at = serializers.DateTimeField()

    def _safe_node(self, obj):
        try:
            return obj.node
        except Exception:
            return None

    def get_node_id(self, obj):
        node = self._safe_node(obj)
        return str(node.id) if node else None

    def get_node_name(self, obj):
        node = self._safe_node(obj)
        return node.name if node else "Deleted Item"

    def get_node_type(self, obj):
        node = self._safe_node(obj)
        return node.type if node else "FILE"

    def get_node_size(self, obj):
        node = self._safe_node(obj)
        return node.size if node else 0

    def get_has_password(self, obj):
        return bool(obj.password_hash)

    def get_is_password_protected(self, obj):
        return bool(obj.password_hash)

    def get_allow_download(self, obj):
        return getattr(obj, "allow_download", True)


class BatchNodesSerializer(serializers.Serializer):
    node_ids = serializers.ListField(
        child=serializers.CharField(),
        min_length=1
    )
    target_parent_id = serializers.CharField(required=False, allow_null=True, allow_blank=True)


class TagUpdateSerializer(serializers.Serializer):
    tags = serializers.ListField(
        child=serializers.CharField(),
        required=False,
        default=list
    )
    color = serializers.CharField(required=False, allow_null=True, allow_blank=True)


class ChangePasswordSerializer(serializers.Serializer):
    old_password = serializers.CharField(required=True)
    new_password = serializers.CharField(required=True, min_length=6)


class UserQuotaSerializer(serializers.Serializer):
    user_id = serializers.IntegerField()
    max_bytes = serializers.IntegerField()
    used_bytes = serializers.IntegerField()
    free_bytes = serializers.IntegerField()
    usage_percentage = serializers.FloatField()
    is_exceeded = serializers.BooleanField()


class AIChatSerializer(serializers.Serializer):
    question = serializers.CharField(required=False, allow_blank=True)
    message = serializers.CharField(required=False, allow_blank=True)
    node_ids = serializers.ListField(
        child=serializers.CharField(),
        required=False,
        default=list
    )

    def validate(self, attrs):
        prompt = attrs.get("question") or attrs.get("message")
        if not prompt or len(prompt.strip()) < 2:
            raise serializers.ValidationError("A 'question' or 'message' with at least 2 characters is required.")
        attrs["question"] = prompt.strip()
        return attrs


class AISearchSerializer(serializers.Serializer):
    q = serializers.CharField(required=False, allow_blank=True)
    query = serializers.CharField(required=False, allow_blank=True)
    limit = serializers.IntegerField(required=False, default=20, min_value=1, max_value=100)

    def validate(self, attrs):
        search_query = attrs.get("q") or attrs.get("query")
        if not search_query or not search_query.strip():
            raise serializers.ValidationError("A non-empty 'q' or 'query' parameter is required.")
        attrs["q"] = search_query.strip()
        return attrs
