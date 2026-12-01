# CloudNAS — Self-Hosted AI Cloud Storage & NAS Platform

A full-stack, cross-platform self-hosted Network Attached Storage (NAS) and private cloud drive built with **Django 6 / Django REST Framework**, **MongoEngine (MongoDB) + SQLite**, and **React 19 / Vite / Tailwind CSS v4 / Zustand**.

---

## Features

### File & Storage Management
- **Resumable Chunked Uploads**: SHA-256 verification, atomic chunk tracking, pause/resume/cancel controls, drag-and-drop upload overlay, configurable max upload limit (`max_upload_size_mb`), and duplicate conflict resolution (`Keep Both` or `Overwrite`).
- **Grid & List Views**: Responsive file cards and sortable table view with media type filters (`Folders`, `Images`, `Videos`, `Audio`, `Docs`, `Archives`), starring, and multi-tag organization.
- **In-Browser Previews & Streaming**: Image, PDF, HTML5 audio, HTTP byte-range (`206`) video streaming, and syntax-ready plaintext/code viewer with copy support and a collapsible file metadata drawer.
- **Folder & Batch Operations**: Multi-select floating batch bar for **Batch Move**, **Batch Delete**, and dynamic **ZIP Archive Downloads** (`BatchDownloadView` & `FolderDownloadView`).
- **Recycle Bin (Trash)**: Recursive soft-delete, search inside trash, batch restore, batch permanent deletion with live progress tracking, empty trash, and configurable retention purging (`trash_retention_days`).

### Sharing, Quotas & Security
- **Internal & Public Share Links**: Share files/folders with registered users or generate external public share links with optional password protection, expiration timestamps, and download toggles (`allow_download` + in-browser preview).
- **Quotas & Host Disk Discovery**: Per-user storage quotas (`UserQuota`), cross-platform writable volume discovery (`psutil` across Linux, Windows, and macOS), and disk health diagnostics.
- **Account & Session Security**: Cookie-based session authentication with CSRF protection, HTTP LAN CORS/CSRF support, profile email updates, password changes, and audit activity logs.

### Local AI Intelligence Suite (Ollama + Built-in NLP)
- **100% Local AI**: Runs locally via **Ollama** (`qwen2.5:0.5b`, `llama3.2:1b`, `qwen2.5:1.5b`, `gemma2:2b`, `llama3.2:3b`, `phi3:mini`, `moondream` / `minicpm-v`) with automatic fallback to built-in extractive **Salience NLP** when Ollama is offline.
- **Streaming Document Q&A (RAG)**: Select pinned files or query across indexed storage with live Server-Sent Events (SSE) token streaming and source citations.
- **Document Summarizer, Auto-Tagging & OCR**: Cross-platform PDF/DOCX/text extraction (`PyMuPDF`, `pypdf`, `pdftotext`, `FlateDecode` parser), image/PDF OCR (`Tesseract` / Ollama Vision), and SHA-256 duplicate file scanning.

### Tabbed Admin Control Center
- **Overview**: KPI counters, storage pool utilization bars, active AI runtime status, and host platform info.
- **Storage & Disks**: Enable/disable pools, inspect drive health, scan mounted volumes, or attach custom directories (`Linux` / `Windows` / `macOS`).
- **User Maps & Sync**: Inspect per-user mapped HDD folders (`user_<id>/storage_<n>`), check folder/subfolder file presence & untracked counts, sync individual or full folders into user databases, assign/map external HDD paths, and clean orphans.
- **User Data & DB**: Select any user to inspect their full NAS database in hierarchical Folder Tree or searchable All DB Records views, inspect metadata/AI tags/OCR excerpts, download user files, restore/trash/delete records, and transfer ownership.
- **Users & Quotas**: User creation, role toggles (`is_staff`), active status controls, inline GB quota adjustments, and one-click View Data jump.
- **Backups & Maintenance**: Generate, download, or delete user/disk ZIP snapshots and run 1-click stale upload chunk or expired trash cleanup.
- **Settings & AI Engine**: Configure system branding (`system_name`), storage/upload/share policies, test Ollama latency, and pull small models directly from the UI.

---

## Architecture

| Layer | Technologies |
|---|---|
| **Frontend** | React 19, Vite, React Router 7, Tailwind CSS v4, Shadcn / Radix UI, Zustand, Axios, Framer Motion |
| **Backend** | Django 6, Django REST Framework, PyMongo / MongoEngine (`PRIMARY_PREFERRED` resilient reads), SQLite |
| **AI & Media** | Ollama HTTP API (SSE streaming + Vision), Salience TF-IDF NLP fallback, PyMuPDF / pypdf, Pillow, Tesseract |

---

## Project Structure

```text
nas/
├── nas_backend/
│   ├── accounts/                # Custom Django User model
│   ├── nas_backend/             # Django settings, root URL routing, WSGI/ASGI
│   ├── storage/                 # Storage views, serializers, services, AI services, tests
│   │   ├── migrations/
│   │   └── utils/
│   ├── static/                  # Built frontend production assets (served by Django)
│   ├── templates/               # Built SPA entry HTML
│   ├── .env.example             # Environment variable template
│   ├── manage.py
│   └── requirements.txt
└── nas-frontend/
    ├── public/
    ├── src/
    │   ├── components/          # UI primitives, admin tables, file cards/modals, upload widgets
    │   ├── layout/              # Responsive AppLayout shell
    │   ├── pages/               # Drive, Starred, Shared, Trash, Storage, AI Suite, Admin, Public Share
    │   ├── routes/              # Router + AdminRoute protection
    │   ├── services/            # Axios client with CSRF & 401 session handling
    │   ├── store/               # Zustand stores (auth, file, admin, share, storage, theme)
    │   └── utils/               # Formatters, clipboard helper, upload hashing/chunking
    ├── eslint.config.js
    ├── package.json
    └── vite.config.js
```

---

## Prerequisites

- **Python** 3.11+
- **Node.js** 18+ and **npm**
- **MongoDB** (local `mongod` or MongoDB Atlas cluster URI)
- **Optional (Local AI & OCR)**:
  - [Ollama](https://ollama.com/) (`ollama serve`)
  - Poppler (`pdftotext` / `pdftoppm`) and `tesseract-ocr`

---

## Quick Start

### 1. Clone & Configure Environment

```bash
git clone https://github.com/sougatamajumdar/NAS.git
cd NAS/nas_backend
cp .env.example .env
```

Edit `nas_backend/.env` with your own values (never commit `.env` to git):

| Variable | Description | Default |
|---|---|---|
| `SECRET_KEY` | Django cryptographic signing key | `dev-only-insecure-key-set-in-env` |
| `DEBUG` | Enable Django debug mode (`True` / `False`) | `True` |
| `ALLOWED_HOSTS` | Comma-separated hostnames | `*` |
| `MONGODB_URI` | MongoDB connection string (`mongodb://` or `mongodb+srv://`) | `mongodb://127.0.0.1:27017/nas_db` |
| `ALLOW_LAN_ORIGINS` | Allow private LAN subnet CORS/CSRF origins | `True` |
| `EXTRA_TRUSTED_ORIGINS` | Additional comma-separated trusted origins | *(empty)* |

### 2. Backend Setup

```bash
cd ..
python3 -m venv env
source env/bin/activate          # Windows: env\Scripts\activate
pip install -r nas_backend/requirements.txt

cd nas_backend
python manage.py migrate
python manage.py createsuperuser
```

### 3. Frontend Build & Run

```bash
cd ../nas-frontend
npm install
npm run build                    # Outputs SPA bundle into nas_backend/static & templates
```

Start the Django server (serves API + production SPA on port `8000`):

```bash
cd ../nas_backend
python manage.py runserver 0.0.0.0:8000
```

For Vite hot-reload during frontend development:

```bash
cd nas-frontend
npm run dev
```

---

## Key API Endpoints

| Group | Endpoints |
|---|---|
| **Auth & System** | `GET /api/auth/csrf/`, `POST /api/auth/login/`, `POST /api/auth/logout/`, `GET /api/auth/me/`, `GET/PATCH /api/auth/profile/`, `POST /api/auth/change-password/`, `GET /api/system/public-config/` |
| **Files & Folders** | `GET/POST /api/nodes/`, `PATCH /api/rename/<id>/`, `PATCH /api/move/<id>/`, `DELETE /api/delete/<id>/`, `GET /api/preview/<id>/`, `GET /api/download/<id>/`, `GET /api/download/folder/<id>/`, `GET /api/stream/<id>/` |
| **Chunk Uploads** | `POST /api/upload/`, `POST /api/upload/initiate/`, `POST /api/upload/chunk/`, `GET /api/upload/status/<upload_id>/`, `POST /api/upload/complete/`, `DELETE /api/upload/cancel/<upload_id>/` |
| **Batch & Organization** | `POST /api/nodes/batch-delete/`, `POST /api/nodes/batch-move/`, `POST /api/nodes/batch-download/`, `GET /api/nodes/starred/`, `POST /api/nodes/<id>/star/`, `GET /api/tags/`, `POST /api/nodes/<id>/tags/` |
| **Recycle Bin** | `GET /api/trash/`, `DELETE /api/trash/`, `POST /api/trash/<id>/restore/`, `DELETE /api/trash/<id>/delete/` |
| **Sharing** | `POST /api/share/`, `GET /api/shared/`, `GET /api/share/my/`, `POST /api/public/shares/`, `GET /api/public/shares/`, `DELETE /api/public/shares/<id>/revoke/`, `POST /api/public/share/<token>/access/`, `GET/POST /api/public/share/<token>/preview/`, `POST /api/public/share/<token>/download/` |
| **AI Suite** | `GET /api/ai/status/`, `POST /api/ai/search/`, `POST /api/ai/summarize/`, `POST /api/ai/summarize/stream/`, `POST /api/ai/chat/`, `POST /api/ai/chat/stream/`, `GET /api/ai/duplicates/`, `POST /api/ai/ocr/`, `POST /api/ai/auto-tag/` |
| **Admin & Maintenance** | `GET /api/admin/dashboard/stats/`, `GET/POST /api/admin/users/`, `GET /api/admin/user-database/<user_id>/`, `GET /api/admin/user-database/<user_id>/download/<node_id>/`, `GET/POST/DELETE /api/admin/disks/`, `GET /api/admin/disks/scan/`, `GET /api/admin/disks/browse/`, `GET /api/admin/storage-mappings/`, `GET /api/admin/storage-mappings/<id>/`, `GET /api/admin/storage-mappings/<id>/browse/`, `POST /api/admin/storage-mappings/<id>/sync/`, `POST /api/admin/storage-mappings/assign-path/`, `GET/POST /api/admin/storage-mappings/manipulate/`, `GET/PATCH /api/admin/quotas/`, `GET/POST /api/admin/backups/`, `GET /api/admin/backups/<id>/download/`, `DELETE /api/admin/backups/<id>/`, `POST /api/admin/maintenance/`, `GET/PATCH /api/admin/settings/`, `GET /api/admin/ai/ollama/status/`, `POST /api/admin/ai/ollama/pull/`, `POST /api/admin/ai/ollama/test/` |

---

## Testing & Verification

```bash
# Backend checks & unit tests
cd nas_backend
python manage.py check
python manage.py test storage

# Frontend lint & production build
cd ../nas-frontend
npm run lint
npm run build
```

---

## Roadmap

- Mobile bottom navigation bar and PWA installability
- Route-level JavaScript code splitting (`React.lazy()`) to reduce initial bundle size
- Hardware SMART / CPU / disk I/O telemetry (`smartctl` integration)
- TOTP two-factor authentication and WebDAV mounting support

---

## License

MIT License — see [LICENSE](LICENSE).
