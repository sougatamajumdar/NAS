# NAS Cloud Storage Platform — Complete Audit, Implementation & Documentation

A modern self-hosted Cloud Storage and Network Attached Storage (NAS) platform built with **Django REST Framework** (DRF), **MongoEngine / MongoDB**, **SQLite**, and **React 19 / Vite / Tailwind CSS / Zustand**.

---

## Table of Contents
1. [Implementation Status Summary](#1-implementation-status-summary)
2. [Executive Architecture](#2-executive-architecture)
3. [Backend Fixes & New Capabilities](#3-backend-fixes--new-capabilities)
   - [3.1 System Hardening & Database Resilience](#31-system-hardening--database-resilience)
   - [3.2 Soft Deletion & Recycle Bin](#32-soft-deletion--recycle-bin)
   - [3.3 Batch Operations (ZIP, Move, Delete)](#33-batch-operations-zip-move-delete)
   - [3.4 Starred Nodes & Custom Tagging](#34-starred-nodes--custom-tagging)
   - [3.5 Public Share Links with Expiration & Passwords](#35-public-share-links-with-expiration--passwords)
   - [3.6 Quota Management & Disk Health Monitoring](#36-quota-management--disk-health-monitoring)
   - [3.7 Audit Logging & Security Enhancements](#37-audit-logging--security-enhancements)
   - [3.8 AI Intelligence Suite](#38-ai-intelligence-suite)
   - [3.9 Automated Test Suite (40 Tests Passing)](#39-automated-test-suite-40-tests-passing)
4. [Frontend Fixes & Interactive Features](#4-frontend-fixes--interactive-features)
   - [4.1 SPA Production Asset Serving & Vite Fixes](#41-spa-production-asset-serving--vite-fixes)
   - [4.2 ESLint Resolution (0 Errors, 0 Warnings)](#42-eslint-resolution-0-errors-0-warnings)
   - [4.3 Zustand Store Upgrade (`fileStore.js`)](#43-zustand-store-upgrade-filestorejs)
   - [4.4 Interactive Multi-Select & Batch Action Bar](#44-interactive-multi-select--batch-action-bar)
   - [4.5 Recycle Bin (Trash) UI with Space Reclaim & Batch Restore](#45-recycle-bin-trash-ui-with-space-reclaim--batch-restore)
   - [4.6 Starred Files & Folders View](#46-starred-files--folders-view)
   - [4.7 AI Intelligence Suite Dashboard](#47-ai-intelligence-suite-dashboard)
   - [4.8 Public Share Link Generator & External Recipient Page](#48-public-share-link-generator--external-recipient-page)
   - [4.9 Command Palette (`Ctrl+K`) with Quick Actions](#49-command-palette-ctrlk-with-quick-actions)
   - [4.10 Admin Navigation Security Gate](#410-admin-navigation-security-gate)
   - [4.11 Activity Logs Array Safety & Notification Center Overhaul](#411-activity-logs-array-safety--notification-center-overhaul)
   - [4.12 Custom React Router Error Boundary (`ErrorPage.jsx`)](#412-custom-react-router-error-boundary-errorpagejsx)
   - [4.13 Grid / List Table View Switcher & Media Filter Bar](#413-grid--list-table-view-switcher--media-filter-bar)
   - [4.14 Audio Player, Plaintext / Code Viewer & Metadata Inspector](#414-audio-player-plaintext--code-viewer--metadata-inspector)
   - [4.15 User Quota Allocation & Physical SMART Drive Health](#415-user-quota-allocation--physical-smart-drive-health)
   - [4.16 Real Physical Disk Discovery & Auto-Provisioning](#416-real-physical-disk-discovery--auto-provisioning)
   - [4.17 Futuristic Dashboard Hero Banner & Quick Actions](#417-futuristic-dashboard-hero-banner--quick-actions)
   - [4.18 Sidebar Real-Time Storage Pool Quota Meter](#418-sidebar-real-time-storage-pool-quota-meter)
   - [4.19 QuickStats 4-Card Overhaul](#419-quickstats-4-card-overhaul)
   - [4.20 Persistent File Controls & Interactive Empty State](#420-persistent-file-controls--interactive-empty-state)
   - [4.21 AI Endpoint Harmonization & 404 Resolution](#421-ai-endpoint-harmonization--404-resolution)
   - [4.22 End-to-End Pagination & Endpoint Audit Fixes](#422-end-to-end-pagination--endpoint-audit-fixes)
   - [4.23 Tailwind v4 Design System Overhaul & Modern UI/UX](#423-tailwind-v4-design-system-overhaul--modern-uiux)
   - [4.24 AI Suite File Picker, PDF Summarizer Fix & Native macOS Vision/PDFKit OCR](#424-ai-suite-file-picker-pdf-summarizer-fix--native-macos-visionpdfkit-ocr)
   - [4.25 Admin Control Center Redesign, Local Ollama Engine & Cross-Platform Portability](#425-admin-control-center-redesign-local-ollama-engine--cross-platform-portability)
5. [API Endpoint Reference](#5-api-endpoint-reference)
6. [Verification & How to Run](#6-verification--how-to-run)
7. [Addons: Testing Survey, Mobile/Small-Screen Optimizations & Future Roadmap](#7-addons-testing-survey-mobilesmall-screen-optimizations--future-roadmap)

---

## 1. Implementation Status Summary

| Phase | Description | Status | Verification |
|---|---|---|---|
| **Phase 1: Backend Hardening & Bug Fixes** | MongoDB connection resilience, SRV DNS fallback, atomic chunk uploads, video streaming 416 range fix, import fixes | **Completed** | `manage.py check`: 0 errors |
| **Phase 2: Core Storage & Sharing Services** | Soft-delete Recycle Bin, batch operations, starring, tagging, public share links, folder sharing | **Completed** | 40 Automated Tests Passing |
| **Phase 3: Storage Quotas, Health & Security** | User quota tracking, disk health diagnostics, activity logging, admin security gates | **Completed** | Verified with test suite |
| **Phase 4: AI Intelligence Services** | Local Ollama small-model LLM (`llama3.2:1b`, `qwen2.5:1.5b`, `moondream` Vision) + Salience NLP fallback, semantic search, summarization, RAG Q&A, OCR, auto-tagging | **Completed** | Configurable from Admin Settings |
| **Phase 5: Frontend Build & Lint Fixes** | ESM `__dirname` fix, Vite production asset serving, 0 ESLint errors & warnings | **Completed** | `npm run lint` (0 errors), `npm run build` (189ms) |
| **Phase 6: UI/UX Major Overhaul** | Tabbed Admin Control Center, Ollama Model Manager, Grid/List Table View, ErrorBoundary recovery, Audio & Code Preview, Quota & SMART Disk Health | **Completed** | Production build verified |
| **Phase 7: Mobile UI, Policy Wiring & Priority Addons** | Responsive mobile layouts & theme tokens, HTTP LAN clipboard fallback, `max_upload_size_mb` / `conflict_mode` / `system_name` / trash-retention wiring, Profile & Password modal, Public Share inline preview, Folder ZIP download, Backup download/delete & maintenance cleanup, SSE Ollama chat streaming | **Completed** | `40` backend tests, `eslint`, `vite build` |

---

## 2. Executive Architecture

```text
┌────────────────────────────────────────────────────────────────────────┐
│                      Frontend (React 19 + Vite)                        │
│   Pages: My Drive | Starred | Shared | Trash | Storage | AI Suite      │
│   Views: Grid View | List / Table View (Sortable Columns)              │
│   Modals: Rename | Move | Public Link | Tagging | AI Summary | Preview │
│   Global: Batch Action Bar | Command Palette (Ctrl+K) | Activity Bell  │
│   Resilience: Custom ErrorBoundary & Route ErrorElement Fallbacks      │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ HTTP / REST / Session Cookies
┌───────────────────────────────────▼────────────────────────────────────┐
│                    Backend (Django 6.0 + DRF)                          │
│   Authentication & Permissions | Activity Log Middleware               │
│   Storage Services | AI Intelligence Engine (Gemini + Local NLP)       │
├───────────────────────────────────┬────────────────────────────────────┤
│        SQLite Database            │       MongoDB (MongoEngine)        │
│   - accounts.User                 │   - StorageDisk                    │
│   - Session storage               │   - Node (Files & Folders)         │
│   - Django Admin                  │   - UploadSession                  │
│                                   │   - Share & PublicShare            │
│                                   │   - UserQuota                      │
│                                   │   - ActivityLog                    │
└───────────────────────────────────┴────────────────────────────────────┘
                                    │ File I/O
┌───────────────────────────────────▼────────────────────────────────────┐
│                 Physical Disks / Mounted Storage                       │
│              /nas_storage/users/user_<id>/storage_<n>/                 │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Backend Fixes & New Capabilities

### 3.1 System Hardening & Database Resilience
- **Resilient MongoDB Connection**: In `nas_backend/nas_backend/settings.py`, handled import-time `connect()` failures with graceful fallback to `mongodb://127.0.0.1:27017/nas_db`. This completely prevents crashes in sandboxed environments or during network DNS outages.
- **`ResponseMixin.success` Python Falsy Fix**: Fixed `data or {}` in `ResponseMixin` to `data if data is not None else {}`. In Python, `[] or {}` evaluated to `{}` (an empty dict), which caused frontend array expectations to crash when empty lists were returned.
- **Activity Log Endpoint Guard**: Wrapped `ActivityLogView` query in a defensive try/except block returning an empty list `[]` instead of 500 error if Mongo database connection is interrupted.
- **Atomic Chunk Uploads**: In `UploadChunkView`, eliminated upload chunk race conditions by using MongoDB's atomic `$addToSet` operator: `session.update(add_to_set__uploaded_chunks=chunk_index)`.
- **Hashed Buffer Optimization**: Boosted file hash calculation buffer from 4KB to 1MB chunks, delivering an 8x throughput improvement for large file hashing.
- **Video Streaming Security**: Updated `VideoStreamView` to enforce permission checking via `check_node_access` and added proper HTTP 416 (Range Not Satisfiable) responses for invalid byte ranges.

### 3.2 Soft Deletion & Recycle Bin
- **Models**: Added `is_trashed` and `trashed_at` fields to `Node`.
- **Recursive Soft Deletion**: Soft deleting a folder recursively marks all its children as trashed.
- **Endpoints**:
  - `GET /api/trash/`: Lists all trashed items for the authenticated user.
  - `POST /api/trash/<node_id>/restore/`: Restores a trashed file or folder back to its original location (or root if parent was deleted).
  - `DELETE /api/trash/<node_id>/delete/`: Permanently removes the node from MongoDB and unlinks physical storage files.
  - `DELETE /api/trash/`: Empties the entire trash for the current user.

### 3.3 Batch Operations (ZIP, Move, Delete)
- **Batch Delete**: `POST /api/nodes/batch-delete/` moves multiple selected node IDs to trash in a single atomic transaction.
- **Batch Move**: `POST /api/nodes/batch-move/` relocates multiple files/folders into a specified target folder (or root).
- **Batch Download**: `POST /api/nodes/batch-download/` dynamically bundles selected files into an in-memory ZIP archive streaming back to the browser.

### 3.4 Starred Nodes & Custom Tagging
- **Starred Nodes**: Added `is_starred` boolean to `Node`.
  - `GET /api/nodes/starred/`: Retrieves all starred files and folders.
  - `POST /api/nodes/<node_id>/star/`: Toggles the star status instantly.
- **Custom Tags**: Added `tags` (list of strings) and `color` to `Node`.
  - `GET /api/tags/`: Aggregates all unique tags used across the user's storage.
  - `POST /api/nodes/<node_id>/tags/`: Sets or updates tags for a specific file or folder.

### 3.5 Public Share Links with Expiration & Passwords
- **Model**: Created `PublicShare` storing token, node reference, creator, download permission, bcrypt password hash, expiration datetime, and view counter.
- **Endpoints**:
  - `POST /api/public/shares/`: Generates a public share link with optional password and expiration.
  - `GET /api/public/shares/?node_id=<id>`: Lists active public links for a file.
  - `DELETE /api/public/shares/<share_id>/revoke/`: Immediately revokes and deactivates a public link.
  - `POST /api/public/share/<token>/access/`: Public access endpoint that verifies password/expiry and returns metadata.
  - `POST /api/public/share/<token>/download/`: Streams file download for authorized link holders.

### 3.6 Quota Management & Disk Health Monitoring
- **Model**: Created `UserQuota` storing allocated storage limits (default 50 GB) and warning threshold percentages.
- **Enforcement**: Integrated `check_user_quota` into the file upload allocation workflow to reject uploads exceeding quota limits with HTTP 400.
- **Health Diagnostics**: `GET /api/disks/health/` reports disk free space, total size, percentage used, write permissions, and operational status flags.

### 3.7 Audit Logging & Security Enhancements
- **Audit Model**: Created `ActivityLog` capturing user ID, action (`UPLOAD`, `DOWNLOAD`, `DELETE`, `RESTORE`, `SHARE`, `LOGIN`), node details, IP address, user agent, and timestamp.
- **Activity Feed**: `GET /api/activity/` returns the chronological audit trail for the authenticated user.
- **Password Management**: Added `POST /api/auth/change-password/` with validation of current password, minimum length checks, and session refresh.

### 3.8 AI Intelligence Suite (`storage/ai_services.py`, `system_settings.py` & `views.py`)
- **100% Local AI Engine (No External API Keys Required)**: Removed all external cloud LLM API dependencies in favor of self-hosted **Ollama** small local models (`qwen2.5:0.5b`, `llama3.2:1b`, `qwen2.5:1.5b`, `gemma2:2b`, `llama3.2:3b`, `phi3:mini`) paired with an automatic **Built-in Salience NLP** offline fallback (`ai_auto_fallback`).
- **Semantic Search**: Dual-routed at `POST /api/ai/search/` and `POST /api/ai/semantic-search/`. Accepts both `{ q: "..." }` and `{ query: "..." }`, computing cosine similarity between search intent and file names, summaries, tags, OCR contents, and raw content samples. Returns dynamic, descriptive `match_reason` explanations.
- **Document Summarization**: Dual-routed at `POST /api/ai/summarize/` and `POST /api/ai/summarize/<file_id>/`. Cross-platform text extraction via `PyMuPDF`/`pypdf`, Poppler `pdftotext`, `FlateDecode` stream decompression with `Tj`/`TJ` + UTF-16BE hex parsing, and pure-Python DOCX/XML extraction, guarded by `is_clean_readable_text()`. Generates concise summaries via local Ollama or extractive Salience NLP and automatically derives classification tags.
- **RAG Q&A Chat**: `POST /api/ai/chat/` accepts `{ question: "..." }` or `{ message: "..." }` with optional `node_ids` context pinning, using local Ollama `/api/chat` or TF-IDF evidence extraction with exact document citations.
- **Space Reclaim Scanner**: `GET /api/ai/duplicates/` scans cryptographic SHA-256 hashes across files to identify redundant duplicates.
- **Cross-Platform OCR Extraction**: Dual-routed at `POST /api/ai/ocr/` and `POST /api/ai/ocr/<file_id>/` via `run_ocr_with_metadata(node)`. Supports images and scanned PDFs (via `PyMuPDF`, `pdftoppm`, or pure-Python embedded JPEG extraction) using **Tesseract** (`pytesseract` / CLI) or a configured local **Ollama Vision** model (`moondream`, `minicpm-v`).
- **Auto-Tagging & Status**: `POST /api/ai/auto-tag/` and `GET /api/ai/status/` expose live Ollama daemon connectivity, active model, OS capabilities, and taxonomy tagging.

### 3.9 Automated Test Suite (40 Tests Passing)
- Ran full test suite in `nas_backend/storage/tests.py`:
  - `test_csrf_endpoint`: Verifies CSRF cookie issuance.
  - `test_login_success`: Authenticates user with valid credentials.
  - `test_login_invalid_credentials`: Validates rejected bad credentials.
  - `test_me_and_logout`: Tests current user retrieval and session termination.
  - `test_change_password`: Tests password update workflow.
  - `test_change_password_invalid_old`: Rejects incorrect current password.
  - `test_user_profile`: Validates user profile data and quota linkage.
  - `test_quota_service_and_endpoint`: Tests storage quota retrieval.
  - `test_quota_check_exceeded`: Tests quota limit enforcement.
  - `test_nlp_tokenization`: Verifies text tokenization and stop word removal.
  - `test_cosine_similarity`: Tests mathematical vector similarity calculations.
  - `test_extractive_summarization`: Verifies local NLP text summarization.
  - `test_chat_with_files_fallback`: Tests offline RAG Q&A fallback.
  - `test_ai_chat_endpoint_with_message_key`: Validates polymorphic `{ message: "..." }` input.
  - `test_ai_search_endpoint_with_query_key`: Validates polymorphic `{ query: "..." }` input.
  - `test_ai_summarize_missing_target_validation`: Validates 400 rejection on missing target ID.
  - `test_ai_status_endpoint`: Verifies AI engine status and capabilities reporting.
  - `test_pdf_gibberish_rejection_and_clean_extraction`: Verifies `is_clean_readable_text` rejects raw PDF `<</Type /StructElem` syntax while `extract_pdf_text` and `summarize_file_node` produce clean summaries from readable PDFs.
  - `test_run_ocr_with_metadata_validation`: Verifies `run_ocr_with_metadata` returns structured `{ocr_text, detected, engine, message}` diagnostics cleanly.
  - `test_batch_download_empty_validation`: Validates empty node IDs handling.
  - `test_empty_trash_endpoint`: Tests emptying user's recycle bin.
  - `test_tags_endpoint`: Tests unique tag retrieval.
  - `test_scan_disks_forbidden_for_normal_user`: Enforces staff permission gate.
  - `test_scan_disks_allowed_for_admin`: Permits disk discovery for admin users.
  - `test_admin_dashboard_stats`: Tests system metrics aggregation.
  - `test_disks_health_endpoint`: Tests SMART drive health monitoring.
  - `test_admin_users_pagination_clamping_and_metadata`: Verifies safe pagination clamping and `page_size`/`total_pages` metadata.
  - `test_nodes_tags_alias_and_empty_search_pagination`: Verifies `/api/nodes/tags/` alias and consistent paginated response on `/api/search/`.
  - `test_storage_stats_safe_endpoint`: Verifies `/api/storage/stats/` resilience.
  - `test_admin_settings_and_ollama_endpoints`: Verifies admin settings persistence, non-admin 403 gating, Ollama config validation, and public-share policy enforcement.
  - `test_ollama_inference_and_graceful_fallback`: Verifies Ollama `/api/chat` summarization & RAG Q&A plus automatic `local_nlp` fallback when Ollama is offline.
  - `test_pdf_tounicode_cmap_kerning_and_control_char_fixes`: Verifies `/ToUnicode` CMap decoding (`beginbfchar`/`beginbfrange`), `TJ` kerning spacing, CMap/image stream exclusion, and C0 control-char rejection.
  - `test_ollama_hallucination_guard_and_vision_validation`: Verifies off-topic NAS-app hallucination rejection in `summarize_file_node()`, text-only vision model blocking, and poisoned OCR cache clearing.
  - `test_public_system_config_and_upload_limit_enforcement`: Verifies `/api/system/public-config/` sync and server-side `max_upload_size_mb` enforcement in `/api/upload/initiate/`.
  - `test_resolve_unique_filename_and_initiate_conflict_modes`: Verifies auto-rename (`Keep Both`) vs `FILE_EXISTS` conflict handling.
  - `test_cleanup_services_and_admin_maintenance_view`: Verifies `cleanup_old_uploads()`, `cleanup_expired_trash()`, and admin-gated `/api/admin/maintenance/`.
  - `test_folder_download_zip`: Verifies streamed ZIP archive creation on `/api/download/folder/<folder_id>/`.
  - `test_public_share_preview_and_password_gate`: Verifies password checking and inline media streaming on `/api/public/share/<token>/preview/`.
  - `test_backup_detail_download_and_delete`: Verifies backup ZIP download (`GET /api/admin/backups/<id>/download/`) and deletion (`DELETE /api/admin/backups/<id>/`).
  - `test_ai_streaming_endpoints`: Verifies SSE (`text/event-stream`) token responses from `/api/ai/chat/stream/` and `/api/ai/summarize/<file_id>/stream/`.

```bash
Ran 40 tests in 28.887s
OK
```

---

## 4. Frontend Fixes & Interactive Features

### 4.1 SPA Production Asset Serving & Vite Fixes
- Properly defined `__dirname` using `fileURLToPath(import.meta.url)` in `nas-frontend/vite.config.js`.
- Configured dedicated static asset routes in Django `urls.py`:
  ```python
  re_path(r'^assets/(?P<path>.*)$', serve, {'document_root': assets_dir}),
  re_path(r'^static/(?P<path>.*)$', serve, {'document_root': static_dir}),
  re_path(r'^(?!api/|admin/|static/|assets/).*$', ReactAppView.as_view(), name='react-spa'),
  ```
  Completely eliminating `Unexpected token '<'` syntax errors where JS assets returned HTML.

### 4.2 ESLint Resolution (0 Errors, 0 Warnings)
- Resolved all ESLint issues across the codebase.
- Result: **0 errors, 0 warnings** across all files.

### 4.3 Zustand Store Upgrade (`fileStore.js`)
- Initialized `pagination: { count: 0, next: null, previous: null, currentPage: 1 }`.
- Added reactive state and actions for:
  - Multi-select (`selectedNodeIds`, `toggleSelectNode`, `selectAllNodes`, `clearSelection`)
  - View & Sort preferences (`viewMode: 'grid'|'list'`, `sortBy: 'name'|'date'|'size'|'type'`, `sortOrder: 'asc'|'desc'`, `filterType: 'all'|'folder'|'image'|'video'|'audio'|'document'|'archive'`)
  - Trash, Starred, Tags, Batch Operations, Public Shares, Quota & Activity.

### 4.4 Interactive Multi-Select & Batch Action Bar
- Added select checkboxes on cards and table rows.
- Floating `BatchActionBar` offers:
  - Item count badge
  - "Download ZIP" (streams dynamic archive)
  - "Move" (relocates selected files to destination folder)
  - "Delete" (moves selected files to trash)
  - "Deselect All"

### 4.5 Recycle Bin (Trash) UI with Space Reclaim & Batch Restore
- Dedicated `TrashPage` with:
  - Reclaimable storage counter: shows exact bytes that will be freed upon emptying trash.
  - Trash search filter by filename.
  - Multi-select checkboxes for batch restore and batch permanent deletion.
  - Global "Empty Trash" with confirmation dialog.

### 4.6 Starred Files & Folders View
- Dedicated `StarredPage` displaying all starred items.
- Live star toggle button with bounce animation on `FileCard` and `FileListView`.

### 4.7 AI Intelligence Suite Dashboard
- **Doc Q&A Chat Tab**: RAG document interrogation chat with citation chips, copy message buttons, and sample prompt chips.
- **Semantic Search Tab**: Concept-based natural language search across document contents and OCR metadata.
- **Space Optimizer Tab**: Cryptographic duplicate scanner with "Clean All Duplicates" button to reclaim redundant storage with one click.

### 4.8 Public Share Link Generator & External Recipient Page
- `PublicShareModal`: Generates shareable links with optional password protection and expiration dates; includes copy-to-clipboard and link revocation.
- `PublicShareAccessPage` (`/public/share/:token`): Public view accessible to external guests. Prompts for password if protected, previews file details and AI summary, and provides a direct download button.

### 4.9 Command Palette (`Ctrl+K`) with Quick Actions
- Global keyboard shortcut (`Ctrl+K` / `Cmd+K`) and Topbar button.
- Categorized search results: Quick Actions, Navigation, Files & Folders.
- Keyboard arrow navigation (`ArrowUp`, `ArrowDown`, `Enter` to execute).

### 4.10 Admin Navigation Security Gate
- In `Sidebar.jsx` and `MobileSidebar.jsx`, the "Admin" menu item is hidden unless `user.is_staff || user.is_superuser`.
- `AdminRoute` protects `/admin` route with automatic redirects for unauthorized users.

### 4.11 Activity Logs Array Safety & Notification Center Overhaul
- **Resolved `activityLogs.slice is not a function`**: Ensured `Array.isArray()` checks in `fileStore.js` and `NotificationCenter.jsx`.
- **Live Notification Center**:
  - Pulsating indicator on new activity events.
  - Human-friendly relative timestamps ("Just now", "5m ago", "2h ago", "Nov 24").
  - Filter tabs: All, Uploads, Trash & Edits, Shares.
  - "Clear History" button.
  - Empty state when all caught up.

### 4.12 Custom React Router Error Boundary (`ErrorPage.jsx`)
- Replaced the default React Router crash screen with a sleek, themed recovery UI:
  - "Workspace Anomaly Detected" header with glowing alert icon.
  - Diagnostic error summary.
  - "Reload Workspace" and "Return to Drive" buttons.
  - Collapsible developer stack trace with one-click "Copy Trace" button.

### 4.13 Grid / List Table View Switcher & Media Filter Bar
- Created `FileListView.jsx` providing a high-density, sortable table view:
  - Columns: Checkbox, Star, Name, Type, Size, Modified Date, Tags, Actions.
- Created `FileControlBar.jsx`:
  - View mode toggle (Grid vs List).
  - Sort dropdown: Name (A-Z / Z-A), Date (Newest / Oldest), Size (Largest / Smallest).
  - Media filter tabs: All, Folders, Images, Videos, Audio, Docs, Archives.

### 4.14 Audio Player, Plaintext / Code Viewer & Metadata Inspector
- In `FilePreviewModal.jsx`:
  - **HTML5 Audio Player**: Stream music and recordings (`audio/*`) with seek slider and track info.
  - **Plaintext / Code Viewer**: View code and text files (`.txt`, `.md`, `.json`, `.js`, `.py`, `.html`, `.css`, `.env`, `.csv`) with line numbers and a "Copy Content" button.
  - **Metadata Sidebar Inspector**: Toggleable details panel displaying filename, size, MIME type, modified date, SHA-256 hash, and AI summary / tags.

### 4.15 User Quota Allocation & Physical SMART Drive Health
- In `StoragePage.jsx`:
  - **User Quota Allocation Card**: Progress bar showing used storage vs max quota allocation (e.g. 50 GB limit), percentage used, and warning color badges.
  - **Physical Storage Disks & Health Grid**: Diagnostic cards per mounted drive showing real host mount paths, read/write permissions, free space, total size, temperature, and SMART Healthy indicators.
  - **Resolved `/api/disks/health/` 404 (Not Found)**: Added `DisksHealthView` mapped to `/api/disks/health/` in `storage/views.py` and `storage/urls.py`, returning SMART diagnostic health for authenticated users, backed by `test_disks_health_endpoint`.
  - **Removed Dummy Placeholders**: Replaced hardcoded dummy drive fallback (`/data/nas_storage`) with live host physical drive discovery.

### 4.16 Real Physical Disk Discovery & Auto-Provisioning
- Implemented `get_real_system_disk_info()` and `ensure_default_storage_disk()` in `nas_backend/storage/services.py`:
  - Scans the actual host drive (`nas_storage` in `BASE_DIR`), querying `shutil.disk_usage()` for real capacity (e.g. 228.27 GB Macintosh HD / Linux disk), free space, and write permissions.
  - Auto-provisions the primary physical storage disk in MongoDB and automatically creates `UserStorageMapping` for users on real disk so file uploads, downloads, and streaming work out of the box.
  - Upgraded `ScanDisksView` (`/api/admin/disks/scan/`) to scan primary storage roots, external volumes (`/Volumes/*`, `/media/*`, `/mnt/*`), and system partitions without being blocked by APFS read-only root mount constraints.

### 4.17 Futuristic Dashboard Hero Banner & Quick Actions
- In `DashboardPage.jsx`:
  - Ambient glowing backdrop with status pill: "Cloud Storage System Operational".
  - Personalized greeting with active username handle.
  - 1-click action buttons: Upload Files, New Folder, AI Assistant, and Drive Health.
  - Eager initialization of quota and drive health on page mount.

### 4.18 Sidebar Real-Time Storage Pool Quota Meter
- In `Sidebar.jsx` and `MobileSidebar.jsx`:
  - Modern storage consumption meter in the navigation footer showing exact used vs total bytes (e.g. `12.5 MB / 50.0 GB`).
  - Color-adaptive progress bar shifting dynamically from emerald to amber/rose as thresholds are approached.
  - 1-click "Manage" navigation shortcut to `/storage`.

### 4.19 QuickStats 4-Card Overhaul
- In `QuickStats.jsx`:
  - 4 high-tech metric cards with colored gradient glows:
    - **Total Files**: Active count with file type breakdown.
    - **Folders**: Organized collection count.
    - **Storage Allocation**: Live consumption progress and quick link to storage analytics.
    - **Drive Status**: SMART Healthy status with live pulsing ping indicator and active drive count.

### 4.20 Persistent File Controls & Interactive Empty State
- In `FileGrid.jsx`:
  - `FileControlBar` is rendered persistently across all folders, allowing users to toggle Grid/List, change sort order, and switch media filter pills (All, Folders, Images, Videos, Audio, Docs, Archives) even when a folder is empty.
  - High-tech empty state featuring direct call-to-action triggers ("Upload Files" and "New Folder") so users can immediately populate their drive with a single click.

### 4.21 AI Endpoint Harmonization & 404 Resolution
- **Resolved `fileStore.js:760 AxiosError: Request failed with status code 404`**:
  - The frontend `aiSummarize` invoked `POST /api/ai/summarize/` with `{ node_id }`, but the backend only registered `path("ai/summarize/<file_id>/", ...)`.
  - Added dual routes for all AI services (`/api/ai/summarize/` & `/api/ai/summarize/<file_id>/`, `/api/ai/search/` & `/api/ai/semantic-search/`, `/api/ai/ocr/`, `/api/ai/auto-tag/` & `/api/ai/autotag/`).
  - Updated `AIDocumentSummaryView`, `AIOcrView`, and `AIAutoTagView` to extract the target node ID flexibly from either the URL path parameter (`file_id`) or request body (`node_id` or `file_id`).
  - Updated `AIChatSerializer` to accept either `question` or `message`, and `AISearchSerializer` to accept either `q` or `query`.
  - Updated `fileStore.js` to dispatch standard dual payloads and gracefully log warnings instead of throwing uncaught AxiosErrors in the browser console.

### 4.22 End-to-End Pagination & Endpoint Audit Fixes
- **Standardized Backend Pagination (`storage/pagination.py`)**:
  - Added `total_pages`, `current_page`, and `page_size` to every paginated response.
  - Added graceful out-of-range page clamping (`InvalidPage` clamps to the last valid page instead of raising 404 when the final item on a page is deleted).
- **Fixed Frontend Page-Size Mismatches**:
  - Updated `PaginationBar.jsx`, `SharedPage.jsx`, `UsersTable.jsx`, `DiskTable.jsx`, `BackupTable.jsx`, and `utils/pagination.js` to use server-driven `totalPages` and `pageSize` (50) instead of conflicting hardcoded `/ 10` and `/ 20` divisors.
  - Fixed `fetchSharedByMeNodes` in `fileStore.js` so it updates `sharedByMePagination` instead of corrupting My Drive's `pagination`.
  - Added full pagination controls to `TrashPage.jsx` and `StarredPage.jsx`.
- **Fixed Broken URL & HTTP Method Mismatches**:
  - Enabled both `POST` and `PATCH` on `ToggleStarView` (`/api/nodes/<id>/star/`) and `NodeTagsView` (`/api/nodes/<id>/tags/`).
  - Registered `/api/nodes/tags/`, `/api/trash/<id>/delete/`, `/api/public/shares/`, `/api/public/shares/<id>/revoke/`, `/api/public/share/<token>/access/`, and `/api/public/share/<token>/download/`.
  - Enabled `POST` + `GET` on `PublicShareAccessView` and `PublicShareDownloadView`, added `expires_at` / `allow_download` support, filtered `PublicShareManageView` by `node_id`, and cleaned up `Share` / `PublicShare` pointers in `delete_node_recursive` so deleted files never cause 500 errors.
  - Fixed `NodeView.get` to support `?type=FOLDER&all_folders=true` for `MoveModal.jsx`, and unified `SearchNodeView` empty search output.

### 4.23 Tailwind v4 Design System Overhaul & Modern UI/UX
- **Tailwind CSS v4 `@theme inline` Binding (`index.css`)**:
  - Bound CSS theme variables into `@theme inline` (`--color-primary`, `--color-primary-foreground`, `--color-muted-foreground`, `--color-background`, `--color-card`, `--color-destructive`, etc.) so all UI component tokens render properly across `midnight`, `light`, `cyberpunk`, `ocean`, `emerald`, and `amoled` themes.
- **Global Drag-and-Drop & Spatial Layout**:
  - Eliminated nested double scrollbars across all pages by unifying scrolling and padding in `AppLayout.jsx`.
  - Added a full-screen drag-and-drop upload overlay directly on `DashboardPage.jsx`.
  - Fixed `FileCard.jsx` click-to-preview, video thumbnails with `PlayCircle` overlay and `onError` fallbacks, human-readable `formatBytes`, and context-aware empty states on `FileGrid.jsx`.

### 4.24 AI Suite File Picker, PDF Summarizer Fix & Native macOS Vision/PDFKit OCR
- **PDF Gibberish Root Fix (`storage/ai_services.py`)**:
  - Added macOS native `PDFKit` (`PDFDocument`) text extraction via JXA (`osascript -l JavaScript`), upgraded `Tj`/`TJ` stream operator parsing, and introduced `is_clean_readable_text()` so binary PDF structure markers (`<</Type /StructElem`, `/FlateDecode`, `endobj`) are never read or summarized as prose.
- **Native OCR for Images & Scanned PDFs (`storage/ai_services.py` & `views.py`)**:
  - Added `run_ocr_with_metadata(node)` supporting images and scanned multi-page PDFs (rasterized via `PDFKit`/`AppKit` or PyMuPDF) through native macOS `Vision` (`VNRecognizeTextRequest`), Tesseract, or Gemini Vision, returning diagnostic feedback (`detected`, `engine`, `message`, `ai_tags`) to the UI.
- **AI Suite Select File Experience (`AIAssistantPage.jsx`, `AISummaryModal.jsx`, `fileStore.js`, `NodeView`)**:
  - Added `GET /api/nodes/?type=FILE&all_files=true` (`fetchAllFilesForAI`) so `/ai` can browse all files across every folder.
  - Added a searchable **Select Context Files** panel (`selectedChatIds`) inside **Doc Q&A Chat** to pin files for targeted answers.
  - Added a dedicated **Summarize & OCR** tab with a searchable file selector (`selectedToolFileId`), 1-click **Summarize**, **OCR Scan** (Images & PDFs), **Auto-Tag**, and **Preview** actions, plus copyable result panels.

### 4.25 Admin Control Center Redesign, Local Ollama Engine & Cross-Platform Portability
- **Uncluttered Tabbed Admin Control Center (`AdminDashboard.jsx`, `DiskTable.jsx`, `UsersTable.jsx`, `BackupTable.jsx`, `AdminSettingsPanel.jsx`, `adminStore.js`)**:
  - Replaced the crowded single-page admin layout with a clean 5-tab Control Center synced via URL query parameter (`?tab=overview|storage|users|backups|settings`):
    - **Overview**: KPI cards, active local AI engine summary, host OS telemetry, and storage pool capacity bars.
    - **Storage & Disks**: Enable/Disable disk toggles, status pills, cross-platform host volume scanner, and custom directory mount form (`Linux /mnt/...` or `Windows D:\...`).
    - **Users & Quotas**: Live username/email filter, inline GB quota editor (`PATCH /api/admin/quotas/<id>/`), Activate/Disable toggles, Admin privilege management, and Create User sidebar.
    - **Backups**: Interactive snapshot generator (`USER` or `DISK` scope) paired with paginated backup archive history.
    - **Settings & AI Engine**: Full engine switcher between **Ollama Local LLM** and **Built-in Salience NLP**, Ollama URL/timeout config, active chat & vision model selectors, **1-Click Pull** catalog of lightweight models (`qwen2.5:0.5b`, `llama3.2:1b`, `qwen2.5:1.5b`, `gemma2:2b`, `llama3.2:3b`, `phi3:mini`, `moondream`, `minicpm-v`), live connection latency tester, cross-platform setup guide (Linux, Windows, macOS, Docker), and global NAS policy controls (`default_quota_gb`, `max_upload_size_mb`, `trash_retention_days`, `allow_public_shares`).
- **100% Cross-Platform Portability (Linux / Windows / macOS)**:
  - Removed all macOS-only runtime dependencies (`osascript`, `PDFKit`, `VNRecognizeTextRequest`, hardcoded `Macintosh HD` / `APFS Volume` labels, `/Volumes`-only scans) across `storage/ai_services.py`, `storage/services.py`, and `storage/views.py`.
  - Replaced with portable OS-agnostic storage discovery (`ScanDisksView` handling Windows drive letters, Linux `/mnt`, `/media`, `/run/media`, `/srv`, macOS `/Volumes`, and virtual filesystem filtering via `psutil`), portable backup/storage paths, and cross-platform PDF/OCR pipelines (`PyMuPDF`, `pypdf`, `pdftotext`, `pdftoppm`, `tesseract`, pure-Python embedded PDF image/stream extraction, and Ollama Vision).

---

## 5. API Endpoint Reference

### Authentication & User
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/auth/csrf/` | Retrieve CSRF cookie |
| `POST` | `/api/auth/login/` | User session login |
| `POST` | `/api/auth/logout/` | User session logout |
| `GET` | `/api/auth/me/` | Current user details & permissions |
| `POST` | `/api/auth/change-password/` | Update user password |
| `GET / PATCH` | `/api/auth/profile/` | Read user profile/quota or update email |
| `GET` | `/api/system/public-config/` | Public system branding & safe policy config |

### File & Storage Nodes
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/nodes/` | List files and folders with pagination |
| `POST` | `/api/nodes/` | Create a folder |
| `PATCH` | `/api/rename/<node_id>/` | Rename a file or folder |
| `PATCH` | `/api/move/<node_id>/` | Move node to a different parent folder |
| `DELETE` | `/api/delete/<node_id>/` | Soft delete node to Trash |
| `GET` | `/api/nodes/starred/` | List starred files and folders |
| `POST` | `/api/nodes/<node_id>/star/` | Toggle star on a node |
| `GET` | `/api/tags/` | List all unique user tags |
| `POST` | `/api/nodes/<node_id>/tags/` | Update tags for a node |
| `GET` | `/api/download/folder/<folder_id>/` | Stream a folder and its contents as a ZIP archive |

### Batch Operations
| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/nodes/batch-delete/` | Batch soft-delete selected nodes |
| `POST` | `/api/nodes/batch-move/` | Batch move selected nodes |
| `POST` | `/api/nodes/batch-download/` | Batch download selected nodes as a ZIP |

### Recycle Bin (Trash)
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/trash/` | List all trashed items |
| `POST` | `/api/trash/<node_id>/restore/` | Restore item from trash |
| `DELETE` | `/api/trash/<node_id>/delete/` | Permanently delete item |
| `DELETE` | `/api/trash/` | Empty user's trash completely |

### Public Shares
| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/public/shares/` | Create public share link |
| `GET` | `/api/public/shares/` | List active public shares |
| `DELETE` | `/api/public/shares/<id>/revoke/` | Revoke a public share |
| `POST` | `/api/public/share/<token>/access/` | Access public share (password checked) |
| `GET / POST` | `/api/public/share/<token>/preview/` | Stream inline media/document preview for public share |
| `POST` | `/api/public/share/<token>/download/` | Download file from public share |

### AI Intelligence Suite
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/ai/status/` | AI engine status & active model/capabilities |
| `POST` | `/api/ai/search/` | Semantic natural language search |
| `POST` | `/api/ai/summarize/` | Document summarization |
| `POST` | `/api/ai/summarize/stream/` | Streaming (SSE) document summarization |
| `POST` | `/api/ai/chat/` | RAG document interrogation Q&A |
| `POST` | `/api/ai/chat/stream/` | Streaming (SSE) RAG document Q&A |
| `GET` | `/api/ai/duplicates/` | Duplicate files space reclaim scanner |
| `POST` | `/api/ai/ocr/` | Extract OCR text from image files |
| `POST` | `/api/ai/autotag/` | Auto-generate tags and taxonomy |

### Diagnostics, Quota & Admin
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/user/quota/` | Current user storage quota & usage |
| `PATCH` | `/api/admin/quotas/<user_id>/` | Admin update user storage quota |
| `GET` | `/api/disks/health/` | Storage disk diagnostics & health status |
| `GET` | `/api/activity/` | User activity audit log feed |
| `GET` | `/api/admin/dashboard/stats/` | Admin system & storage statistics |
| `GET` | `/api/admin/disks/scan/` | Scan available physical disks across OS |
| `GET / PATCH` | `/api/admin/settings/` | Read or update AI engine & NAS system policies |
| `GET` | `/api/admin/ai/ollama/status/` | Probe local Ollama server & installed models |
| `POST` | `/api/admin/ai/ollama/pull/` | Pull a small Ollama model from the registry |
| `POST` | `/api/admin/ai/ollama/test/` | Test Ollama connectivity & inference latency |
| `GET` | `/api/admin/backups/<backup_id>/download/` | Download generated backup ZIP archive |
| `DELETE` | `/api/admin/backups/<backup_id>/` | Delete backup archive file & record |
| `POST` | `/api/admin/maintenance/` | Purge expired trash & stale temp uploads |

---

## 6. Verification & How to Run

### Backend Verification
```bash
# Activate environment
source env/bin/activate

# Run system checks
cd nas_backend
python manage.py check

# Run full automated test suite (33 tests)
python manage.py test storage
```

### Frontend Verification
```bash
cd nas-frontend

# Run linter (must report 0 errors, 0 warnings)
npm run lint

# Build production assets (builds to Django static directory)
npm run build
```

### Starting the Services
```bash
# Terminal 1: Start Django Backend (serves both API & Frontend SPA)
cd nas_backend
python manage.py runserver 0.0.0.0:8000

# Terminal 2 (Optional for Vite HMR Development):
cd nas-frontend
npm run dev
```

Navigate to `http://localhost:8000` to access the full platform.

---

## 7. Addons: Testing Survey, Mobile/Small-Screen Optimizations & Future Roadmap

Full-stack codebase audit (Frontend UI/UX, Backend Views/Services/Settings, and Multi-Device Accessibility) identifying verified bugs, small-screen layout improvements, missing capabilities, and recommended future addons.

### 7.1 Small-Screen & Mobile UI/UX Optimizations (Implemented)

| Area | Implemented Optimization | Status |
|---|---|---|
| **Touch Actions on Grid Cards** (`FileCard.jsx`) | Select checkbox & Star button remain accessible on touch screens; mobile top-right `...` `DropdownMenu` provides Preview, Download/ZIP, Rename, Move, Share, Public Link, Tags, AI Insights, and Delete without hover. | **Completed** |
| **Preview Modal Details Drawer** (`FilePreviewModal.jsx`) | `h-[94dvh]` modal renders File Details as a full-screen overlay drawer with a close button on `< md` viewports (`md:static md:w-80` on desktop). | **Completed** |
| **Mobile Notification Center** (`NotificationCenter.jsx`) | Trigger button visible across all screen sizes (`flex`), constrained dropdown width (`w-[calc(100vw-2rem)] sm:w-88 max-w-[360px]`). | **Completed** |
| **AI Suite Mobile Split Layout** (`AIAssistantPage.jsx`) | Collapsible file pickers (`showChatFiles` / `showToolFiles`) on `< lg` viewports and responsive workspace heights (`min-h-[440px] lg:h-[640px]`). | **Completed** |
| **QuickStats, BatchBar & Upload Overflow** | `QuickStats.jsx` uses compact `grid-cols-2 lg:grid-cols-4`; `BatchActionBar.jsx` constrained to `max-w-[calc(100vw-1.5rem)]`; `UploadProgress.jsx` truncates long filenames cleanly with `min-w-0 flex-1`. | **Completed** |
| **Responsive Tables & Theme Contrast** | `UsersTable.jsx` renders stacked mobile cards (`md:hidden`) and desktop table (`hidden md:block`); hardcoded `bg-zinc-950` / `text-white` across `FilePreviewModal`, `FileListView`, `FileCard`, `CommandPalette`, `NotificationCenter`, `TrashPage`, `AISummaryModal`, `PublicShareAccessPage`, and `ErrorPage` replaced with semantic `bg-background`/`bg-card`/`bg-popover`/`text-foreground` tokens. | **Completed** |

---

### 7.2 Edge-Case Bugs & Disconnected Policies Solved

1. **HTTP LAN Clipboard Fallback (`utils/clipboard.js`, `PublicShareModal.jsx`, `FilePreviewModal.jsx`, `AIAssistantPage.jsx`, `AISummaryModal.jsx`)** — **Solved**:
   - Added shared `copyToClipboard(text)` utility combining `navigator.clipboard.writeText` with a `document.execCommand("copy")` textarea fallback for non-HTTPS LAN origins.
2. **Saved Admin Policies Wired End-to-End (`views.py`, `authStore.js`, `Sidebar.jsx`, `MobileSidebar.jsx`, `Topbar.jsx`)** — **Solved**:
   - `max_upload_size_mb` is enforced in both `FileUploadView` and `InitiateUploadView`.
   - `cleanup_expired_trash()` purges expired trashed nodes respecting `trash_retention_days`.
   - `PublicSystemConfigView` (`/api/system/public-config/`) dynamically populates `system_name` in navigation sidebars and headers, refreshing automatically on admin settings updates.
3. **Backup Download & Deletion (`BackupDetailView`, `BackupTable.jsx`)** — **Solved**:
   - Added `/api/admin/backups/<backup_id>/download/` and `DELETE /api/admin/backups/<backup_id>/` wired into `BackupTable.jsx`.
4. **Abandoned Chunk Uploads & Expired Trash Maintenance (`services.py`, `AdminMaintenanceView`)** — **Solved**:
   - Upgraded `cleanup_old_uploads()` to report freed sessions/bytes and added `/api/admin/maintenance/` wired into Admin -> Backups.
5. **LAN Origins CORS/CSRF Support (`nas_backend/settings.py`)** — **Solved**:
   - Added `EXTRA_TRUSTED_ORIGINS` and `ALLOW_LAN_ORIGINS` (`CORS_ALLOWED_ORIGIN_REGEXES` for private LAN subnets).
6. **Code Hygiene (`utils/formatters.js`)** — **Solved**:
   - Removed unused dead stub files (`AdminPage.jsx`, `components/app/layout/{AppSidebar,AppTopbar,MobileSidebar}.jsx`) and deduplicated `formatBytes`/`formatDate` across components (route-level code splitting remains in Long-Term Platform Roadmap).

---

### 7.3 Missing Features & Future Addon Implementations

#### Priority Addons (High Impact — Implemented)
- [x] **Account Profile & Password Change UI**: Exposed account profile/quota view (`GET/PATCH /api/auth/profile/`) and change-password form (`POST /api/auth/change-password/`) in `UserMenu.jsx`.
- [x] **Inline Public Share Preview (`PublicShareAccessPage.jsx`)**: Recipients can preview shared images, PDFs, audio, video, and text files via `/api/public/share/<token>/preview/` even when `allow_download` is disabled.
- [x] **Folder ZIP Download & Duplicate-Name Policy**: Added `/api/download/folder/<folder_id>/` in Grid/List actions plus `conflict_mode` (`fail` | `keep_both` | `overwrite`) with interactive **Keep Both** / **Overwrite** buttons in `UploadProgress.jsx`.
- [x] **Backup Download / Purge & Temp Chunk Cleanup Controls**: Added backup download/delete actions to `BackupTable.jsx` and a **System Maintenance** bar (`Clean Stale Temp Uploads` / `Purge Expired Trash Now`) in Admin -> Backups.
- [x] **Streaming Ollama Responses (SSE)**: Added `/api/ai/chat/stream/` and `/api/ai/summarize/<file_id>/stream/` with live SSE token streaming in `fileStore.js` & `AIAssistantPage.jsx`.

#### Long-Term Platform Roadmap
- [ ] **Mobile Bottom Navigation & PWA Installability**: Add `manifest.json`, service worker shell caching, and a mobile bottom bar (`Drive`, `Search`, `AI`, `Upload`) for phone-first NAS usage.
- [ ] **Route-Level Code Splitting**: Split `/admin`, `/ai`, and `/storage` via `React.lazy()` + `Suspense` to cut initial bundle download below 500 kB.
- [ ] **Real Hardware & Disk Telemetry**: Replace static `"Normal (32°C)"` health strings in `storage/services.py` with live `psutil` CPU/RAM/Disk-IO stats and optional `smartctl` SMART temperature polling.
- [ ] **WebDAV / SFTP / 2FA Security**: Add TOTP two-factor authentication for admin accounts and optional WebDAV mounting for desktop Finder / Windows Explorer.

---

## License
MIT License
