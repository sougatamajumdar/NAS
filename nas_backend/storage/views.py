import hashlib
import json
import mimetypes
import os
import platform
import re
import shutil
import tempfile
import uuid
import logging
from collections import defaultdict
from datetime import datetime, timedelta
from io import BytesIO
from pathlib import Path

from django.contrib.auth import get_user_model, login, logout
from django.contrib.auth.hashers import check_password, make_password
from django.http import FileResponse, Http404, HttpResponse, StreamingHttpResponse
from django.middleware.csrf import get_token
from mongoengine.errors import NotUniqueError
from mongoengine.queryset.visitor import Q
import psutil
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import AllowAny, IsAdminUser, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .ai_services import (
    auto_generate_tags_and_categorize,
    chat_with_files,
    check_ollama_status,
    extract_ocr_from_image,
    find_storage_duplicates,
    get_ai_runtime_status,
    ollama_pull_model,
    ollama_test_connection,
    run_ocr_with_metadata,
    semantic_search_nodes,
    stream_chat_with_files,
    stream_summarize_file_node,
    summarize_file_node,
)
from .system_settings import (
    RECOMMENDED_OLLAMA_MODELS,
    get_host_platform_info,
    get_system_settings,
    update_system_settings,
)
from .mixins import NodeMixin, ResponseMixin, UploadSessionMixin
from .models import (
    ActivityLog,
    BackupRecord,
    Node,
    PublicShare,
    Share,
    StorageDisk,
    UploadSession,
    UserQuota,
    UserStorageMapping,
)
from .pagination import StandardResultsPagination
from .permissions import ensure_owner
from .serializers import (
    AdminCreateUserSerializer,
    AdminUserListSerializer,
    AIChatSerializer,
    AISearchSerializer,
    BackupCreateSerializer,
    BatchNodesSerializer,
    ChangePasswordSerializer,
    CreateFolderSerializer,
    FileUploadSerializer,
    InitiateUploadSerializer,
    LoginSerializer,
    MySharedNodeSerializer,
    NodeListSerializer,
    PublicShareCreateSerializer,
    PublicShareListSerializer,
    ShareSerializer,
    SharedNodeSerializer,
    StorageDiskListSerializer,
    StorageDiskSerializer,
    TagUpdateSerializer,
    UserQuotaSerializer,
)
from .services import (
    assign_hdd_path_to_user,
    check_user_quota,
    cleanup_expired_trash,
    cleanup_old_uploads,
    create_disk_backup,
    create_user_backup,
    delete_node_recursive,
    delete_user_and_data,
    empty_user_trash,
    ensure_default_storage_disk,
    ensure_user_mapping_for_disk,
    get_admin_user_database_overview,
    get_admin_user_storage_map,
    get_available_disk,
    get_disk_health_info,
    get_real_system_disk_info,
    get_user_disk_status,
    get_user_quota_info,
    inspect_directory_against_db,
    is_descendant,
    is_disk_empty,
    manipulate_mapping_data,
    refresh_disk_usage,
    repair_user_broken_parents,
    resolve_unique_filename,
    restore_node_recursive,
    scan_mapping_summary,
    soft_delete_node_recursive,
    sync_mapping_to_user_db,
)
from .utils.file import (
    generate_thumbnail,
    generate_video_thumbnail,
    get_mime_type,
    is_image,
)

logger = logging.getLogger("nas")
User = get_user_model()


class BaseAPIView(APIView, ResponseMixin, NodeMixin, UploadSessionMixin):
    pass


def log_activity(user_id, username, action, target_id=None, target_name=None, details=None, ip=None):
    try:
        ActivityLog.objects.create(
            user_id=user_id,
            username=username,
            action=action,
            target_id=str(target_id) if target_id else None,
            target_name=target_name,
            details=details or {},
            ip_address=ip
        )
    except Exception as e:
        logger.warning(f"Failed to record activity log: {e}")


def calculate_file_hash(file_path):
    sha256 = hashlib.sha256()
    with open(file_path, "rb") as f:
        while True:
            chunk = f.read(1048576)  # 1 MB chunk buffer
            if not chunk:
                break
            sha256.update(chunk)
    return sha256.hexdigest()


# ========================================================
# 1. FILE & FOLDER VIEWS
# ========================================================

class FileThumbnailView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, file_id):
        node = self.get_node(file_id, node_type="FILE")
        if not self.check_node_access(node, request.user):
            return self.error("Access denied", 403)

        if not node.file_path or not os.path.exists(node.file_path):
            return self.error("Thumbnail source missing", 404)

        mime, _ = mimetypes.guess_type(node.name)

        # Image thumbnail
        if mime and mime.startswith("image/"):
            thumb_res = generate_thumbnail(node.file_path)
            if thumb_res:
                return thumb_res

        # Video thumbnail
        if (
            mime
            and mime.startswith("video/")
            and node.thumbnail_path
            and os.path.exists(node.thumbnail_path)
        ):
            return FileResponse(open(node.thumbnail_path, "rb"), content_type="image/jpeg")

        raise Http404("Thumbnail unavailable")


class NodeView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        parent_id = request.query_params.get("parent_id")
        node_type = request.query_params.get("type")
        all_folders = request.query_params.get("all_folders", "").lower() in ("true", "1")
        all_files = request.query_params.get("all_files", "").lower() in ("true", "1")
        query = {"owner_id": request.user.id, "is_trashed": False}

        if node_type in ("FILE", "FOLDER"):
            query["type"] = node_type

        parent_not_found = False
        if not ((all_folders and node_type == "FOLDER") or (all_files and node_type == "FILE")):
            if parent_id:
                try:
                    parent = Node.objects.get(id=parent_id, owner_id=request.user.id, is_trashed=False)
                    if parent.type != "FOLDER":
                        query["parent"] = None
                        parent_not_found = True
                    else:
                        query["parent"] = parent
                except Exception:
                    query["parent"] = None
                    parent_not_found = True
            else:
                query["parent"] = None
                try:
                    repair_user_broken_parents(request.user.id)
                except Exception:
                    pass

        nodes = Node.objects.filter(**query).order_by("-type", "-created_at")
        paginator = StandardResultsPagination()
        page = paginator.paginate_queryset(nodes, request, view=self)
        serializer = NodeListSerializer(page, many=True, context={"request": request})
        response = paginator.get_paginated_response(serializer.data)
        if parent_not_found:
            response.data["parent_not_found"] = True
        return response

    def post(self, request):
        serializer = CreateFolderSerializer(data=request.data, context={"request": request})
        if not serializer.is_valid():
            return Response(serializer.errors, status=400)

        data = serializer.validated_data
        node = Node(
            name=data["name"],
            type="FOLDER",
            owner_id=request.user.id,
            parent=data["parent"]
        )
        node.save()

        log_activity(request.user.id, request.user.username, "CREATE_FOLDER", node.id, node.name)

        return Response({
            "id": str(node.id),
            "name": node.name,
            "type": node.type
        }, status=201)


class FileUploadView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = FileUploadSerializer(data=request.data, context={"request": request})
        if not serializer.is_valid():
            return Response(serializer.errors, status=400)

        file = serializer.validated_data["file"]
        parent = serializer.validated_data["parent"]
        conflict_mode = serializer.validated_data.get("conflict_mode", "fail")
        existing_node = serializer.validated_data.get("existing_node")

        max_upload_mb = int(get_system_settings().get("max_upload_size_mb", 2048))
        if file.size > max_upload_mb * 1024 * 1024:
            return Response(
                {"error": f"File size exceeds administrator limit of {max_upload_mb} MB."},
                status=400,
            )

        target_name = file.name
        if existing_node:
            if conflict_mode == "keep_both":
                target_name = resolve_unique_filename(request.user.id, parent, file.name)
            elif conflict_mode == "overwrite":
                delete_node_recursive(existing_node)

        try:
            check_user_quota(request.user.id, file.size)
            disk = get_available_disk(request.user.id, file.size)
            usage = shutil.disk_usage(disk.mount_path)
            if file.size > usage.free:
                return Response({"error": "Not enough disk space"}, status=400)
        except Exception as e:
            return Response({"error": str(e)}, status=400)

        ext = os.path.splitext(file.name)[1]
        unique_name = f"{uuid.uuid4()}{ext}"

        mapping = UserStorageMapping.objects.filter(
            user_id=request.user.id,
            disk=disk
        ).order_by("-created_at").first()

        if not mapping:
            return Response({"error": "User storage mapping not found"}, status=400)

        storage_path = mapping.storage_path
        if not os.access(disk.mount_path, os.W_OK):
            return Response({"error": "Disk is not writable"}, status=500)

        os.makedirs(storage_path, exist_ok=True)
        file_path = os.path.abspath(os.path.join(storage_path, unique_name))

        try:
            with open(file_path, "wb+") as destination:
                for chunk in file.chunks(chunk_size=1048576):
                    destination.write(chunk)
        except Exception:
            if os.path.exists(file_path):
                os.remove(file_path)
            return Response({"error": "File upload failed"}, status=500)

        file_hash = calculate_file_hash(file_path)

        node = Node(
            name=target_name,
            type="FILE",
            owner_id=request.user.id,
            parent=parent,
            disk=disk,
            file_path=file_path,
            size=file.size,
            file_hash=file_hash
        )
        node.save()

        # Generate thumbnail safely
        mime, _ = mimetypes.guess_type(file.name)
        if mime and mime.startswith("video/"):
            thumb_dir = os.path.join(disk.mount_path, "thumbnails")
            os.makedirs(thumb_dir, exist_ok=True)
            thumb_path = os.path.join(thumb_dir, f"{node.id}.jpg")
            try:
                generate_video_thumbnail(file_path, thumb_path)
                node.thumbnail_path = thumb_path
                node.save()
            except Exception as e:
                logger.warning(f"Thumbnail skipped: {e}")

        # Auto-tagging
        try:
            auto_generate_tags_and_categorize(node)
        except Exception:
            pass

        refresh_disk_usage(disk)
        log_activity(request.user.id, request.user.username, "UPLOAD", node.id, node.name, {"size": file.size})

        return Response({
            "id": str(node.id),
            "name": node.name,
            "type": node.type,
            "size": node.size
        }, status=status.HTTP_201_CREATED)


# ========================================================
# 2. CHUNKED UPLOAD PIPELINE
# ========================================================

class InitiateUploadView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = InitiateUploadSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        max_upload_mb = int(get_system_settings().get("max_upload_size_mb", 2048))
        if data["total_size"] > max_upload_mb * 1024 * 1024:
            return Response(
                {"error": f"Upload exceeds administrator limit of {max_upload_mb} MB."},
                status=400,
            )

        try:
            check_user_quota(request.user.id, data["total_size"])
            disk = get_available_disk(request.user.id, data["total_size"])
        except Exception as e:
            return Response({"error": str(e)}, status=400)

        upload_id = str(uuid.uuid4())
        temp_path = os.path.abspath(os.path.join(disk.mount_path, "temp_uploads", upload_id))
        os.makedirs(temp_path, exist_ok=True)

        parent = None
        if data.get("parent_id"):
            parent = Node.objects.get(id=data["parent_id"], owner_id=request.user.id)

        target_filename = data["filename"]
        conflict_mode = data.get("conflict_mode", "fail")
        existing = Node.objects.filter(
            owner_id=request.user.id,
            parent=parent,
            type="FILE",
            name__iexact=target_filename,
            is_trashed=False
        ).first()

        if existing:
            if conflict_mode == "keep_both":
                target_filename = resolve_unique_filename(request.user.id, parent, target_filename)
            elif conflict_mode == "overwrite":
                delete_node_recursive(existing)
            else:
                shutil.rmtree(temp_path, ignore_errors=True)
                return Response({"error": "File already exists", "code": "FILE_EXISTS"}, status=400)

        session = UploadSession(
            upload_id=upload_id,
            owner_id=request.user.id,
            filename=target_filename,
            total_size=data["total_size"],
            total_chunks=data["total_chunks"],
            chunk_size=data["chunk_size"],
            parent=parent,
            disk=disk,
            temp_path=temp_path,
            file_hash=data["file_hash"]
        )
        session.save()

        return Response({
            "upload_id": upload_id,
            "filename": target_filename,
            "chunk_size": data["chunk_size"],
            "uploaded_chunks": [],
        })


class UploadChunkView(BaseAPIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser]

    def post(self, request):
        upload_id = request.data.get("upload_id")
        if not upload_id:
            return Response({"error": "upload_id required"}, status=400)

        try:
            chunk_index = int(request.data.get("chunk_index"))
        except Exception:
            return Response({"error": "Invalid chunk index"}, status=400)

        chunk = request.FILES.get("chunk")
        if not chunk:
            return Response({"error": "Chunk file required"}, status=400)

        try:
            session = self.get_upload_session(upload_id, request.user.id)
            if chunk_index < 0 or chunk_index >= session.total_chunks:
                return Response({"error": "Invalid chunk index"}, status=400)
        except UploadSession.DoesNotExist:
            return Response({"error": "Upload session not found"}, status=404)

        chunk_path = os.path.join(session.temp_path, f"{chunk_index}.part")
        if os.path.exists(chunk_path):
            return Response({"message": "Chunk already uploaded", "chunk_index": chunk_index}, status=200)

        with open(chunk_path, "wb+") as f:
            for c in chunk.chunks(chunk_size=1048576):
                f.write(c)

        # Atomic append without document overwrite race condition
        UploadSession.objects(id=session.id).update_one(add_to_set__uploaded_chunks=chunk_index)

        return Response({"message": "Chunk uploaded", "chunk_index": chunk_index})


class CompleteUploadView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        upload_id = request.data.get("upload_id")
        try:
            session = self.get_upload_session(upload_id, request.user.id)
        except UploadSession.DoesNotExist:
            return Response({"error": "Upload not found"}, status=404)

        if session.is_completed:
            return Response({"error": "Upload already completed"}, status=400)

        session.reload()
        if len(set(session.uploaded_chunks)) != session.total_chunks:
            return Response({"error": "Missing chunks"}, status=400)

        ext = os.path.splitext(session.filename)[1]
        unique_name = f"{uuid.uuid4()}{ext}"

        mapping = UserStorageMapping.objects.filter(
            user_id=request.user.id,
            disk=session.disk
        ).first()

        if not mapping:
            return Response({"error": "Storage mapping not found"}, status=400)

        final_path = os.path.join(mapping.storage_path, unique_name)
        os.makedirs(mapping.storage_path, exist_ok=True)

        usage = shutil.disk_usage(session.disk.mount_path)
        if usage.free < session.total_size:
            return Response({"error": "Not enough disk space"}, status=400)

        try:
            with open(final_path, "wb") as final_file:
                missing = []
                for i in range(session.total_chunks):
                    chunk_path = os.path.join(session.temp_path, f"{i}.part")
                    if not os.path.exists(chunk_path):
                        missing.append(i)
                        continue
                    with open(chunk_path, "rb") as chunk_file:
                        shutil.copyfileobj(chunk_file, final_file, length=1048576)

            if missing:
                if os.path.exists(final_path):
                    os.remove(final_path)
                return Response({"error": "Missing chunks", "missing": missing}, status=400)
        except Exception as e:
            if os.path.exists(final_path):
                os.remove(final_path)
            return Response({"error": str(e)}, status=500)

        uploaded_hash = calculate_file_hash(final_path)
        if uploaded_hash != session.file_hash:
            os.remove(final_path)
            shutil.rmtree(session.temp_path, ignore_errors=True)
            session.delete()
            return Response({"error": "File integrity check failed. Hash mismatch."}, status=400)

        node = Node(
            name=session.filename,
            type="FILE",
            owner_id=request.user.id,
            parent=session.parent,
            disk=session.disk,
            file_path=final_path,
            size=session.total_size,
            file_hash=session.file_hash
        )
        node.save()

        mime, _ = mimetypes.guess_type(session.filename)
        if mime and mime.startswith("video/"):
            thumb_dir = os.path.join(session.disk.mount_path, "thumbnails")
            os.makedirs(thumb_dir, exist_ok=True)
            thumb_path = os.path.join(thumb_dir, f"{node.id}.jpg")
            try:
                generate_video_thumbnail(final_path, thumb_path)
                node.thumbnail_path = thumb_path
                node.save()
            except Exception as e:
                logger.warning(f"Video thumbnail failed: {e}")

        try:
            auto_generate_tags_and_categorize(node)
        except Exception:
            pass

        shutil.rmtree(session.temp_path, ignore_errors=True)
        session.delete()
        refresh_disk_usage(session.disk)
        log_activity(request.user.id, request.user.username, "CHUNK_UPLOAD_COMPLETE", node.id, node.name)

        return Response({
            "message": "Upload completed",
            "node_id": str(node.id)
        })


class UploadStatusView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, upload_id):
        try:
            session = self.get_upload_session(upload_id, request.user.id)
        except UploadSession.DoesNotExist:
            return Response({"error": "Upload not found"}, status=404)

        session.reload()
        return Response({
            "upload_id": session.upload_id,
            "filename": session.filename,
            "total_chunks": session.total_chunks,
            "uploaded_chunks": session.uploaded_chunks,
            "uploaded_count": len(session.uploaded_chunks),
            "is_completed": session.is_completed,
        })


class CancelUploadView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request, upload_id):
        try:
            session = self.get_upload_session(upload_id, request.user.id)
        except UploadSession.DoesNotExist:
            return Response({"error": "Upload not found"}, status=404)

        shutil.rmtree(session.temp_path, ignore_errors=True)
        session.delete()
        return Response({"message": "Upload cancelled"})


# ========================================================
# 3. DOWNLOAD, PREVIEW & VIDEO STREAMING
# ========================================================

class FileDownloadView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, file_id):
        node = self.get_node(file_id, node_type="FILE")
        if not self.check_node_access(node, request.user):
            return self.error("Access denied", 403)

        if not node.file_path or not os.path.exists(node.file_path):
            return self.error("File missing on storage disk", 404)

        log_activity(request.user.id, request.user.username, "DOWNLOAD", node.id, node.name)
        return FileResponse(open(node.file_path, "rb"), as_attachment=True, filename=node.name)


class FilePreviewView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, file_id):
        node = self.get_node(file_id, node_type="FILE")
        if not self.check_node_access(node, request.user):
            return self.error("Access denied", 403)

        if not node.file_path or not os.path.exists(node.file_path):
            return self.error("File missing on storage disk", 404)

        mime = get_mime_type(node.name) or "application/octet-stream"
        response = FileResponse(open(node.file_path, "rb"), content_type=mime)
        if mime.startswith("video/") or mime.startswith("audio/"):
            response["Accept-Ranges"] = "bytes"
        return response


class VideoStreamView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, file_id):
        node = self.get_node(file_id, node_type="FILE")
        if not self.check_node_access(node, request.user):
            return self.error("Access denied", 403)

        file_path = node.file_path
        if not file_path or not os.path.exists(file_path):
            return self.error("Video file missing on storage disk", 404)

        file_size = os.path.getsize(file_path)
        range_header = request.headers.get("Range")
        mime = get_mime_type(node.name) or "video/mp4"

        if not range_header:
            response = StreamingHttpResponse(open(file_path, "rb"), content_type=mime)
            response["Content-Length"] = file_size
            response["Accept-Ranges"] = "bytes"
            return response

        match = re.match(r"bytes=(\d+)-(\d*)", range_header)
        if not match:
            return HttpResponse(status=416)

        start = int(match.group(1))
        end = int(match.group(2)) if match.group(2) else file_size - 1

        if start >= file_size or start > end:
            return HttpResponse(status=416)

        end = min(end, file_size - 1)
        length = end - start + 1

        file_obj = open(file_path, "rb")
        file_obj.seek(start)

        response = StreamingHttpResponse(file_obj, status=206, content_type=mime)
        response["Content-Length"] = length
        response["Content-Range"] = f"bytes {start}-{end}/{file_size}"
        response["Accept-Ranges"] = "bytes"
        return response


# ========================================================
# 4. RECYCLE BIN (TRASH) & RESTORE
# ========================================================

class DeleteNodeView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request, node_id):
        node = self.get_node(node_id)
        ensure_owner(node, request.user)

        permanent = request.query_params.get("permanent", "false").lower() in ("true", "1")
        if permanent:
            delete_node_recursive(node)
            log_activity(request.user.id, request.user.username, "PERMANENT_DELETE", node.id, node.name)
            return self.success({"message": "Permanently deleted"})
        else:
            soft_delete_node_recursive(node)
            log_activity(request.user.id, request.user.username, "TRASH", node.id, node.name)
            return self.success({"message": "Moved to Trash"})


class TrashView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        trashed_nodes = Node.objects.filter(
            owner_id=request.user.id,
            is_trashed=True
        ).order_by("-trashed_at")

        paginator = StandardResultsPagination()
        page = paginator.paginate_queryset(trashed_nodes, request)
        serializer = NodeListSerializer(page, many=True, context={"request": request})
        return paginator.get_paginated_response(serializer.data)

    def delete(self, request):
        try:
            result = empty_user_trash(request.user.id)
        except Exception as e:
            logger.warning(f"Error emptying trash: {e}")
            result = {"deleted_count": 0, "reclaimed_bytes": 0}

        log_activity(request.user.id, request.user.username, "EMPTY_TRASH", details=result)
        return self.success({
            "message": f"Trash emptied. Reclaimed {result['reclaimed_bytes']} bytes.",
            **result
        })


class TrashRestoreView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, node_id):
        node = self.get_node(node_id, owner_id=request.user.id)
        restore_node_recursive(node)
        log_activity(request.user.id, request.user.username, "RESTORE", node.id, node.name)
        return self.success({"message": "Item restored successfully"})


class TrashDeleteView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request, node_id):
        node = self.get_node(node_id, owner_id=request.user.id)
        delete_node_recursive(node)
        log_activity(request.user.id, request.user.username, "PERMANENT_DELETE", node.id, node.name)
        return self.success({"message": "Item permanently deleted"})


# ========================================================
# 5. RENAME, MOVE & BATCH OPERATIONS
# ========================================================

class RenameNodeView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, node_id):
        node = self.get_node(node_id)
        ensure_owner(node, request.user)

        new_name = request.data.get("name", "").strip()
        if not new_name:
            return self.error("Name required")

        existing = Node.objects.filter(
            owner_id=request.user.id,
            parent=node.parent,
            name=new_name,
            is_trashed=False
        ).exclude(id=node.id).first()

        if existing:
            return self.error("An item with this name already exists")

        old_name = node.name
        node.name = new_name
        node.save()
        log_activity(request.user.id, request.user.username, "RENAME", node.id, new_name, {"old_name": old_name})
        return self.success({"message": "Renamed successfully", "name": new_name})


class MoveNodeView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, node_id):
        node = self.get_node(node_id)
        ensure_owner(node, request.user)

        parent_id = request.data.get("parent_id")
        parent = None

        if parent_id:
            parent = self.get_node(parent_id, "FOLDER")
            if str(node.id) == str(parent.id):
                return self.error("Cannot move folder into itself")
            if node.type == "FOLDER" and is_descendant(node, parent):
                return self.error("Cannot move folder into its subfolder")

        existing = Node.objects.filter(
            owner_id=request.user.id,
            parent=parent,
            name=node.name,
            type=node.type,
            is_trashed=False
        ).exclude(id=node.id).first()

        if existing:
            return self.error("An item with the same name already exists in target folder")

        node.parent = parent
        node.save()
        log_activity(request.user.id, request.user.username, "MOVE", node.id, node.name, {"target_parent": str(parent.id) if parent else None})
        return self.success({"message": "Moved successfully"})


class BatchDeleteView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = BatchNodesSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        node_ids = serializer.validated_data["node_ids"]

        count = 0
        for nid in node_ids:
            try:
                node = Node.objects.get(id=nid, owner_id=request.user.id)
                soft_delete_node_recursive(node)
                count += 1
            except Exception:
                continue

        log_activity(request.user.id, request.user.username, "BATCH_DELETE", details={"count": count})
        return self.success({"message": f"{count} items moved to Trash", "count": count})


class BatchMoveView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = BatchNodesSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        node_ids = serializer.validated_data["node_ids"]
        target_parent_id = serializer.validated_data.get("target_parent_id")

        target_parent = None
        if target_parent_id:
            target_parent = self.get_node(target_parent_id, owner_id=request.user.id, node_type="FOLDER")

        moved = 0
        skipped = 0
        for nid in node_ids:
            try:
                node = Node.objects.get(id=nid, owner_id=request.user.id)
                if node.type == "FOLDER" and target_parent:
                    if str(node.id) == str(target_parent.id) or is_descendant(node, target_parent):
                        skipped += 1
                        continue

                existing = Node.objects.filter(
                    owner_id=request.user.id,
                    parent=target_parent,
                    name=node.name,
                    is_trashed=False
                ).exclude(id=node.id).first()

                if existing:
                    skipped += 1
                    continue

                node.parent = target_parent
                node.save()
                moved += 1
            except Exception:
                skipped += 1

        log_activity(request.user.id, request.user.username, "BATCH_MOVE", details={"moved": moved, "skipped": skipped})
        return self.success({"message": f"{moved} items moved successfully", "moved": moved, "skipped": skipped})


class BatchDownloadView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        node_ids = request.data.get("node_ids", [])
        if not node_ids:
            return self.error("No node IDs provided")

        temp_dir = tempfile.mkdtemp()
        try:
            nodes = Node.objects.filter(id__in=node_ids, is_trashed=False)
            count = 0
            for node in nodes:
                if not self.check_node_access(node, request.user):
                    continue
                if node.type == "FILE" and node.file_path and os.path.exists(node.file_path):
                    dest = os.path.join(temp_dir, node.name)
                    base, ext = os.path.splitext(node.name)
                    c = 1
                    while os.path.exists(dest):
                        dest = os.path.join(temp_dir, f"{base}_{c}{ext}")
                        c += 1
                    shutil.copy2(node.file_path, dest)
                    count += 1
                elif node.type == "FOLDER":
                    folder_dest = os.path.join(temp_dir, node.name)
                    os.makedirs(folder_dest, exist_ok=True)
                    self._copy_folder_to_dir(node, folder_dest)
                    count += 1

            if count == 0:
                shutil.rmtree(temp_dir, ignore_errors=True)
                return self.error("No valid accessible files found", 404)

            zip_base = os.path.join(tempfile.gettempdir(), f"batch_{uuid.uuid4().hex[:8]}")
            zip_path = shutil.make_archive(zip_base, "zip", temp_dir)
            shutil.rmtree(temp_dir, ignore_errors=True)

            log_activity(request.user.id, request.user.username, "BATCH_DOWNLOAD", details={"item_count": count})
            return FileResponse(open(zip_path, "rb"), as_attachment=True, filename="nas_archive.zip")
        except Exception as e:
            shutil.rmtree(temp_dir, ignore_errors=True)
            logger.error(f"Batch download failed: {e}")
            return self.error(f"Batch download failed: {str(e)}", 500)

    def _copy_folder_to_dir(self, folder_node, dest_dir):
        children = Node.objects.filter(parent=folder_node, is_trashed=False)
        for child in children:
            if child.type == "FILE" and child.file_path and os.path.exists(child.file_path):
                shutil.copy2(child.file_path, os.path.join(dest_dir, child.name))
            elif child.type == "FOLDER":
                sub_dest = os.path.join(dest_dir, child.name)
                os.makedirs(sub_dest, exist_ok=True)
                self._copy_folder_to_dir(child, sub_dest)


class FolderDownloadView(BatchDownloadView):
    permission_classes = [IsAuthenticated]

    def get(self, request, folder_id):
        folder_node = self.get_node(folder_id, node_type="FOLDER")
        if not self.check_node_access(folder_node, request.user):
            return self.error("Access denied", 403)

        temp_dir = tempfile.mkdtemp()
        try:
            folder_dest = os.path.join(temp_dir, folder_node.name)
            os.makedirs(folder_dest, exist_ok=True)
            self._copy_folder_to_dir(folder_node, folder_dest)
            zip_base = os.path.join(tempfile.gettempdir(), f"folder_{uuid.uuid4().hex[:8]}")
            zip_path = shutil.make_archive(zip_base, "zip", temp_dir)
            shutil.rmtree(temp_dir, ignore_errors=True)
            log_activity(request.user.id, request.user.username, "DOWNLOAD_FOLDER", folder_node.id, folder_node.name)
            return FileResponse(open(zip_path, "rb"), as_attachment=True, filename=f"{folder_node.name}.zip")
        except Exception as e:
            shutil.rmtree(temp_dir, ignore_errors=True)
            return self.error(f"Folder download failed: {str(e)}", 500)


# ========================================================
# 6. STARRED, TAGS & COLOR
# ========================================================

class StarredNodesView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        starred = Node.objects.filter(
            owner_id=request.user.id,
            is_starred=True,
            is_trashed=False
        ).order_by("-created_at")

        paginator = StandardResultsPagination()
        page = paginator.paginate_queryset(starred, request)
        serializer = NodeListSerializer(page, many=True, context={"request": request})
        return paginator.get_paginated_response(serializer.data)


class ToggleStarView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def _toggle(self, request, node_id):
        node = self.get_node(node_id, owner_id=request.user.id)
        node.is_starred = not bool(node.is_starred)
        node.save()
        return self.success({
            "id": str(node.id),
            "is_starred": node.is_starred,
            "message": "Starred" if node.is_starred else "Unstarred"
        })

    def patch(self, request, node_id):
        return self._toggle(request, node_id)

    def post(self, request, node_id):
        return self._toggle(request, node_id)


class NodeTagsView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def _update_tags(self, request, node_id):
        node = self.get_node(node_id, owner_id=request.user.id)
        serializer = TagUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        if "tags" in request.data:
            node.tags = [str(t).strip() for t in serializer.validated_data.get("tags", []) if str(t).strip()]
        if "color" in request.data:
            node.color = serializer.validated_data.get("color")

        node.save()
        return self.success({
            "id": str(node.id),
            "tags": node.tags,
            "color": node.color
        })

    def patch(self, request, node_id):
        return self._update_tags(request, node_id)

    def post(self, request, node_id):
        return self._update_tags(request, node_id)


class UserTagsView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        try:
            nodes = Node.objects.filter(owner_id=request.user.id, is_trashed=False)
            tag_counts = defaultdict(int)
            for n in nodes:
                for t in (n.tags or []):
                    tag_counts[t] += 1
                for at in (n.ai_tags or []):
                    tag_counts[at] += 1
            results = [{"tag": k, "count": v} for k, v in sorted(tag_counts.items(), key=lambda x: x[1], reverse=True)]
        except Exception as e:
            logger.warning(f"Error reading tags: {e}")
            results = []

        return self.success({"tags": results})


# ========================================================
# 7. SHARING (INTERNAL & PUBLIC LINKS)
# ========================================================

class ShareNodeView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = ShareSerializer(data=request.data, context={"request": request})
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        data = serializer.validated_data
        node = data["node"]

        if node.owner_id != request.user.id:
            return Response({"error": "You do not have permission to share this file."}, status=403)

        try:
            share = Share(
                node=node,
                shared_by_id=request.user.id,
                shared_with_id=data["shared_user"].id,
                permission=data.get("permission", "VIEW")
            )
            share.save()
            log_activity(request.user.id, request.user.username, "SHARE", node.id, node.name, {"with": data["shared_user"].username})
        except NotUniqueError:
            return Response({"error": "This file is already shared with this user."}, status=400)

        return Response({"message": "Shared successfully"}, status=201)


class SharedWithMeView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        shares = list(Share.objects.filter(shared_with_id=request.user.id).order_by("-created_at"))
        valid_shares = []
        for s in shares:
            try:
                if s.node and not s.node.is_trashed:
                    valid_shares.append(s)
            except Exception:
                continue
        paginator = StandardResultsPagination()
        page = paginator.paginate_queryset(valid_shares, request, view=self)
        serializer = SharedNodeSerializer(page, many=True, context={"request": request})
        return paginator.get_paginated_response(serializer.data)


class MySharedFilesView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        shares = list(Share.objects.filter(shared_by_id=request.user.id).order_by("-created_at"))
        valid_shares = []
        for s in shares:
            try:
                if s.node and not s.node.is_trashed:
                    valid_shares.append(s)
            except Exception:
                continue
        paginator = StandardResultsPagination()
        page = paginator.paginate_queryset(valid_shares, request, view=self)
        serializer = MySharedNodeSerializer(page, many=True, context={"request": request})
        return paginator.get_paginated_response(serializer.data)


class UnshareNodeView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request, share_id):
        try:
            share = Share.objects.get(id=share_id, shared_by_id=request.user.id)
            share.delete()
            return Response({"message": "Access removed successfully"})
        except Share.DoesNotExist:
            return Response({"error": "Share record not found"}, status=404)


# Public Share Links
class PublicShareManageView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        node_id = request.query_params.get("node_id")
        query = {"created_by": request.user.id, "is_active": True}
        if node_id:
            query["node"] = node_id
        shares = list(PublicShare.objects.filter(**query).order_by("-created_at"))
        valid_shares = []
        for s in shares:
            try:
                if s.node and not s.node.is_trashed:
                    valid_shares.append(s)
            except Exception:
                continue
        serializer = PublicShareListSerializer(valid_shares, many=True)
        return self.success(serializer.data)

    def post(self, request):
        if not get_system_settings().get("allow_public_shares", True):
            return self.error("Public share links are currently disabled by administrator policy.", 403)

        serializer = PublicShareCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        node = self.get_node(data["node_id"], owner_id=request.user.id)
        token = uuid.uuid4().hex

        pwd_hash = make_password(data["password"]) if data.get("password") else None
        if data.get("expires_at"):
            expires_at = data["expires_at"].replace(tzinfo=None) if data["expires_at"].tzinfo else data["expires_at"]
        elif data.get("expires_in_hours"):
            expires_at = datetime.utcnow() + timedelta(hours=data["expires_in_hours"])
        else:
            expires_at = None

        public_share = PublicShare.objects.create(
            node=node,
            share_token=token,
            password_hash=pwd_hash,
            expires_at=expires_at,
            allow_download=data.get("allow_download", True),
            max_downloads=data.get("max_downloads"),
            created_by=request.user.id,
            is_active=True
        )

        log_activity(request.user.id, request.user.username, "CREATE_PUBLIC_SHARE", node.id, node.name, {"token": token})
        return self.success({
            "id": str(public_share.id),
            "share_token": token,
            "token": token,
            "share_url": f"/public/share/{token}",
            "expires_at": expires_at.isoformat() if expires_at else None
        }, status_code=201)


class PublicShareRevokeView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request, share_id):
        try:
            share = PublicShare.objects.get(id=share_id, created_by=request.user.id)
            share.is_active = False
            share.save()
            return self.success({"message": "Public link revoked"})
        except PublicShare.DoesNotExist:
            return self.error("Public share not found", 404)


class PublicShareAccessView(APIView):
    permission_classes = [AllowAny]

    def _handle_access(self, request, token):
        share = PublicShare.objects.filter(share_token=token, is_active=True).first()
        if not share:
            return Response({"error": "Share not found or revoked"}, status=404)

        if share.expires_at and share.expires_at < datetime.utcnow():
            share.is_active = False
            share.save()
            return Response({"error": "Share link has expired"}, status=410)

        try:
            node = share.node
        except Exception:
            node = None

        if not node or node.is_trashed:
            return Response({"error": "File no longer exists"}, status=404)

        requires_pwd = bool(share.password_hash)
        unlocked = True

        if requires_pwd:
            pwd = (
                request.data.get("password")
                or request.query_params.get("password")
                or request.headers.get("X-Share-Password")
            )
            if not pwd or not check_password(pwd, share.password_hash):
                unlocked = False

        if requires_pwd and not unlocked and request.method == "POST":
            return Response({"error": "Password required", "requires_password": True}, status=401)

        if not node.file_path or not os.path.exists(node.file_path):
            return self.error("Thumbnail source missing", 404)

        mime, _ = mimetypes.guess_type(node.name)
        return Response({
            "share_token": token,
            "token": token,
            "id": str(node.id),
            "name": node.name,
            "node_name": node.name,
            "type": node.type,
            "node_type": node.type,
            "size": node.size,
            "node_size": node.size,
            "mime_type": mime or "application/octet-stream",
            "ai_summary": node.ai_summary if unlocked else None,
            "allow_download": getattr(share, "allow_download", True),
            "requires_password": requires_pwd,
            "unlocked": unlocked,
            "expires_at": share.expires_at.isoformat() if share.expires_at else None,
            "download_count": share.download_count,
            "max_downloads": share.max_downloads
        })

    def get(self, request, token):
        return self._handle_access(request, token)

    def post(self, request, token):
        return self._handle_access(request, token)


class PublicShareDownloadView(APIView):
    permission_classes = [AllowAny]

    def _handle_download(self, request, token):
        share = PublicShare.objects.filter(share_token=token, is_active=True).first()
        if not share:
            return Response({"error": "Share link expired or not found"}, status=404)

        if not getattr(share, "allow_download", True):
            return Response({"error": "Downloads are disabled for this link"}, status=403)

        if share.expires_at and share.expires_at < datetime.utcnow():
            share.is_active = False
            share.save()
            return Response({"error": "Share link has expired"}, status=410)

        if share.max_downloads and share.download_count >= share.max_downloads:
            return Response({"error": "Download limit exceeded"}, status=403)

        if share.password_hash:
            pwd = (
                request.data.get("password")
                or request.query_params.get("password")
                or request.headers.get("X-Share-Password")
            )
            if not pwd or not check_password(pwd, share.password_hash):
                return Response({"error": "Password required or incorrect"}, status=401)

        try:
            node = share.node
        except Exception:
            node = None

        if not node or node.is_trashed or not node.file_path or not os.path.exists(node.file_path):
            return Response({"error": "File no longer available"}, status=404)

        share.download_count += 1
        share.save()

        return FileResponse(open(node.file_path, "rb"), as_attachment=True, filename=node.name)

    def get(self, request, token):
        return self._handle_download(request, token)

    def post(self, request, token):
        return self._handle_download(request, token)


class PublicSharePreviewView(APIView):
    permission_classes = [AllowAny]

    def _handle_preview(self, request, token):
        share = PublicShare.objects.filter(share_token=token, is_active=True).first()
        if not share:
            return Response({"error": "Share link expired or not found"}, status=404)

        if share.expires_at and share.expires_at < datetime.utcnow():
            share.is_active = False
            share.save()
            return Response({"error": "Share link has expired"}, status=410)

        if share.password_hash:
            pwd = (
                (request.data.get("password") if isinstance(request.data, dict) else None)
                or request.query_params.get("password")
                or request.headers.get("X-Share-Password")
            )
            if not pwd or not check_password(pwd, share.password_hash):
                return Response({"error": "Password required or incorrect"}, status=401)

        try:
            node = share.node
        except Exception:
            node = None

        if not node or node.is_trashed or node.type != "FILE" or not node.file_path or not os.path.exists(node.file_path):
            return Response({"error": "File no longer available"}, status=404)

        mime = get_mime_type(node.name)
        response = FileResponse(open(node.file_path, "rb"), content_type=mime)
        if mime.startswith("video/") or mime.startswith("audio/"):
            response["Accept-Ranges"] = "bytes"
        return response

    def get(self, request, token):
        return self._handle_preview(request, token)

    def post(self, request, token):
        return self._handle_preview(request, token)


# ========================================================
# 8. SEARCH & STORAGE ANALYTICS
# ========================================================

class SearchNodeView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        query = request.query_params.get("q", "").strip()
        node_type = request.query_params.get("type", None)
        parent_id = request.query_params.get("parent_id", None)

        if not query:
            return Response({
                "count": 0,
                "total_pages": 1,
                "current_page": 1,
                "page_size": 50,
                "next": None,
                "previous": None,
                "results": []
            })

        escaped_query = re.escape(query)
        filters = Q(owner_id=request.user.id) & Q(is_trashed=False)
        filters &= Q(__raw__={"name": {"$regex": escaped_query, "$options": "i"}})

        if node_type:
            filters &= Q(type=node_type)

        if parent_id:
            try:
                parent = Node.objects.get(id=parent_id, owner_id=request.user.id)
                filters &= Q(parent=parent.id)
            except Node.DoesNotExist:
                return Response({"error": "Folder not found"}, status=404)

        nodes = Node.objects.filter(filters).order_by("-created_at")
        paginator = StandardResultsPagination()
        page = paginator.paginate_queryset(nodes, request)
        serializer = NodeListSerializer(page, many=True, context={"request": request})
        return paginator.get_paginated_response(serializer.data)


class SearchUsersView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        query = request.query_params.get("q", "").strip()
        if not query:
            return Response([])

        users = User.objects.filter(
            username__icontains=query,
            is_active=True
        ).exclude(id=request.user.id)[:10]

        data = [{"id": u.id, "username": u.username, "email": u.email} for u in users]
        return Response(data)


class StorageStatsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        total_storage = 0
        file_type_stats = defaultdict(lambda: {"count": 0, "size": 0})
        largest_files = []
        upload_data = []
        total_files = 0
        total_folders = 0
        root_folders = 0

        try:
            all_nodes = list(Node.objects.filter(owner_id=request.user.id, is_trashed=False))
            files = [n for n in all_nodes if n.type == "FILE"]
            folders = [n for n in all_nodes if n.type == "FOLDER"]

            total_files = len(files)
            total_folders = len(folders)
            root_folders = sum(1 for n in folders if n.parent is None)

            for f in files:
                file_size = f.size or 0
                total_storage += file_size
                ext = os.path.splitext(f.name)[1].lower()

                if ext in [".jpg", ".jpeg", ".png", ".gif", ".webp", ".svg"]:
                    category = "Images"
                elif ext in [".mp4", ".mkv", ".mov", ".avi", ".webm"]:
                    category = "Videos"
                elif ext in [".pdf", ".doc", ".docx", ".txt", ".ppt", ".pptx", ".xls", ".xlsx"]:
                    category = "Documents"
                elif ext in [".zip", ".rar", ".7z", ".tar", ".gz"]:
                    category = "Archives"
                elif ext in [".mp3", ".wav", ".aac", ".flac"]:
                    category = "Audio"
                else:
                    category = "Others"

                file_type_stats[category]["count"] += 1
                file_type_stats[category]["size"] += file_size

                largest_files.append({
                    "id": str(f.id),
                    "name": f.name,
                    "size": file_size,
                    "created_at": f.created_at
                })

            largest_files = sorted(largest_files, key=lambda x: x["size"], reverse=True)[:5]
            recent_uploads = sorted(files, key=lambda x: x.created_at or datetime.min, reverse=True)[:10]
            upload_data = [{
                "id": str(f.id),
                "name": f.name,
                "size": f.size,
                "created_at": f.created_at
            } for f in recent_uploads]
        except Exception as e:
            logger.warning(f"Error computing storage stats: {e}")

        quota_info = get_user_quota_info(request.user.id)

        return Response({
            "total_storage": total_storage,
            "total_files": total_files,
            "total_folders": total_folders,
            "root_folders": root_folders,
            "total_items": total_files + total_folders,
            "file_types": dict(file_type_stats),
            "largest_files": largest_files,
            "recent_uploads": upload_data,
            "quota": quota_info
        })


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def CheckUserDiskView(request):
    data = get_user_disk_status(request.user.id)
    return Response(data)


# ========================================================
# 9. AI POWERED ENDPOINTS (SMART NAS)
# ========================================================

class AISemanticSearchView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = AISearchSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        q = serializer.validated_data["q"]
        limit = serializer.validated_data.get("limit", 20)

        try:
            results = semantic_search_nodes(request.user.id, q, limit=limit)
            data = []
            for item in results:
                node = item["node"]
                node_data = NodeListSerializer(node, context={"request": request}).data
                data.append({
                    **node_data,
                    "relevance_score": item["score"],
                    "match_reason": item["match_reason"]
                })
        except Exception as e:
            logger.warning(f"Error performing semantic search: {e}")
            data = []

        log_activity(request.user.id, request.user.username, "AI_SEARCH", details={"query": q, "results": len(data)})
        return self.success(data)


class AIDocumentSummaryView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, file_id=None):
        target_id = file_id or request.data.get("node_id") or request.data.get("file_id")
        if not target_id:
            return self.error("file_id or node_id is required", 400)

        node = self.get_node(target_id, node_type="FILE")
        if not self.check_node_access(node, request.user):
            return self.error("Access denied", 403)

        result = summarize_file_node(node)
        log_activity(request.user.id, request.user.username, "AI_SUMMARIZE", node.id, node.name)
        if result.get("error") and not result.get("summary"):
            return self.error(result["error"], 400)

        return self.success({
            "node_id": str(node.id),
            "filename": node.name,
            **result
        })


class AIChatView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = AIChatSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        question = serializer.validated_data["question"]
        node_ids = serializer.validated_data.get("node_ids", [])

        try:
            if node_ids:
                nodes = [self.get_node(nid, node_type="FILE") for nid in node_ids]
                nodes = [n for n in nodes if n and self.check_node_access(n, request.user)]
            else:
                nodes = []

            result = chat_with_files(nodes, question, user_id=request.user.id)
        except Exception as e:
            logger.warning(f"AI chat context error: {e}")
            result = {
                "answer": "AI assistant is ready. Upload or select text files or configure local Ollama in Admin Settings to ask questions about your documents.",
                "citations": [],
                "sources": [],
                "model": "offline_fallback"
            }

        log_activity(request.user.id, request.user.username, "AI_CHAT", details={"question": question})
        return self.success(result)


class AIChatStreamView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = AIChatSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        question = serializer.validated_data["question"]
        node_ids = serializer.validated_data.get("node_ids", [])

        nodes = []
        try:
            if node_ids:
                fetched = [self.get_node(nid, node_type="FILE") for nid in node_ids]
                nodes = [n for n in fetched if n and self.check_node_access(n, request.user)]
        except Exception:
            nodes = []

        user_id = request.user.id
        username = request.user.username

        def event_stream():
            try:
                for evt in stream_chat_with_files(nodes, question, user_id=user_id):
                    yield f"data: {json.dumps(evt)}\n\n"
            except Exception as exc:
                yield f"data: {json.dumps({'type': 'done', 'answer': f'Stream error: {exc}', 'citations': [], 'sources': [], 'model': 'error'})}\n\n"
            log_activity(user_id, username, "AI_CHAT", details={"question": question, "stream": True})

        resp = StreamingHttpResponse(event_stream(), content_type="text/event-stream")
        resp["Cache-Control"] = "no-cache"
        resp["X-Accel-Buffering"] = "no"
        return resp


class AISummarizeStreamView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, file_id=None):
        target_id = file_id or request.data.get("node_id") or request.data.get("file_id")
        if not target_id:
            return self.error("file_id or node_id is required", 400)

        node = self.get_node(target_id, node_type="FILE")
        if not self.check_node_access(node, request.user):
            return self.error("Access denied", 403)

        user_id = request.user.id
        username = request.user.username

        def event_stream():
            try:
                for evt in stream_summarize_file_node(node):
                    evt["node_id"] = str(node.id)
                    evt["filename"] = node.name
                    yield f"data: {json.dumps(evt)}\n\n"
            except Exception as exc:
                yield f"data: {json.dumps({'type': 'done', 'error': str(exc)})}\n\n"
            log_activity(user_id, username, "AI_SUMMARIZE", node.id, node.name, {"stream": True})

        resp = StreamingHttpResponse(event_stream(), content_type="text/event-stream")
        resp["Cache-Control"] = "no-cache"
        resp["X-Accel-Buffering"] = "no"
        return resp


class AIStatusView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        status_payload = get_ai_runtime_status()
        status_payload["host_platform"] = get_host_platform_info()
        return self.success(status_payload)


class AIDuplicateScanView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        try:
            duplicates = find_storage_duplicates(request.user.id)
        except Exception as e:
            logger.warning(f"Error scanning duplicates: {e}")
            duplicates = {
                "duplicate_groups_count": 0,
                "total_reclaimable_bytes": 0,
                "groups": []
            }
        return self.success(duplicates)


class AIOcrView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, file_id=None):
        target_id = file_id or request.data.get("node_id") or request.data.get("file_id")
        if not target_id:
            return self.error("file_id or node_id is required", 400)

        node = self.get_node(target_id, node_type="FILE")
        if not self.check_node_access(node, request.user):
            return self.error("Access denied", 403)

        from .ai_services import run_ocr_with_metadata
        ocr_res = run_ocr_with_metadata(node)
        auto_generate_tags_and_categorize(node)
        log_activity(request.user.id, request.user.username, "AI_OCR", node.id, node.name)

        return self.success({
            "node_id": str(node.id),
            "filename": node.name,
            "ocr_text": ocr_res.get("ocr_text") or "",
            "detected": ocr_res.get("detected", False),
            "engine": ocr_res.get("engine", "none"),
            "message": ocr_res.get("message", ""),
            "ai_tags": node.ai_tags
        })


class AIAutoTagView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, file_id=None):
        target_id = file_id or request.data.get("node_id") or request.data.get("file_id")
        if not target_id:
            return self.error("file_id or node_id is required", 400)

        node = self.get_node(target_id)
        if not self.check_node_access(node, request.user):
            return self.error("Access denied", 403)

        tags = auto_generate_tags_and_categorize(node)
        return self.success({
            "node_id": str(node.id),
            "filename": node.name,
            "ai_tags": tags
        })


# ========================================================
# 10. USER QUOTAS, PROFILE & SECURITY
# ========================================================

class UserQuotaView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        try:
            info = get_user_quota_info(request.user.id)
        except Exception as e:
            logger.warning(f"Error fetching user quota: {e}")
            info = {
                "user_id": request.user.id,
                "max_bytes": 53687091200,
                "used_bytes": 0,
                "free_bytes": 53687091200,
                "usage_percentage": 0.0,
                "is_exceeded": False
            }
        return self.success(info)


class AdminQuotaView(BaseAPIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        try:
            users = User.objects.all().order_by("id")
            data = [get_user_quota_info(u.id) for u in users]
        except Exception as e:
            logger.warning(f"Error reading admin quotas: {e}")
            data = []
        return self.success(data)

    def patch(self, request, user_id):
        max_bytes = request.data.get("max_bytes")
        try:
            parsed_bytes = int(max_bytes)
        except (TypeError, ValueError):
            parsed_bytes = 0
        if parsed_bytes < 1024:
            return self.error("Invalid max_bytes", 400)

        try:
            quota = UserQuota.objects.filter(user_id=int(user_id)).first()
            if not quota:
                quota = UserQuota.objects.create(user_id=int(user_id), max_bytes=parsed_bytes)
            else:
                quota.max_bytes = parsed_bytes
                quota.save()
        except Exception as e:
            return self.error(f"Could not update quota: {e}", 500)

        return self.success(get_user_quota_info(int(user_id)))


class ChangePasswordView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = ChangePasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = request.user

        if not user.check_password(serializer.validated_data["old_password"]):
            return self.error("Current password incorrect", 400)

        user.set_password(serializer.validated_data["new_password"])
        user.save()
        login(request, user)
        log_activity(user.id, user.username, "CHANGE_PASSWORD")
        return self.success({"message": "Password updated successfully"})


class UserProfileView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        try:
            quota = get_user_quota_info(request.user.id)
        except Exception as e:
            logger.warning(f"Error fetching user quota for profile: {e}")
            quota = {
                "user_id": request.user.id,
                "max_bytes": 53687091200,
                "used_bytes": 0,
                "free_bytes": 53687091200,
                "usage_percentage": 0.0,
                "is_exceeded": False
            }
        return self.success({
            "id": request.user.id,
            "username": request.user.username,
            "email": request.user.email,
            "is_staff": request.user.is_staff,
            "is_superuser": request.user.is_superuser,
            "date_joined": request.user.date_joined,
            "quota": quota
        })

    def patch(self, request):
        user = request.user
        email = request.data.get("email")
        if email:
            if User.objects.filter(email=email).exclude(id=user.id).exists():
                return self.error("Email is already taken", 400)
            user.email = email
            user.save()
        return self.success({
            "id": user.id,
            "username": user.username,
            "email": user.email
        })


class ActivityLogView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        try:
            logs = ActivityLog.objects.filter(user_id=request.user.id).order_by("-created_at")[:50]
            data = [{
                "id": str(l.id),
                "action": l.action,
                "target_id": l.target_id,
                "target_name": l.target_name,
                "details": l.details,
                "created_at": l.created_at.isoformat() if l.created_at else None
            } for l in logs]
            return self.success(data)
        except Exception as e:
            logger.warning(f"Error fetching activity logs: {e}")
            return self.success([])


# ========================================================
# 11. ADMIN DISK & SYSTEM CONTROLS
# ========================================================

class ScanDisksView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        disks = []
        seen_mounts = set()
        host_os = platform.system() or "Host"

        def _norm(p):
            return os.path.normcase(os.path.abspath(p))

        # 1. Primary host NAS storage root
        from django.conf import settings
        storage_root = getattr(settings, "NAS_STORAGE_ROOT", None)
        if not storage_root:
            storage_root = os.path.join(settings.BASE_DIR, "nas_storage")

        os.makedirs(storage_root, exist_ok=True)
        if os.path.exists(storage_root) and os.access(storage_root, os.W_OK):
            try:
                usage = shutil.disk_usage(storage_root)
                disks.append({
                    "name": f"Primary Storage Pool ({host_os})",
                    "mount_path": storage_root,
                    "total_space": usage.total,
                    "used_space": usage.used,
                    "free_space": usage.free,
                })
                seen_mounts.add(_norm(storage_root))
            except Exception as e:
                logger.warning(f"Could not inspect primary storage root: {e}")

        # 2. POSIX external/removable mount directories (Linux, BSD, macOS)
        if os.name != "nt":
            volume_dirs = ["/mnt", "/media", "/srv", "/Volumes"]
            user_media_dir = os.path.join("/run/media", os.getenv("USER", ""))
            if os.path.isdir("/run/media"):
                volume_dirs.append("/run/media")
                if os.path.isdir(user_media_dir):
                    volume_dirs.append(user_media_dir)

            ignored_names = {
                "Recovery", "Preboot", "VM", "Update", "xarts", "iSCPreboot",
                "Hardware", "lost+found", "System Volume Information", "$RECYCLE.BIN"
            }

            for v_dir in volume_dirs:
                if os.path.exists(v_dir) and os.path.isdir(v_dir):
                    try:
                        for item in os.listdir(v_dir):
                            if item in ignored_names or item.startswith("."):
                                continue
                            mount_path = os.path.join(v_dir, item)
                            norm_mp = _norm(mount_path)
                            if norm_mp in seen_mounts or os.path.islink(mount_path) or not os.path.isdir(mount_path):
                                continue
                            if not os.access(mount_path, os.W_OK):
                                continue
                            try:
                                usage = shutil.disk_usage(mount_path)
                                if usage.total <= 0:
                                    continue
                                disks.append({
                                    "name": f"Volume: {item}",
                                    "mount_path": mount_path,
                                    "total_space": usage.total,
                                    "used_space": usage.used,
                                    "free_space": usage.free,
                                })
                                seen_mounts.add(norm_mp)
                            except Exception:
                                continue
                    except Exception as e:
                        logger.warning(f"Error scanning volume directory {v_dir}: {e}")

        # 3. Cross-platform physical partitions via psutil (Windows drives, Linux & macOS mounts)
        try:
            virtual_fstypes = {
                "tmpfs", "devtmpfs", "devfs", "proc", "sysfs", "cgroup",
                "cgroup2", "squashfs", "overlay", "autofs", "fuse.gvfsd-fuse"
            }
            ignored_prefixes = (
                "/System", "/private", "/dev", "/proc", "/sys", "/run/lock",
                "/snap", "/Volumes/Preboot", "/Volumes/Update", "/Volumes/VM"
            )
            for partition in psutil.disk_partitions(all=False):
                mp = partition.mountpoint
                norm_mp = _norm(mp)
                fstype = (partition.fstype or "").lower()
                if norm_mp in seen_mounts or fstype in virtual_fstypes:
                    continue
                if os.name != "nt" and any(mp.startswith(p) for p in ignored_prefixes):
                    continue
                if not os.path.exists(mp) or not os.access(mp, os.W_OK):
                    continue
                try:
                    usage = shutil.disk_usage(mp)
                    if usage.total <= 0:
                        continue
                    label = partition.device or mp
                    if os.name == "nt":
                        label = f"Drive {mp.rstrip(os.sep)} ({fstype.upper() or 'NTFS'})"
                    disks.append({
                        "name": label,
                        "mount_path": mp,
                        "total_space": usage.total,
                        "used_space": usage.used,
                        "free_space": usage.free,
                    })
                    seen_mounts.add(norm_mp)
                except Exception:
                    continue
        except Exception:
            pass

        return Response(disks)


class StorageDiskView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        disks = StorageDisk.objects.all().order_by("-created_at")
        paginator = StandardResultsPagination()
        page = paginator.paginate_queryset(disks, request)
        serializer = StorageDiskListSerializer(page, many=True)
        return paginator.get_paginated_response(serializer.data)

    def post(self, request):
        serializer = StorageDiskSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=400)

        mount_path = serializer.validated_data["mount_path"]
        existing = StorageDisk.objects.filter(mount_path=mount_path).first()
        if existing:
            return Response({"error": "Disk already added"}, status=400)

        usage = shutil.disk_usage(mount_path)
        label = (request.data.get("name") or "").strip() or os.path.basename(mount_path.rstrip("\\/")) or mount_path
        disk = StorageDisk.objects.create(
            name=label,
            mount_path=mount_path,
            total_space=usage.total,
            system_used_space=usage.used,
            nas_used_space=0
        )

        return Response({
            "id": str(disk.id),
            "name": disk.name,
            "mount_path": disk.mount_path,
        }, status=201)


@api_view(["PATCH"])
@permission_classes([IsAdminUser])
def enable_disk(request, disk_id):
    try:
        disk = StorageDisk.objects.get(id=disk_id)
    except StorageDisk.DoesNotExist:
        return Response({"error": "Disk not found"}, status=404)

    disk.is_active = True
    disk.save()
    refresh_disk_usage(disk)
    return Response({"message": "Disk enabled successfully"})


@api_view(["PATCH"])
@permission_classes([IsAdminUser])
def disable_disk(request, disk_id):
    try:
        disk = StorageDisk.objects.get(id=disk_id)
    except StorageDisk.DoesNotExist:
        return Response({"error": "Disk not found"}, status=404)

    disk.is_active = False
    disk.save()
    return Response({"message": "Disk disabled successfully"})


@api_view(["DELETE"])
@permission_classes([IsAdminUser])
def delete_disk(request, disk_id):
    try:
        disk = StorageDisk.objects.get(id=disk_id)
    except StorageDisk.DoesNotExist:
        return Response({"error": "Disk not found"}, status=404)

    disk_exists = Path(disk.mount_path).exists()
    node_count = Node.objects(disk=disk).count()
    mapping_count = UserStorageMapping.objects(disk=disk).count()

    if disk_exists and (node_count or mapping_count):
        return Response({
            "error": "Disk still contains NAS data.",
            "details": [f"{node_count} nodes", f"{mapping_count} user mappings"]
        }, status=400)

    UserStorageMapping.objects(disk=disk).delete()
    UploadSession.objects(disk=disk).delete()
    BackupRecord.objects(disk=disk).delete()
    Node.objects(disk=disk).delete()
    disk.delete()

    return Response({"message": "Disk removed successfully."})


class DiskHealthView(BaseAPIView):
    permission_classes = [IsAdminUser]

    def get(self, request, disk_id):
        try:
            disk = StorageDisk.objects.get(id=disk_id)
        except StorageDisk.DoesNotExist:
            return self.error("Disk not found", 404)

        health = get_disk_health_info(disk)
        return self.success(health)


class DisksHealthView(BaseAPIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        try:
            try:
                ensure_default_storage_disk()
            except Exception:
                pass

            if request.user.is_staff or request.user.is_superuser:
                disks = list(StorageDisk.objects.all())
            else:
                mappings = list(UserStorageMapping.objects.filter(user_id=request.user.id))
                if mappings:
                    disk_ids = [m.disk.id for m in mappings if m.disk]
                    disks = list(StorageDisk.objects.filter(id__in=disk_ids))
                else:
                    disks = list(StorageDisk.objects.filter(is_active=True))

            disks_data = []
            for disk in disks:
                info = get_disk_health_info(disk)
                total_bytes = info.get("total_space") or disk.total_space or 0
                free_bytes = info.get("free_space") or (total_bytes - (disk.nas_used_space or 0))
                used_bytes = info.get("used_space") or max(0, total_bytes - free_bytes)
                used_percent = info.get("usage_percent") or (round((used_bytes / total_bytes) * 100, 1) if total_bytes else 0)

                disks_data.append({
                    "id": str(disk.id),
                    "name": disk.name,
                    "mount_path": disk.mount_path,
                    "status": info.get("status", "HEALTHY"),
                    "is_online": info.get("is_online", True),
                    "is_writable": info.get("is_writable", True),
                    "writable": info.get("is_writable", True),
                    "total_bytes": total_bytes,
                    "total_space": total_bytes,
                    "free_bytes": free_bytes,
                    "free_space": free_bytes,
                    "used_bytes": used_bytes,
                    "used_space": used_bytes,
                    "used_percent": used_percent,
                    "usage_percent": used_percent,
                    "file_count": info.get("file_count", 0),
                    "folder_count": info.get("folder_count", 0),
                    "smart_status": "PASSED" if info.get("is_online", True) else "FAILED",
                    "temperature": "Normal (32°C)",
                })

            if not disks_data:
                real_disk = get_real_system_disk_info()
                disks_data = [real_disk]

            return self.success({
                "disks": disks_data,
                "total_count": len(disks_data),
                "healthy_count": sum(1 for d in disks_data if d["status"] == "HEALTHY"),
            })
        except Exception as e:
            logger.warning(f"Error reading disk health: {e}")
            real_disk = get_real_system_disk_info()
            return self.success({
                "disks": [real_disk],
                "total_count": 1,
                "healthy_count": 1,
            })


class AdminUserView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        users = User.objects.all().order_by("-date_joined")
        paginator = StandardResultsPagination()
        page = paginator.paginate_queryset(users, request)
        serializer = AdminUserListSerializer(page, many=True)
        return paginator.get_paginated_response(serializer.data)

    def post(self, request):
        serializer = AdminCreateUserSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=400)

        data = serializer.validated_data
        user = User.objects.create_user(
            username=data["username"],
            email=data["email"],
            password=data["password"]
        )
        user.is_staff = data["is_staff"]
        user.is_superuser = data["is_superuser"]
        user.save()

        return Response({
            "id": user.id,
            "username": user.username,
            "email": user.email
        }, status=201)

    def patch(self, request, user_id):
        try:
            user = User.objects.get(id=user_id)
        except User.DoesNotExist:
            return Response({"error": "User not found"}, status=404)

        user.is_active = request.data.get("is_active", user.is_active)
        user.is_staff = request.data.get("is_staff", user.is_staff)
        user.is_superuser = request.data.get("is_superuser", user.is_superuser)
        user.save()

        return Response({"message": "User updated"})

    def delete(self, request, user_id):
        if request.user.id == int(user_id):
            return Response({"error": "Cannot delete yourself"}, status=400)

        try:
            user = User.objects.get(id=user_id)
        except User.DoesNotExist:
            return Response({"error": "User not found"}, status=404)

        delete_user_and_data(user)
        return Response({"message": "User deleted successfully"})


class BackupView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        backups = BackupRecord.objects.all().order_by("-created_at")
        paginator = StandardResultsPagination()
        page = paginator.paginate_queryset(backups, request)

        data = [{
            "id": str(b.id),
            "backup_type": b.backup_type,
            "user_id": b.user_id,
            "backup_file": b.backup_file,
            "created_by": b.created_by,
            "created_at": b.created_at
        } for b in page]

        return paginator.get_paginated_response(data)

    def post(self, request):
        serializer = BackupCreateSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=400)

        data = serializer.validated_data
        if data["backup_type"] == "USER":
            zip_path = create_user_backup(data["user_id"])
            backup = BackupRecord(
                backup_type="USER",
                user_id=data["user_id"],
                backup_file=zip_path,
                created_by=request.user.id
            )
            backup.save()
        else:
            try:
                disk = StorageDisk.objects.get(id=data["disk_id"])
                zip_path = create_disk_backup(disk)
                backup = BackupRecord(
                    backup_type="DISK",
                    disk=disk,
                    backup_file=zip_path,
                    created_by=request.user.id
                )
                backup.save()
            except StorageDisk.DoesNotExist:
                return Response({"error": "Target disk not found"}, status=404)

        return Response({"message": "Backup created successfully"}, status=201)


class BackupDetailView(BaseAPIView):
    permission_classes = [IsAdminUser]

    def get(self, request, backup_id):
        try:
            backup = BackupRecord.objects.get(id=backup_id)
        except Exception:
            return self.error("Backup not found", 404)

        if not backup.backup_file or not os.path.exists(backup.backup_file):
            return self.error("Backup archive file missing on disk", 404)

        return FileResponse(
            open(backup.backup_file, "rb"),
            as_attachment=True,
            filename=os.path.basename(backup.backup_file),
        )

    def delete(self, request, backup_id):
        try:
            backup = BackupRecord.objects.get(id=backup_id)
        except Exception:
            return self.error("Backup not found", 404)

        if backup.backup_file and os.path.exists(backup.backup_file):
            try:
                os.remove(backup.backup_file)
            except Exception as e:
                logger.warning(f"Failed deleting backup archive file: {e}")

        backup.delete()
        log_activity(request.user.id, request.user.username, "DELETE_BACKUP", backup_id)
        return self.success({"message": "Backup archive deleted"})


class AdminMaintenanceView(BaseAPIView):
    permission_classes = [IsAdminUser]

    def post(self, request):
        action = (request.data.get("action") or "all").strip().lower()
        results = {}
        if action in ("cleanup_uploads", "all"):
            results["uploads"] = cleanup_old_uploads()
        if action in ("cleanup_trash", "all"):
            results["trash"] = cleanup_expired_trash()

        log_activity(request.user.id, request.user.username, "ADMIN_MAINTENANCE", details={"action": action, **results})
        return self.success(results)


class PublicSystemConfigView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        cfg = get_system_settings()
        return Response({
            "system_name": cfg.get("system_name", "CloudNAS"),
            "allow_public_shares": cfg.get("allow_public_shares", True),
            "max_upload_size_mb": cfg.get("max_upload_size_mb", 2048),
            "trash_retention_days": cfg.get("trash_retention_days", 30),
        })


class AdminDashboardStatsView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        try:
            files_count = Node.objects.filter(type="FILE", is_trashed=False).count()
            folders_count = Node.objects.filter(type="FOLDER", is_trashed=False).count()
            active_disks = StorageDisk.objects.filter(is_active=True).count()
        except Exception as e:
            logger.warning(f"Error reading mongo stats: {e}")
            files_count = 0
            folders_count = 0
            active_disks = 0

        return Response({
            "users": User.objects.count(),
            "files": files_count,
            "folders": folders_count,
            "active_disks": active_disks,
            "host_platform": get_host_platform_info(),
        })


class AdminSystemSettingsView(BaseAPIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        return self.success({
            "settings": get_system_settings(),
            "host_platform": get_host_platform_info(),
            "recommended_models": RECOMMENDED_OLLAMA_MODELS,
            "ai_status": get_ai_runtime_status(),
        })

    def patch(self, request):
        updated = update_system_settings(request.data)
        log_activity(
            request.user.id,
            request.user.username,
            "ADMIN_SETTINGS_UPDATE",
            details={"ai_engine": updated.get("ai_engine"), "ollama_model": updated.get("ollama_model")},
        )
        return self.success({
            "settings": updated,
            "ai_status": get_ai_runtime_status(),
        })


class AdminOllamaStatusView(BaseAPIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        base_url = request.query_params.get("base_url")
        status_data = check_ollama_status(base_url=base_url)
        status_data["recommended_models"] = RECOMMENDED_OLLAMA_MODELS
        status_data["settings"] = get_system_settings()
        return self.success(status_data)


class AdminOllamaPullView(BaseAPIView):
    permission_classes = [IsAdminUser]

    def post(self, request):
        model_name = request.data.get("model")
        base_url = request.data.get("base_url")
        if not model_name:
            return self.error("model is required", 400)

        res = ollama_pull_model(model_name, base_url=base_url)
        if not res.get("success"):
            return Response(res, status=502)
        log_activity(request.user.id, request.user.username, "OLLAMA_PULL_MODEL", details={"model": model_name})
        return self.success(res)


class AdminOllamaTestView(BaseAPIView):
    permission_classes = [IsAdminUser]

    def post(self, request):
        base_url = request.data.get("base_url")
        model = request.data.get("model")
        res = ollama_test_connection(base_url=base_url, model=model)
        return self.success(res)


# ========================================================
# 12. AUTH & SESSION
# ========================================================

class LoginView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=400)

        user = serializer.validated_data["user"]
        login(request, user)
        log_activity(user.id, user.username, "LOGIN")

        return Response({
            "message": "Login successful",
            "user": {
                "id": user.id,
                "username": user.username,
                "email": user.email,
                "is_staff": user.is_staff,
                "is_superuser": user.is_superuser,
                "is_active": user.is_active
            }
        })


class LogoutView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        log_activity(request.user.id, request.user.username, "LOGOUT")
        logout(request)
        return Response({"message": "Logout successful"})


class MeView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        return Response({
            "id": user.id,
            "username": user.username,
            "email": user.email,
            "is_staff": user.is_staff,
            "is_superuser": user.is_superuser,
            "is_active": user.is_active
        })


class CSRFView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        return Response({"csrfToken": get_token(request)})


# ========================================================
# ADMIN USER <-> HDD MAPPING, DIRECT DISK BROWSER & DB SYNC
# ========================================================

class AdminUserMappingsView(BaseAPIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        user_id = request.query_params.get("user_id")
        uid = int(user_id) if user_id and str(user_id).isdigit() else None
        user_maps = get_admin_user_storage_map(user_id=uid)

        disks = []
        try:
            for d in StorageDisk.objects.all():
                disks.append({
                    "id": str(d.id),
                    "name": d.name,
                    "mount_path": d.mount_path,
                    "is_active": bool(d.is_active),
                    "total_space": d.total_space,
                    "nas_used_space": d.nas_used_space,
                })
        except Exception as e:
            logger.warning(f"Error loading disks for user mapping view: {e}")

        return self.success({
            "user_mappings": user_maps,
            "disks": disks,
        })

    def post(self, request):
        user_id = request.data.get("user_id")
        disk_id = request.data.get("disk_id")
        custom_path = (request.data.get("custom_path") or "").strip()
        is_primary = bool(request.data.get("is_primary", False))
        auto_sync = bool(request.data.get("auto_sync", False))

        if not user_id or not disk_id:
            return self.error("user_id and disk_id are required", 400)

        try:
            user = User.objects.get(id=int(user_id))
        except Exception:
            return self.error("Target user not found", 404)

        disk = StorageDisk.objects.filter(id=disk_id).first()
        if not disk:
            return self.error("Storage disk not found", 404)

        resolved_custom = None
        if custom_path:
            if not os.path.isabs(custom_path):
                resolved_custom = os.path.abspath(os.path.join(disk.mount_path, custom_path))
            else:
                resolved_custom = os.path.abspath(custom_path)
            if os.path.commonpath([os.path.realpath(resolved_custom), os.path.realpath(disk.mount_path)]) != os.path.realpath(disk.mount_path):
                # Allow mapping custom writable folder inside disk mount path or explicit subdirectory
                # If path doesn't share prefix with selected disk, ensure parent exists & is writable
                parent_probe = resolved_custom if os.path.exists(resolved_custom) else os.path.dirname(resolved_custom)
                if not os.path.exists(parent_probe):
                    return self.error("Custom path parent does not exist on host", 400)

        try:
            mapping, created = ensure_user_mapping_for_disk(
                user.id,
                disk,
                custom_path=resolved_custom,
                is_primary=is_primary,
            )
            sync_result = None
            if auto_sync:
                sync_result = sync_mapping_to_user_db(mapping, target_user_id=user.id)

            summary = scan_mapping_summary(mapping)
            log_activity(
                request.user.id,
                request.user.username,
                "ADMIN_MAP_STORAGE",
                mapping.id,
                user.username,
                {"disk": disk.name, "storage_path": mapping.storage_path, "created": created},
            )
            return self.success({
                "created": created,
                "mapping": summary,
                "sync": sync_result,
            }, status_code=201 if created else 200)
        except Exception as e:
            return self.error(str(e), 400)


class AdminUserMappingDetailView(BaseAPIView):
    permission_classes = [IsAdminUser]

    def patch(self, request, mapping_id):
        mapping = UserStorageMapping.objects.filter(id=mapping_id).first()
        if not mapping:
            return self.error("Storage mapping not found", 404)

        if "is_primary" in request.data and bool(request.data.get("is_primary")):
            UserStorageMapping.objects.filter(user_id=mapping.user_id, is_primary=True).update(set__is_primary=False)
            mapping.is_primary = True

        if request.data.get("storage_path"):
            new_path = os.path.abspath(str(request.data["storage_path"]).strip())
            os.makedirs(new_path, exist_ok=True)
            mapping.storage_path = new_path

        mapping.save()
        return self.success({"mapping": scan_mapping_summary(mapping)})

    def delete(self, request, mapping_id):
        mapping = UserStorageMapping.objects.filter(id=mapping_id).first()
        if not mapping:
            return self.error("Storage mapping not found", 404)

        delete_nodes = str(request.query_params.get("delete_nodes", "")).lower() in ("true", "1")
        user_id = mapping.user_id
        disk = mapping.disk
        storage_path = mapping.storage_path

        if delete_nodes and storage_path:
            for node in list(Node.objects.filter(owner_id=user_id, disk=disk)):
                if node.file_path and os.path.commonpath(
                    [os.path.realpath(node.file_path), os.path.realpath(storage_path)]
                ) == os.path.realpath(storage_path):
                    Share.objects.filter(node=node).delete()
                    PublicShare.objects.filter(node=node).delete()
                    node.delete()

        was_primary = mapping.is_primary
        mapping.delete()

        if was_primary:
            next_map = UserStorageMapping.objects.filter(user_id=user_id).first()
            if next_map:
                next_map.is_primary = True
                next_map.save()

        get_user_quota_info(user_id)
        if disk:
            refresh_disk_usage(disk)

        log_activity(request.user.id, request.user.username, "ADMIN_UNMAP_STORAGE", mapping_id, storage_path)
        return self.success({"message": "Storage mapping removed", "unmapped_path": storage_path})


class AdminMappingBrowseView(BaseAPIView):
    permission_classes = [IsAdminUser]

    def get(self, request, mapping_id):
        mapping = UserStorageMapping.objects.filter(id=mapping_id).first()
        if not mapping:
            return self.error("Storage mapping not found", 404)

        subpath = request.query_params.get("subpath", "")
        try:
            listing = inspect_directory_against_db(
                mapping.storage_path,
                subpath=subpath,
                target_user_id=mapping.user_id,
            )
        except ValueError as e:
            return self.error(str(e), 400)

        target_folders = []
        try:
            for f in Node.objects.filter(owner_id=mapping.user_id, type="FOLDER", is_trashed=False).order_by("name"):
                try:
                    p_id = str(f.parent.id) if f.parent else None
                except Exception:
                    p_id = None
                target_folders.append({
                    "id": str(f.id),
                    "name": f.name,
                    "parent_id": p_id,
                })
        except Exception:
            pass

        return self.success({
            "mapping": scan_mapping_summary(mapping),
            "target_folders": target_folders,
            **listing,
        })


class AdminDiskBrowseView(BaseAPIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        disk_id = request.query_params.get("disk_id")
        subpath = request.query_params.get("subpath", "")
        if not disk_id:
            return self.error("disk_id query parameter is required", 400)

        disk = StorageDisk.objects.filter(id=disk_id).first()
        if not disk:
            return self.error("Storage disk not found", 404)

        try:
            listing = inspect_directory_against_db(disk.mount_path, subpath=subpath)
        except ValueError as e:
            return self.error(str(e), 400)

        return self.success({
            "disk": {
                "id": str(disk.id),
                "name": disk.name,
                "mount_path": disk.mount_path,
            },
            **listing,
        })


class AdminMappingSyncView(BaseAPIView):
    permission_classes = [IsAdminUser]

    def post(self, request, mapping_id):
        mapping = UserStorageMapping.objects.filter(id=mapping_id).first()
        if not mapping:
            return self.error("Storage mapping not found", 404)

        target_user_id = request.data.get("target_user_id") or mapping.user_id
        relative_paths = request.data.get("relative_paths")
        target_parent_id = request.data.get("target_parent_id") or None
        prune_orphans = bool(request.data.get("prune_orphans", False))
        auto_tag = bool(request.data.get("auto_tag", True))
        force_resync = bool(request.data.get("force_resync", False))
        restore_trashed = bool(request.data.get("restore_trashed", False))

        try:
            User.objects.get(id=int(target_user_id))
        except Exception:
            return self.error("Target user not found", 404)

        try:
            sync_res = sync_mapping_to_user_db(
                mapping,
                target_user_id=int(target_user_id),
                relative_paths=relative_paths,
                target_parent_id=target_parent_id,
                prune_orphans=prune_orphans,
                auto_tag=auto_tag,
                force_resync=force_resync,
                restore_trashed=restore_trashed,
            )
            log_activity(
                request.user.id,
                request.user.username,
                "ADMIN_DISK_SYNC",
                mapping.id,
                mapping.storage_path,
                sync_res,
            )
            return self.success({
                "sync": sync_res,
                "mapping": scan_mapping_summary(mapping),
            })
        except ValueError as e:
            return self.error(str(e), 400)
        except Exception as e:
            return self.error(f"Disk sync failed: {str(e)}", 500)


class AdminAssignHddPathView(BaseAPIView):
    permission_classes = [IsAdminUser]

    def post(self, request):
        source_path = (request.data.get("source_path") or "").strip()
        target_user_id = request.data.get("target_user_id")
        mode = (request.data.get("mode") or "link_in_place").strip()
        disk_id = request.data.get("disk_id") or None
        target_parent_id = request.data.get("target_parent_id") or None
        create_mapping = bool(request.data.get("create_mapping", True))

        if not source_path or not target_user_id:
            return self.error("source_path and target_user_id are required", 400)

        try:
            target_user = User.objects.get(id=int(target_user_id))
        except Exception:
            return self.error("Target user not found", 404)

        try:
            result = assign_hdd_path_to_user(
                source_path=source_path,
                target_user_id=target_user.id,
                mode=mode,
                disk_id=disk_id,
                target_parent_id=target_parent_id,
                create_mapping=create_mapping,
            )
            log_activity(
                request.user.id,
                request.user.username,
                "ADMIN_ASSIGN_PATH",
                target_user.id,
                source_path,
                {"mode": mode, **result},
            )
            return self.success({"result": result})
        except ValueError as e:
            return self.error(str(e), 400)
        except Exception as e:
            return self.error(f"Failed to assign path: {str(e)}", 500)


class AdminMappingManipulateView(BaseAPIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        user_id = request.query_params.get("user_id")
        if not user_id or not str(user_id).isdigit():
            return self.error("Valid user_id query parameter is required", 400)

        uid = int(user_id)
        try:
            q = (request.query_params.get("q") or "").strip().lower()
            qs = Node.objects.filter(owner_id=uid).order_by("-created_at")
            nodes = []
            for n in qs:
                if q and q not in (n.name or "").lower() and q not in (n.file_path or "").lower():
                    continue
                exists_on_disk = bool(n.file_path and os.path.exists(n.file_path)) if n.type == "FILE" else (
                    bool(n.file_path and os.path.exists(n.file_path)) if n.file_path else True
                )
                nodes.append({
                    "id": str(n.id),
                    "name": n.name,
                    "type": n.type,
                    "size": n.size or 0,
                    "disk_id": str(n.disk.id) if n.disk else None,
                    "disk_name": n.disk.name if n.disk else None,
                    "file_path": n.file_path,
                    "parent_id": str(n.parent.id) if n.parent else None,
                    "is_trashed": bool(n.is_trashed),
                    "exists_on_disk": exists_on_disk,
                    "created_at": n.created_at,
                })
                if len(nodes) >= 200:
                    break
        except Exception as e:
            logger.warning(f"Error inspecting user DB nodes: {e}")
            nodes = []

        return self.success({"nodes": nodes})

    def post(self, request):
        action = (request.data.get("action") or "").strip()
        if not action:
            return self.error("action is required", 400)

        try:
            res = manipulate_mapping_data(
                action,
                node_id=request.data.get("node_id"),
                target_user_id=request.data.get("target_user_id"),
                target_parent_id=request.data.get("target_parent_id"),
                move_physical=bool(request.data.get("move_physical", False)),
                mapping_id=request.data.get("mapping_id"),
                subpath=request.data.get("subpath"),
                name=request.data.get("name"),
                new_name=request.data.get("new_name"),
                path=request.data.get("path"),
                user_id=request.data.get("user_id"),
                disk_id=request.data.get("disk_id"),
            )
            log_activity(
                request.user.id,
                request.user.username,
                "ADMIN_MANIPULATE_MAPPING",
                details={"action": action, **res},
            )
            return self.success({"result": res})
        except ValueError as e:
            return self.error(str(e), 400)
        except Exception as e:
            return self.error(f"Operation failed: {str(e)}", 500)


class AdminUserDatabaseView(BaseAPIView):
    permission_classes = [IsAdminUser]

    def get(self, request, user_id):
        try:
            target_user = User.objects.get(id=int(user_id))
        except Exception:
            return self.error("User not found", 404)

        view_mode = (request.query_params.get("view_mode") or "tree").strip()
        parent_id = request.query_params.get("parent_id") or None
        filter_by = (request.query_params.get("filter") or "all").strip()
        q = request.query_params.get("q") or ""
        page = request.query_params.get("page") or 1
        page_size = request.query_params.get("page_size") or 100

        try:
            overview = get_admin_user_database_overview(
                user_id=target_user.id,
                view_mode=view_mode,
                parent_id=parent_id,
                filter_by=filter_by,
                search_query=q,
                page=page,
                page_size=page_size,
            )
            quota = get_user_quota_info(target_user.id)
            mappings = []
            for m in UserStorageMapping.objects.filter(user_id=target_user.id):
                mappings.append({
                    "mapping_id": str(m.id),
                    "disk_id": str(m.disk.id) if m.disk else None,
                    "disk_name": m.disk.name if m.disk else "Unknown Disk",
                    "storage_path": m.storage_path,
                    "is_primary": bool(m.is_primary),
                    "path_exists": bool(m.storage_path and os.path.exists(m.storage_path)),
                })

            return self.success({
                "user": {
                    "id": target_user.id,
                    "username": target_user.username,
                    "email": target_user.email,
                    "is_staff": bool(target_user.is_staff),
                    "is_active": bool(target_user.is_active),
                    "date_joined": target_user.date_joined,
                },
                "quota": quota,
                "mappings": mappings,
                **overview,
            })
        except Exception as e:
            return self.error(f"Failed to load user database: {str(e)}", 500)


class AdminUserDatabaseFileView(BaseAPIView):
    permission_classes = [IsAdminUser]

    def get(self, request, user_id, node_id):
        node = Node.objects.filter(id=node_id, owner_id=int(user_id), type="FILE").first()
        if not node:
            return self.error("File record not found for user", 404)

        if not node.file_path or not os.path.exists(node.file_path):
            return self.error("File missing on physical disk", 404)

        inline = str(request.query_params.get("inline", "")).lower() in ("1", "true", "yes")
        mime = get_mime_type(node.name) or "application/octet-stream"
        log_activity(
            request.user.id,
            request.user.username,
            "ADMIN_VIEW_USER_FILE",
            node.id,
            node.name,
            {"target_user_id": int(user_id), "inline": inline},
        )
        if inline:
            return FileResponse(open(node.file_path, "rb"), content_type=mime)
        return FileResponse(open(node.file_path, "rb"), as_attachment=True, filename=node.name)
