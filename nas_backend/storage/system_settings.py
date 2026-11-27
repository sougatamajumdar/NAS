import json
import os
import platform
import threading
from pathlib import Path
from django.conf import settings

_SETTINGS_LOCK = threading.Lock()

RECOMMENDED_OLLAMA_MODELS = [
    {
        "name": "qwen2.5:0.5b",
        "label": "Qwen 2.5 (0.5B)",
        "size_hint": "~400 MB",
        "ram_hint": "1 GB+ RAM",
        "kind": "chat",
        "description": "Ultra-fast micro model ideal for low-power NAS boxes, Raspberry Pi, and CPU servers.",
    },
    {
        "name": "llama3.2:1b",
        "label": "Llama 3.2 (1B)",
        "size_hint": "~1.3 GB",
        "ram_hint": "2 GB+ RAM",
        "kind": "chat",
        "description": "Balanced lightweight default for document Q&A, concise summaries, and tagging on CPU.",
    },
    {
        "name": "qwen2.5:1.5b",
        "label": "Qwen 2.5 (1.5B)",
        "size_hint": "~1.0 GB",
        "ram_hint": "2 GB+ RAM",
        "kind": "chat",
        "description": "Strong instruction following and structured summaries at minimal footprint.",
    },
    {
        "name": "gemma2:2b",
        "label": "Gemma 2 (2B)",
        "size_hint": "~1.6 GB",
        "ram_hint": "4 GB+ RAM",
        "kind": "chat",
        "description": "High-clarity prose summarization and Q&A reasoning.",
    },
    {
        "name": "llama3.2:3b",
        "label": "Llama 3.2 (3B)",
        "size_hint": "~2.0 GB",
        "ram_hint": "4 GB+ RAM",
        "kind": "chat",
        "description": "Higher accuracy multi-document RAG answers and longer technical file summaries.",
    },
    {
        "name": "phi3:mini",
        "label": "Phi-3 Mini (3.8B)",
        "size_hint": "~2.2 GB",
        "ram_hint": "4 GB+ RAM",
        "kind": "chat",
        "description": "Strong analytical & code document comprehension on mid-tier hardware.",
    },
    {
        "name": "moondream",
        "label": "Moondream (Vision OCR)",
        "size_hint": "~1.7 GB",
        "ram_hint": "3 GB+ RAM",
        "kind": "vision",
        "description": "Compact local vision model for offline OCR text extraction from images and scanned PDFs.",
    },
    {
        "name": "minicpm-v",
        "label": "MiniCPM-V (Vision OCR)",
        "size_hint": "~5.5 GB",
        "ram_hint": "8 GB+ RAM",
        "kind": "vision",
        "description": "High-accuracy local document & screenshot OCR model.",
    },
]


def get_default_settings():
    return {
        "system_name": os.getenv("NAS_SYSTEM_NAME", "CloudNAS"),
        "ai_engine": os.getenv("NAS_AI_ENGINE", "ollama"),
        "ollama_base_url": os.getenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434").rstrip("/"),
        "ollama_model": os.getenv("OLLAMA_MODEL", "llama3.2:1b"),
        "ollama_vision_model": os.getenv("OLLAMA_VISION_MODEL", "moondream"),
        "ollama_timeout": 60,
        "ai_auto_fallback": True,
        "default_quota_gb": 50,
        "max_upload_size_mb": 2048,
        "trash_retention_days": 30,
        "allow_public_shares": True,
    }


def _get_settings_path():
    custom_path = getattr(settings, "NAS_SETTINGS_FILE", None)
    if custom_path:
        return Path(custom_path)
    return Path(settings.BASE_DIR) / "nas_settings.json"


def _sanitize_settings(raw):
    data = get_default_settings()
    if isinstance(raw, dict):
        if isinstance(raw.get("system_name"), str) and raw["system_name"].strip():
            data["system_name"] = raw["system_name"].strip()[:64]

        engine = str(raw.get("ai_engine", data["ai_engine"])).strip().lower()
        if engine in ("ollama", "local_nlp"):
            data["ai_engine"] = engine

        if isinstance(raw.get("ollama_base_url"), str) and raw["ollama_base_url"].strip():
            url = raw["ollama_base_url"].strip().rstrip("/")
            if url.startswith("http://") or url.startswith("https://"):
                data["ollama_base_url"] = url

        if isinstance(raw.get("ollama_model"), str) and raw["ollama_model"].strip():
            data["ollama_model"] = raw["ollama_model"].strip()[:120]

        if "ollama_vision_model" in raw:
            vm = str(raw.get("ollama_vision_model") or "").strip()[:120]
            data["ollama_vision_model"] = vm

        for int_key, low, high in (
            ("ollama_timeout", 5, 600),
            ("default_quota_gb", 1, 100000),
            ("max_upload_size_mb", 10, 102400),
            ("trash_retention_days", 1, 3650),
        ):
            if int_key in raw:
                try:
                    val = int(raw[int_key])
                    data[int_key] = max(low, min(high, val))
                except (TypeError, ValueError):
                    pass

        for bool_key in ("ai_auto_fallback", "allow_public_shares"):
            if bool_key in raw:
                val = raw[bool_key]
                if isinstance(val, bool):
                    data[bool_key] = val
                elif isinstance(val, str):
                    data[bool_key] = val.strip().lower() in ("true", "1", "yes", "on")

    return data


def get_system_settings():
    path = _get_settings_path()
    with _SETTINGS_LOCK:
        if path.exists():
            try:
                raw = json.loads(path.read_text(encoding="utf-8"))
                return _sanitize_settings(raw)
            except Exception:
                pass
    return get_default_settings()


def update_system_settings(updates):
    if not isinstance(updates, dict):
        return get_system_settings()
    path = _get_settings_path()
    with _SETTINGS_LOCK:
        current = get_default_settings()
        if path.exists():
            try:
                current = _sanitize_settings(json.loads(path.read_text(encoding="utf-8")))
            except Exception:
                pass
        merged = {**current, **updates}
        sanitized = _sanitize_settings(merged)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(sanitized, indent=2), encoding="utf-8")
        return sanitized


def get_host_platform_info():
    return {
        "os": platform.system() or "Unknown",
        "release": platform.release() or "",
        "machine": platform.machine() or "",
        "hostname": platform.node() or "nas-host",
        "python_version": platform.python_version(),
    }
