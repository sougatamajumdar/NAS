from django.urls import path
from .views import (
    ActivityLogView,
    AdminDashboardStatsView,
    AdminDiskBrowseView,
    AdminMaintenanceView,
    AdminMappingBrowseView,
    AdminMappingManipulateView,
    AdminMappingSyncView,
    AdminAssignHddPathView,
    AdminOllamaPullView,
    AdminOllamaStatusView,
    AdminOllamaTestView,
    AdminQuotaView,
    AdminSystemSettingsView,
    AdminUserDatabaseFileView,
    AdminUserDatabaseView,
    AdminUserMappingDetailView,
    AdminUserMappingsView,
    AdminUserView,
    AIAutoTagView,
    AIChatStreamView,
    AIChatView,
    AIDocumentSummaryView,
    AIDuplicateScanView,
    AIOcrView,
    AISemanticSearchView,
    AIStatusView,
    AISummarizeStreamView,
    BackupDetailView,
    BackupView,
    BatchDeleteView,
    BatchDownloadView,
    BatchMoveView,
    CSRFView,
    CancelUploadView,
    ChangePasswordView,
    CheckUserDiskView,
    CompleteUploadView,
    DeleteNodeView,
    DiskHealthView,
    DisksHealthView,
    FileDownloadView,
    FilePreviewView,
    FileThumbnailView,
    FileUploadView,
    FolderDownloadView,
    InitiateUploadView,
    LoginView,
    LogoutView,
    MeView,
    MoveNodeView,
    MySharedFilesView,
    NodeTagsView,
    NodeView,
    PublicShareAccessView,
    PublicShareDownloadView,
    PublicShareManageView,
    PublicSharePreviewView,
    PublicShareRevokeView,
    PublicSystemConfigView,
    RenameNodeView,
    ScanDisksView,
    SearchNodeView,
    SearchUsersView,
    ShareNodeView,
    SharedWithMeView,
    StarredNodesView,
    StorageDiskView,
    StorageStatsView,
    ToggleStarView,
    TrashDeleteView,
    TrashRestoreView,
    TrashView,
    UnshareNodeView,
    UploadChunkView,
    UploadStatusView,
    UserProfileView,
    UserQuotaView,
    UserTagsView,
    VideoStreamView,
    delete_disk,
    disable_disk,
    enable_disk,
)

urlpatterns = [
    # ----------------------------------------------------
    # FILES & FOLDERS
    # ----------------------------------------------------
    path("nodes/", NodeView.as_view(), name="node-list"),
    path("upload/", FileUploadView.as_view(), name="file-upload"),
    path("download/folder/<str:folder_id>/", FolderDownloadView.as_view(), name="folder-download"),
    path("download/<str:file_id>/", FileDownloadView.as_view(), name="file-download"),
    path("preview/<str:file_id>/", FilePreviewView.as_view(), name="file-preview"),
    path("thumbnail/<str:file_id>/", FileThumbnailView.as_view(), name="file-thumbnail"),
    path("stream/<str:file_id>/", VideoStreamView.as_view(), name="video-stream-slash"),
    path("stream/<str:file_id>", VideoStreamView.as_view(), name="video-stream"),

    path("delete/<str:node_id>/", DeleteNodeView.as_view(), name="delete-node"),
    path("rename/<str:node_id>/", RenameNodeView.as_view(), name="rename-node"),
    path("move/<str:node_id>/", MoveNodeView.as_view(), name="move-node"),

    # ----------------------------------------------------
    # RECYCLE BIN (TRASH)
    # ----------------------------------------------------
    path("trash/", TrashView.as_view(), name="trash-list-empty"),
    path("trash/<str:node_id>/restore/", TrashRestoreView.as_view(), name="trash-restore"),
    path("trash/<str:node_id>/delete/", TrashDeleteView.as_view(), name="trash-delete-permanent-alias"),
    path("trash/<str:node_id>/", TrashDeleteView.as_view(), name="trash-delete-permanent"),

    # ----------------------------------------------------
    # STARRED, TAGS & BATCH OPERATIONS
    # ----------------------------------------------------
    path("nodes/starred/", StarredNodesView.as_view(), name="nodes-starred"),
    path("nodes/tags/", UserTagsView.as_view(), name="nodes-tags"),
    path("nodes/<str:node_id>/star/", ToggleStarView.as_view(), name="toggle-star"),
    path("nodes/<str:node_id>/tags/", NodeTagsView.as_view(), name="node-tags"),
    path("tags/", UserTagsView.as_view(), name="user-tags"),

    path("nodes/batch-delete/", BatchDeleteView.as_view(), name="batch-delete"),
    path("nodes/batch-move/", BatchMoveView.as_view(), name="batch-move"),
    path("nodes/batch-download/", BatchDownloadView.as_view(), name="batch-download"),

    # ----------------------------------------------------
    # SHARING (INTERNAL & PUBLIC LINKS)
    # ----------------------------------------------------
    path("share/", ShareNodeView.as_view(), name="share-node"),
    path("shared/", SharedWithMeView.as_view(), name="shared-with-me"),
    path("share/my/", MySharedFilesView.as_view(), name="my-shared-files"),
    path("share/<str:share_id>/", UnshareNodeView.as_view(), name="unshare-node"),

    path("shares/public/", PublicShareManageView.as_view(), name="public-shares-manage"),
    path("shares/public/<str:share_id>/", PublicShareRevokeView.as_view(), name="public-share-revoke"),
    path("public/shares/", PublicShareManageView.as_view(), name="public-shares-manage-alias"),
    path("public/shares/<str:share_id>/revoke/", PublicShareRevokeView.as_view(), name="public-share-revoke-alias"),
    path("public/s/<str:token>/", PublicShareAccessView.as_view(), name="public-share-access"),
    path("public/s/<str:token>/preview/", PublicSharePreviewView.as_view(), name="public-share-preview"),
    path("public/s/<str:token>/download/", PublicShareDownloadView.as_view(), name="public-share-download"),
    path("public/share/<str:token>/access/", PublicShareAccessView.as_view(), name="public-share-access-alias"),
    path("public/share/<str:token>/preview/", PublicSharePreviewView.as_view(), name="public-share-preview-alias"),
    path("public/share/<str:token>/download/", PublicShareDownloadView.as_view(), name="public-share-download-alias"),

    # ----------------------------------------------------
    # SEARCH
    # ----------------------------------------------------
    path("search/", SearchNodeView.as_view(), name="search-nodes"),
    path("users/search/", SearchUsersView.as_view(), name="search-users"),

    # ----------------------------------------------------
    # STORAGE & QUOTA
    # ----------------------------------------------------
    path("storage/stats/", StorageStatsView.as_view(), name="storage-stats"),
    path("disk/status/", CheckUserDiskView, name="check-disk-status"),
    path("disks/health/", DisksHealthView.as_view(), name="disks-health"),
    path("user/quota/", UserQuotaView.as_view(), name="user-quota"),

    # ----------------------------------------------------
    # CHUNKED UPLOAD
    # ----------------------------------------------------
    path("upload/initiate/", InitiateUploadView.as_view(), name="upload-initiate"),
    path("upload/chunk/", UploadChunkView.as_view(), name="upload-chunk"),
    path("upload/complete/", CompleteUploadView.as_view(), name="upload-complete"),
    path("upload/status/<str:upload_id>/", UploadStatusView.as_view(), name="upload-status"),
    path("upload/cancel/<str:upload_id>/", CancelUploadView.as_view(), name="upload-cancel"),

    # ----------------------------------------------------
    # AI CAPABILITIES (SMART NAS)
    # ----------------------------------------------------
    path("ai/semantic-search/", AISemanticSearchView.as_view(), name="ai-semantic-search"),
    path("ai/search/", AISemanticSearchView.as_view(), name="ai-search"),

    path("ai/status/", AIStatusView.as_view(), name="ai-status"),

    path("ai/summarize/stream/", AISummarizeStreamView.as_view(), name="ai-summarize-stream"),
    path("ai/summarize/<str:file_id>/stream/", AISummarizeStreamView.as_view(), name="ai-summarize-param-stream"),
    path("ai/summarize/<str:file_id>/", AIDocumentSummaryView.as_view(), name="ai-summarize-param"),
    path("ai/summarize/", AIDocumentSummaryView.as_view(), name="ai-summarize"),

    path("ai/chat/stream/", AIChatStreamView.as_view(), name="ai-chat-stream"),
    path("ai/chat/", AIChatView.as_view(), name="ai-chat"),
    path("ai/duplicates/", AIDuplicateScanView.as_view(), name="ai-duplicates"),

    path("ai/ocr/<str:file_id>/", AIOcrView.as_view(), name="ai-ocr-param"),
    path("ai/ocr/", AIOcrView.as_view(), name="ai-ocr"),

    path("ai/auto-tag/<str:file_id>/", AIAutoTagView.as_view(), name="ai-auto-tag-param"),
    path("ai/auto-tag/", AIAutoTagView.as_view(), name="ai-auto-tag"),
    path("ai/autotag/", AIAutoTagView.as_view(), name="ai-autotag"),

    # ----------------------------------------------------
    # ADMIN CONTROLS
    # ----------------------------------------------------
    path("admin/disks/scan/", ScanDisksView.as_view(), name="admin-disks-scan"),
    path("admin/disks/browse/", AdminDiskBrowseView.as_view(), name="admin-disks-browse"),
    path("admin/disks/", StorageDiskView.as_view(), name="admin-disks"),
    path("admin/disks/<str:disk_id>/enable/", enable_disk, name="admin-disk-enable"),
    path("admin/disks/<str:disk_id>/disable/", disable_disk, name="admin-disk-disable"),
    path("admin/disks/<str:disk_id>/health/", DiskHealthView.as_view(), name="admin-disk-health"),
    path("admin/disks/<str:disk_id>/", delete_disk, name="admin-disk-delete"),

    path("admin/storage-mappings/", AdminUserMappingsView.as_view(), name="admin-storage-mappings"),
    path("admin/storage-mappings/assign-path/", AdminAssignHddPathView.as_view(), name="admin-storage-assign-path"),
    path("admin/storage-mappings/manipulate/", AdminMappingManipulateView.as_view(), name="admin-storage-manipulate"),
    path("admin/storage-mappings/<str:mapping_id>/", AdminUserMappingDetailView.as_view(), name="admin-storage-mapping-detail"),
    path("admin/storage-mappings/<str:mapping_id>/browse/", AdminMappingBrowseView.as_view(), name="admin-storage-mapping-browse"),
    path("admin/storage-mappings/<str:mapping_id>/sync/", AdminMappingSyncView.as_view(), name="admin-storage-mapping-sync"),

    path("admin/users/", AdminUserView.as_view(), name="admin-users"),
    path("admin/users/<int:user_id>/", AdminUserView.as_view(), name="admin-user-detail"),
    path("admin/user-database/<int:user_id>/download/<str:node_id>/", AdminUserDatabaseFileView.as_view(), name="admin-user-database-download"),
    path("admin/user-database/<int:user_id>/", AdminUserDatabaseView.as_view(), name="admin-user-database"),
    path("admin/quotas/", AdminQuotaView.as_view(), name="admin-quotas"),
    path("admin/quotas/<int:user_id>/", AdminQuotaView.as_view(), name="admin-quota-detail"),
    path("admin/dashboard/stats/", AdminDashboardStatsView.as_view(), name="admin-dashboard-stats"),
    path("admin/backups/", BackupView.as_view(), name="admin-backups"),
    path("admin/backups/<str:backup_id>/download/", BackupDetailView.as_view(), name="admin-backup-download"),
    path("admin/backups/<str:backup_id>/", BackupDetailView.as_view(), name="admin-backup-detail"),
    path("admin/maintenance/", AdminMaintenanceView.as_view(), name="admin-maintenance"),
    path("system/public-config/", PublicSystemConfigView.as_view(), name="system-public-config"),
    path("admin/settings/", AdminSystemSettingsView.as_view(), name="admin-settings"),
    path("admin/ai/ollama/status/", AdminOllamaStatusView.as_view(), name="admin-ollama-status"),
    path("admin/ai/ollama/pull/", AdminOllamaPullView.as_view(), name="admin-ollama-pull"),
    path("admin/ai/ollama/test/", AdminOllamaTestView.as_view(), name="admin-ollama-test"),

    # ----------------------------------------------------
    # AUTH, PROFILE & ACTIVITY
    # ----------------------------------------------------
    path("auth/login/", LoginView.as_view(), name="auth-login"),
    path("auth/logout/", LogoutView.as_view(), name="auth-logout"),
    path("auth/me/", MeView.as_view(), name="auth-me"),
    path("auth/csrf/", CSRFView.as_view(), name="auth-csrf"),
    path("auth/change-password/", ChangePasswordView.as_view(), name="auth-change-password"),
    path("auth/profile/", UserProfileView.as_view(), name="auth-profile"),
    path("activity/", ActivityLogView.as_view(), name="activity-log"),
]
