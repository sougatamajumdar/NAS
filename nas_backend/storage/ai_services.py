import base64
import logging
import math
import mimetypes
import os
import re
import shutil
import subprocess
import tempfile
import time
import xml.etree.ElementTree as ET
import zipfile
import zlib
from collections import Counter, defaultdict

import requests
from .models import Node
from .system_settings import get_system_settings

logger = logging.getLogger("nas")

STOP_WORDS = {
    "a", "about", "above", "after", "again", "against", "all", "am", "an", "and", "any", "are",
    "as", "at", "be", "because", "been", "before", "being", "below", "between", "both", "but", "by",
    "can", "did", "do", "does", "doing", "don", "down", "during", "each", "few", "for", "from",
    "further", "had", "has", "have", "having", "he", "her", "here", "hers", "herself", "him", "himself",
    "his", "how", "i", "if", "in", "into", "is", "it", "its", "itself", "just", "me", "more", "most",
    "my", "myself", "no", "nor", "not", "now", "of", "off", "on", "once", "only", "or", "other", "our",
    "ours", "ourselves", "out", "over", "own", "same", "she", "should", "so", "some", "such", "than",
    "that", "the", "their", "theirs", "them", "themselves", "then", "there", "these", "they", "this",
    "those", "through", "to", "too", "under", "until", "up", "very", "was", "we", "were", "what",
    "when", "where", "which", "while", "who", "whom", "why", "with", "you", "your", "yours"
}

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".bmp", ".tiff", ".tif"}
STRUCTURED_DOC_EXTENSIONS = {".pdf", ".docx", ".docm", ".doc", ".xlsx", ".xls", ".pptx", ".ppt", ".odt", ".rtf"}
BINARY_EXTENSIONS = {
    ".zip", ".tar", ".gz", ".bz2", ".7z", ".rar", ".iso", ".dmg",
    ".mp4", ".mov", ".avi", ".mkv", ".webm", ".flv", ".wmv",
    ".mp3", ".wav", ".aac", ".flac", ".ogg", ".m4a", ".wma",
    ".exe", ".dll", ".so", ".dylib", ".bin", ".dat", ".msi"
}


def is_clean_readable_text(text):
    """
    Validate that extracted text is genuine human-readable prose/code
    and NOT raw PDF object dictionaries (<</Type /StructElem), CMap headers,
    CID-shifted control characters, or binary noise.
    """
    if not text or not text.strip():
        return False

    sample = text[:5000]
    lower_sample = sample.lower()

    pdf_markers = [
        "%pdf-", "/structelem", "/flatedecode", "/objstm", "endobj",
        "endstream", "/mediabox", "begincmap", "endcmap", "/cmapname",
        "adobe ucs", "adobe-identity-ucs",
    ]
    marker_hits = sum(1 for m in pdf_markers if m in lower_sample)
    if marker_hits >= 2 or lower_sample.lstrip().startswith("%pdf-") or "adobe ucs" in lower_sample:
        return False
    if sample.count("<<") >= 4 and "/Type" in sample:
        return False

    # Reject CID/font-encoded gibberish containing C0/C1 control characters
    control_chars = sum(
        1 for c in sample
        if (ord(c) < 32 and c not in "\n\r\t") or (0x7F <= ord(c) <= 0x9F)
    )
    if control_chars >= 3 or (control_chars / len(sample)) > 0.005:
        return False

    printable = sum(1 for c in sample if c.isprintable() or c in "\n\r\t")
    if (printable / len(sample)) < 0.90:
        return False

    # Ensure meaningful human words (at least 2 multi-char alphanumeric words)
    words = re.findall(r"[A-Za-z0-9]{2,}", sample)
    return len(words) >= 2


def tokenize(text):
    if not text:
        return []
    words = re.findall(r"\b[a-zA-Z0-9_\-\.]+\b", text.lower())
    return [w for w in words if w not in STOP_WORDS and len(w) > 1]


def cosine_similarity(vec1, vec2):
    intersection = set(vec1.keys()) & set(vec2.keys())
    numerator = sum([vec1[x] * vec2[x] for x in intersection])
    sum1 = sum([val ** 2 for val in vec1.values()])
    sum2 = sum([val ** 2 for val in vec2.values()])
    denominator = math.sqrt(sum1) * math.sqrt(sum2)
    if not denominator:
        return 0.0
    return float(numerator) / denominator


# ========================================================
# OLLAMA LOCAL LLM CLIENT (CROSS-PLATFORM)
# ========================================================

def check_ollama_status(base_url=None):
    """
    Probe a local or LAN Ollama server at /api/tags (Linux/Windows/macOS).
    Returns installed models and connection health without blocking long.
    """
    cfg = get_system_settings()
    url = (base_url or cfg.get("ollama_base_url") or "http://127.0.0.1:11434").rstrip("/")
    try:
        resp = requests.get(f"{url}/api/tags", timeout=(2, 4))
        if resp.status_code == 200:
            payload = resp.json() if resp.content else {}
            models_raw = payload.get("models") or []
            models = []
            for m in models_raw:
                details = m.get("details") or {}
                models.append({
                    "name": m.get("name") or m.get("model"),
                    "size": m.get("size", 0),
                    "modified_at": m.get("modified_at"),
                    "family": details.get("family", ""),
                    "parameter_size": details.get("parameter_size", ""),
                    "quantization_level": details.get("quantization_level", ""),
                })
            return {
                "connected": True,
                "base_url": url,
                "models": models,
                "model_names": [m["name"] for m in models if m.get("name")],
                "error": None,
            }
        return {
            "connected": False,
            "base_url": url,
            "models": [],
            "model_names": [],
            "error": f"Ollama returned HTTP {resp.status_code}",
        }
    except Exception as e:
        return {
            "connected": False,
            "base_url": url,
            "models": [],
            "model_names": [],
            "error": str(e),
        }


def ollama_chat_completion(messages, model=None, base_url=None, timeout=None, options=None):
    """
    Execute a chat completion request against local Ollama (/api/chat).
    Uses low temperature by default for grounded factual summarization and Q&A.
    Returns (response_text, model_used, error_message).
    """
    cfg = get_system_settings()
    url = (base_url or cfg.get("ollama_base_url") or "http://127.0.0.1:11434").rstrip("/")
    target_model = (model or cfg.get("ollama_model") or "llama3.2:1b").strip()
    read_timeout = int(timeout or cfg.get("ollama_timeout") or 60)

    merged_options = {"temperature": 0.1}
    if isinstance(options, dict):
        merged_options.update(options)

    try:
        resp = requests.post(
            f"{url}/api/chat",
            json={
                "model": target_model,
                "messages": messages,
                "stream": False,
                "options": merged_options,
            },
            timeout=(3, read_timeout),
        )
        if resp.status_code == 200:
            data = resp.json()
            msg = data.get("message") or {}
            content = (msg.get("content") or data.get("response") or "").strip()
            if content:
                return content, target_model, None
            return None, target_model, "Empty response returned by Ollama model."

        try:
            err_detail = resp.json().get("error") or resp.text[:200]
        except Exception:
            err_detail = resp.text[:200]
        return None, target_model, f"Ollama HTTP {resp.status_code}: {err_detail}"
    except Exception as e:
        return None, target_model, str(e)


def stream_ollama_chat_completion(messages, model=None, base_url=None, timeout=None, options=None):
    """
    Generator yielding incremental text tokens from Ollama /api/chat (stream=True).
    Yields ("token", chunk_str) during generation, or ("error", message) if connection/model fails.
    """
    import json as _json

    cfg = get_system_settings()
    url = (base_url or cfg.get("ollama_base_url") or "http://127.0.0.1:11434").rstrip("/")
    target_model = (model or cfg.get("ollama_model") or "llama3.2:1b").strip()
    read_timeout = int(timeout or cfg.get("ollama_timeout") or 60)

    merged_options = {"temperature": 0.1}
    if isinstance(options, dict):
        merged_options.update(options)

    try:
        with requests.post(
            f"{url}/api/chat",
            json={
                "model": target_model,
                "messages": messages,
                "stream": True,
                "options": merged_options,
            },
            stream=True,
            timeout=(3, read_timeout),
        ) as resp:
            if resp.status_code != 200:
                yield ("error", f"Ollama HTTP {resp.status_code}")
                return
            for line in resp.iter_lines(decode_unicode=True):
                if not line:
                    continue
                try:
                    pkt = _json.loads(line)
                except Exception:
                    continue
                if pkt.get("error"):
                    yield ("error", str(pkt["error"]))
                    return
                tok = ((pkt.get("message") or {}).get("content")) or pkt.get("response") or ""
                if tok:
                    yield ("token", tok)
                if pkt.get("done"):
                    yield ("done", target_model)
                    return
    except Exception as e:
        yield ("error", str(e))


def ollama_pull_model(model_name, base_url=None):
    """Pull a lightweight model into the local Ollama daemon."""
    cfg = get_system_settings()
    url = (base_url or cfg.get("ollama_base_url") or "http://127.0.0.1:11434").rstrip("/")
    clean_name = (model_name or "").strip()
    if not clean_name:
        return {"success": False, "error": "Model name is required."}

    try:
        resp = requests.post(
            f"{url}/api/pull",
            json={"name": clean_name, "stream": False},
            timeout=(4, 600),
        )
        if resp.status_code == 200:
            return {"success": True, "model": clean_name, "status": resp.json().get("status", "success")}
        try:
            err = resp.json().get("error") or resp.text[:250]
        except Exception:
            err = resp.text[:250]
        return {"success": False, "model": clean_name, "error": f"Pull failed ({resp.status_code}): {err}"}
    except Exception as e:
        return {"success": False, "model": clean_name, "error": str(e)}


def ollama_test_connection(base_url=None, model=None):
    """Ping Ollama /api/tags and optionally verify generation latency on the selected model."""
    cfg = get_system_settings()
    url = (base_url or cfg.get("ollama_base_url") or "http://127.0.0.1:11434").rstrip("/")
    target_model = (model or cfg.get("ollama_model") or "llama3.2:1b").strip()

    t0 = time.monotonic()
    status = check_ollama_status(url)
    ping_ms = round((time.monotonic() - t0) * 1000, 1)

    if not status["connected"]:
        return {
            "connected": False,
            "base_url": url,
            "model": target_model,
            "ping_ms": ping_ms,
            "model_installed": False,
            "error": status["error"],
        }

    installed = status.get("model_names", [])
    model_installed = any(m == target_model or m.split(":")[0] == target_model for m in installed)
    if not model_installed:
        return {
            "connected": True,
            "base_url": url,
            "model": target_model,
            "ping_ms": ping_ms,
            "model_installed": False,
            "installed_models": installed,
            "error": f"Ollama is running, but model '{target_model}' is not pulled yet.",
        }

    t1 = time.monotonic()
    reply, _, err = ollama_chat_completion(
        [{"role": "user", "content": "Reply strictly with OK."}],
        model=target_model,
        base_url=url,
        timeout=25,
    )
    gen_ms = round((time.monotonic() - t1) * 1000, 1)
    return {
        "connected": True,
        "base_url": url,
        "model": target_model,
        "ping_ms": ping_ms,
        "generation_ms": gen_ms,
        "model_installed": True,
        "installed_models": installed,
        "sample_reply": reply,
        "error": err,
    }


def get_ai_runtime_status():
    """Return full AI status payload for both AI Suite and Admin views."""
    cfg = get_system_settings()
    engine = cfg.get("ai_engine", "ollama")
    ollama = check_ollama_status(cfg.get("ollama_base_url"))
    ollama_ready = engine == "ollama" and ollama["connected"]

    if ollama_ready:
        active_label = f"Ollama Local LLM ({cfg.get('ollama_model')})"
    elif engine == "ollama":
        active_label = "Ollama Configured (Salience NLP Fallback)"
    else:
        active_label = "Local Salience NLP (Offline)"

    return {
        "ai_engine": engine,
        "engine_label": active_label,
        "active_engine": active_label,
        "model": cfg.get("ollama_model") if engine == "ollama" else "local_nlp",
        "vision_model": cfg.get("ollama_vision_model") or "",
        "ollama_base_url": cfg.get("ollama_base_url"),
        "ollama_connected": ollama["connected"],
        "ollama_models": ollama.get("model_names", []),
        "ollama_error": ollama.get("error"),
        "ai_auto_fallback": cfg.get("ai_auto_fallback", True),
        "tesseract_available": bool(shutil.which("tesseract")),
        "pdftotext_available": bool(shutil.which("pdftotext")),
        "capabilities": {
            "rag_chat": True,
            "semantic_search": True,
            "document_summarization": True,
            "duplicate_detection": True,
            "ocr_extraction": True,
            "auto_tagging": True,
            "pdf_parsing": True,
            "docx_parsing": True,
            "ollama_local_llm": True,
        },
    }


# ========================================================
# DOCUMENT TEXT EXTRACTION (CROSS-PLATFORM)
# ========================================================

def extract_docx_text(file_path, max_bytes=50000):
    """Extract paragraphs from Word DOCX archive using built-in zipfile and ElementTree."""
    try:
        with zipfile.ZipFile(file_path, "r") as z:
            xml_content = z.read("word/document.xml")
            tree = ET.fromstring(xml_content)
            paragraphs = []
            for p in tree.iter("{http://schemas.openxmlformats.org/wordprocessingml/2006/main}p"):
                texts = [n.text for n in p.iter("{http://schemas.openxmlformats.org/wordprocessingml/2006/main}t") if n.text]
                if texts:
                    paragraphs.append("".join(texts))
            return "\n".join(paragraphs)[:max_bytes]
    except Exception as e:
        logger.warning(f"DOCX text extraction error: {e}")
        return None


def _decode_pdf_hex_string(hex_bytes, cmap=None):
    """
    Decode PDF <...> hex string using the active font's ToUnicode CMap when present,
    falling back to UTF-16BE BOM or ASCII/Latin-1 only when clean.
    """
    cleaned = re.sub(rb"\s+", b"", hex_bytes).decode("ascii", errors="ignore").upper()
    if not cleaned:
        return ""

    if cmap:
        # Try 4-hex-digit (2-byte CID) mapping first, then 2-hex-digit (1-byte)
        if 2 in cmap and (1 not in cmap or len(cleaned) % 4 == 0):
            out = []
            i = 0
            mapped_any = False
            while i + 4 <= len(cleaned):
                code_int = int(cleaned[i:i + 4], 16)
                ch = cmap[2].get(code_int)
                if ch is not None:
                    out.append(ch)
                    mapped_any = True
                elif 1 in cmap and (code_int & 0xFF) in cmap[1]:
                    out.append(cmap[1][code_int & 0xFF])
                    mapped_any = True
                i += 4
            if mapped_any:
                return "".join(out)

        if 1 in cmap:
            out = []
            i = 0
            mapped_any = False
            while i + 2 <= len(cleaned):
                code_int = int(cleaned[i:i + 2], 16)
                ch = cmap[1].get(code_int)
                if ch is not None:
                    out.append(ch)
                    mapped_any = True
                elif 32 <= code_int <= 126:
                    out.append(chr(code_int))
                i += 2
            if mapped_any:
                return "".join(out)

    if len(cleaned) % 2 == 1:
        cleaned += "0"
    try:
        raw = bytes.fromhex(cleaned)
    except Exception:
        return ""
    if raw.startswith(b"\xfe\xff") or (len(raw) >= 2 and raw[0] == 0 and any(raw[1::2])):
        return raw.decode("utf-16-be", errors="ignore").lstrip("\ufeff")
    return raw.decode("latin1", errors="ignore")


def _decode_pdf_literal(literal_bytes, cmap=None):
    # Handle octal escapes like \040 or \n, \r, \t, \(, \), \\
    def _octal_repl(m):
        return bytes([int(m.group(1), 8) & 0xFF])

    inner = re.sub(rb"\\([0-7]{1,3})", _octal_repl, literal_bytes)
    inner = inner.replace(rb"\(", b"(").replace(rb"\)", b")").replace(rb"\\", b"\\")
    inner = inner.replace(rb"\n", b"\n").replace(rb"\r", b"\r").replace(rb"\t", b"\t")
    if cmap and 1 in cmap:
        return "".join(cmap[1].get(b, chr(b) if 32 <= b <= 126 else "") for b in inner)
    return inner.decode("latin1", errors="ignore")


def _hex_to_unicode(hex_str):
    if not hex_str:
        return ""
    if len(hex_str) % 2 == 1:
        hex_str += "0"
    try:
        raw = bytes.fromhex(hex_str)
    except Exception:
        return ""
    if len(raw) == 1:
        return chr(raw[0])
    try:
        return raw.decode("utf-16-be", errors="ignore")
    except Exception:
        return ""


def _parse_tounicode_cmap(cmap_bytes):
    """
    Parse a PDF /ToUnicode CMap stream (beginbfchar / beginbfrange) into
    {byte_len (1 or 2): {src_int: unicode_str}}.
    """
    text = cmap_bytes.decode("latin1", errors="ignore")
    cmap = {1: {}, 2: {}}

    for block in re.findall(r"beginbfchar\s*(.*?)\s*endbfchar", text, re.DOTALL):
        for src_hex, dst_hex in re.findall(r"<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>", block):
            byte_len = 2 if len(src_hex) > 2 else 1
            uni = _hex_to_unicode(dst_hex)
            if uni:
                cmap[byte_len][int(src_hex, 16)] = uni

    for block in re.findall(r"beginbfrange\s*(.*?)\s*endbfrange", text, re.DOTALL):
        # Array target: <start> <end> [<u1> <u2> ...]
        for s_hex, e_hex, arr in re.findall(r"<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*\[(.*?)\]", block, re.DOTALL):
            byte_len = 2 if len(s_hex) > 2 else 1
            start_i, end_i = int(s_hex, 16), int(e_hex, 16)
            targets = re.findall(r"<([0-9A-Fa-f]+)>", arr)
            for idx, d_hex in enumerate(targets):
                code = start_i + idx
                if code > end_i:
                    break
                uni = _hex_to_unicode(d_hex)
                if uni:
                    cmap[byte_len][code] = uni

        # Scalar range target: <start> <end> <dstStart>
        cleaned_block = re.sub(r"<[0-9A-Fa-f]+>\s*<[0-9A-Fa-f]+>\s*\[.*?\]", "", block, flags=re.DOTALL)
        for s_hex, e_hex, d_hex in re.findall(r"<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>", cleaned_block):
            byte_len = 2 if len(s_hex) > 2 else 1
            start_i, end_i = int(s_hex, 16), int(e_hex, 16)
            if end_i - start_i > 2048:
                continue
            dst_base = int(d_hex, 16)
            for offset in range(end_i - start_i + 1):
                try:
                    cmap[byte_len][start_i + offset] = chr(dst_base + offset)
                except ValueError:
                    pass

    return {k: v for k, v in cmap.items() if v}


def _extract_pdf_objects_and_cmaps(raw_bytes):
    """
    Scan PDF indirect objects to build:
    - parsed object table {obj_id: obj_body}
    - decompressed stream cache {obj_id: stream_bytes}
    - font_obj_to_cmap {font_obj_id: cmap_dict}
    - content_obj_fonts {content_obj_id: {'/F4': cmap_dict, ...}}
    - global_font_cmaps {'/F4': cmap_dict, ...}
    """
    objs = {}
    for m in re.finditer(rb"(\d+)\s+\d+\s+obj\b(.*?)\bendobj", raw_bytes, re.DOTALL):
        objs[int(m.group(1))] = m.group(2)

    stream_cache = {}
    font_obj_cmaps = {}

    def _get_stream(obj_id):
        if obj_id in stream_cache:
            return stream_cache[obj_id]
        body = objs.get(obj_id)
        if not body:
            stream_cache[obj_id] = None
            return None
        # Skip known binary/image objects immediately
        header = body.split(b"stream", 1)[0]
        if b"/Subtype /Image" in header or b"/DCTDecode" in header or b"/JPXDecode" in header:
            stream_cache[obj_id] = None
            return None
        sm = re.search(rb"stream\r?\n(.*?)\r?\nendstream", body, re.DOTALL)
        if not sm:
            stream_cache[obj_id] = None
            return None
        raw_stream = sm.group(1)
        if raw_stream.startswith(b"\xff\xd8\xff") or raw_stream.startswith(b"\x89PNG"):
            stream_cache[obj_id] = None
            return None
        try:
            dec = zlib.decompress(raw_stream)
        except Exception:
            dec = raw_stream
        if dec.startswith(b"\xff\xd8\xff") or dec.startswith(b"\x89PNG"):
            dec = None
        stream_cache[obj_id] = dec
        return dec

    # Map Font object ID -> ToUnicode CMap
    for obj_id, body in objs.items():
        tu_match = re.search(rb"/ToUnicode\s+(\d+)\s+\d+\s+R", body)
        if tu_match:
            cmap_stream = _get_stream(int(tu_match.group(1)))
            if cmap_stream and b"begincmap" in cmap_stream:
                parsed_cmap = _parse_tounicode_cmap(cmap_stream)
                if parsed_cmap:
                    font_obj_cmaps[obj_id] = parsed_cmap

    # Resolve Resource Font dictionaries & bind to /Contents streams
    content_obj_fonts = {}
    global_font_cmaps = {}
    for _, body in objs.items():
        font_block_matches = re.findall(rb"/Font\s*<<(.*?)>>", body, re.DOTALL)
        local_map = {}
        for fb in font_block_matches:
            for fname_b, fobj_b in re.findall(rb"(/[^\s/<>\[\]]+)\s+(\d+)\s+\d+\s+R", fb):
                fname = fname_b.decode("latin1", errors="ignore")
                fobj_id = int(fobj_b)
                if fobj_id in font_obj_cmaps:
                    local_map[fname] = font_obj_cmaps[fobj_id]
                    global_font_cmaps.setdefault(fname, font_obj_cmaps[fobj_id])

        # Also check indirect /Font X 0 R
        font_ref = re.search(rb"/Font\s+(\d+)\s+\d+\s+R", body)
        if font_ref and int(font_ref.group(1)) in objs:
            fbody = objs[int(font_ref.group(1))]
            for fname_b, fobj_b in re.findall(rb"(/[^\s/<>\[\]]+)\s+(\d+)\s+\d+\s+R", fbody):
                fname = fname_b.decode("latin1", errors="ignore")
                fobj_id = int(fobj_b)
                if fobj_id in font_obj_cmaps:
                    local_map[fname] = font_obj_cmaps[fobj_id]
                    global_font_cmaps.setdefault(fname, font_obj_cmaps[fobj_id])

        if local_map:
            c_arr = re.search(rb"/Contents\s*\[(.*?)\]", body, re.DOTALL)
            if c_arr:
                for cid in re.findall(rb"(\d+)\s+\d+\s+R", c_arr.group(1)):
                    content_obj_fonts[int(cid)] = local_map
            else:
                c_single = re.search(rb"/Contents\s+(\d+)\s+\d+\s+R", body)
                if c_single:
                    content_obj_fonts[int(c_single.group(1))] = local_map

    return objs, _get_stream, content_obj_fonts, global_font_cmaps


def _parse_pdf_text_operators(stream_bytes, font_cmaps=None):
    """
    Extract clean readable text from genuine BT..ET blocks only.
    Respects font ToUnicode CMaps, TJ kerning spacing, Td/Tm line breaks, and ignores non-text streams.
    """
    if not stream_bytes or b"BT" not in stream_bytes:
        return ""
    if b"begincmap" in stream_bytes or b"/Type /ObjStm" in stream_bytes:
        return ""

    blocks = re.findall(rb"BT\b(.*?)ET\b", stream_bytes, re.DOTALL)
    if not blocks:
        return ""

    font_cmaps = font_cmaps or {}
    out = []

    token_pattern = re.compile(
        rb"(/[^\s/<>\[\]]+)\s+([+-]?[\d.]+)\s+Tf|"
        rb"([+-]?[\d.]+)\s+([+-]?[\d.]+)\s+Td\b|"
        rb"T\*\b|"
        rb"\[(.*?)\]\s*TJ|"
        rb"\(((?:\\.|[^\\)])*)\)\s*(?:Tj|'|\"|\r?\n)|"
        rb"<([0-9A-Fa-f\s]+)>\s*(?:Tj|'|\"|\r?\n)",
        re.DOTALL,
    )

    def _append_piece(piece):
        if not piece:
            return
        out.append(piece)

    for blk in blocks:
        active_cmap = None
        font_size = 12.0

        for m in token_pattern.finditer(blk):
            g_font, g_fsize, g_dx, g_dy, g_tj_arr, g_lit, g_hex = m.groups()
            if g_font is not None:
                fname = g_font.decode("latin1", errors="ignore")
                active_cmap = font_cmaps.get(fname)
                try:
                    font_size = max(4.0, float(g_fsize))
                except Exception:
                    font_size = 12.0
            elif g_dx is not None and g_dy is not None:
                try:
                    dx = float(g_dx)
                    dy = float(g_dy)
                except Exception:
                    dx, dy = 0.0, 0.0
                if abs(dy) > 2.5 and out and not out[-1].endswith("\n"):
                    out.append("\n")
                elif dx > font_size * 0.95 and out and not out[-1].endswith((" ", "\n")):
                    out.append(" ")
            elif m.group(0) == b"T*":
                if out and not out[-1].endswith("\n"):
                    out.append("\n")
            elif g_tj_arr is not None:
                # Parse strings and kerning numbers inside [...] TJ without breaking words
                for sub in re.finditer(rb"(\((?:\\.|[^\\)])*\)|<[0-9A-Fa-f\s]+>|[-+]?\d+(?:\.\d+)?)", g_tj_arr):
                    tok = sub.group(1)
                    if tok.startswith(b"("):
                        _append_piece(_decode_pdf_literal(tok[1:-1], active_cmap))
                    elif tok.startswith(b"<") and tok.endswith(b">"):
                        _append_piece(_decode_pdf_hex_string(tok[1:-1], active_cmap))
                    else:
                        try:
                            kern = float(tok)
                            if kern < -160 and out and not out[-1].endswith((" ", "\n")):
                                out.append(" ")
                        except Exception:
                            pass
            elif g_lit is not None:
                _append_piece(_decode_pdf_literal(g_lit, active_cmap))
            elif g_hex is not None:
                _append_piece(_decode_pdf_hex_string(g_hex, active_cmap))

        if out and not out[-1].endswith("\n"):
            out.append(" ")

    joined = "".join(out)
    # Normalize blank spaces and newlines cleanly so 1.5B LLMs get dense clean prose
    joined = re.sub(r"[ \t]*\n[ \t]*", "\n", joined)
    joined = re.sub(r"\n{2,}", "\n", joined)
    joined = re.sub(r"[ \t]{2,}", " ", joined)
    return joined.strip()


def extract_pdf_text(file_path, max_bytes=50000):
    """Extract clean readable text from PDFs cross-platform (Linux, Windows, macOS)."""
    try:
        # 1. Try PyMuPDF (fitz) if installed
        try:
            import fitz
            doc = fitz.open(file_path)
            parts = [page.get_text("text") or "" for page in doc[:30]]
            doc.close()
            joined = "\n".join(parts).strip()
            if is_clean_readable_text(joined):
                return joined[:max_bytes]
        except ImportError:
            pass
        except Exception as e:
            logger.debug(f"PyMuPDF failed on {file_path}: {e}")

        # 2. Try pypdf if installed
        try:
            import pypdf
            reader = pypdf.PdfReader(file_path)
            parts = [page.extract_text() or "" for page in reader.pages[:30]]
            joined = "\n".join(parts).strip()
            if is_clean_readable_text(joined):
                return joined[:max_bytes]
        except ImportError:
            pass
        except Exception as e:
            logger.debug(f"pypdf failed on {file_path}: {e}")

        # 3. Try cross-platform Poppler pdftotext CLI if present in PATH
        pdftotext_bin = shutil.which("pdftotext")
        if pdftotext_bin:
            try:
                proc = subprocess.run(
                    [pdftotext_bin, "-enc", "UTF-8", file_path, "-"],
                    capture_output=True,
                    text=True,
                    timeout=15,
                )
                if proc.returncode == 0 and proc.stdout:
                    txt = proc.stdout.strip()
                    if is_clean_readable_text(txt):
                        return txt[:max_bytes]
            except Exception as e:
                logger.debug(f"pdftotext failed: {e}")

        # 4. Pure-Python ToUnicode-aware PDF content stream parser
        with open(file_path, "rb") as f:
            raw = f.read(min(os.path.getsize(file_path), 15 * 1024 * 1024))

        objs, get_stream, content_obj_fonts, global_font_cmaps = _extract_pdf_objects_and_cmaps(raw)
        parts = []

        if objs:
            for obj_id in sorted(objs.keys()):
                stream_bytes = get_stream(obj_id)
                if not stream_bytes:
                    continue
                if b"BT" not in stream_bytes or (b"Tj" not in stream_bytes and b"TJ" not in stream_bytes):
                    continue
                fmap = content_obj_fonts.get(obj_id) or global_font_cmaps
                parsed = _parse_pdf_text_operators(stream_bytes, fmap).strip()
                if parsed and is_clean_readable_text(parsed):
                    parts.append(parsed)

        # Fallback for headerless/synthetic streams without numbered obj wrappers
        if not parts:
            matches = re.findall(rb"stream\r?\n(.*?)\r?\nendstream", raw, re.DOTALL)
            for s in matches:
                if s.startswith(b"\xff\xd8\xff") or s.startswith(b"\x89PNG"):
                    continue
                try:
                    candidate_bytes = zlib.decompress(s)
                except Exception:
                    candidate_bytes = s
                if b"begincmap" in candidate_bytes:
                    continue
                if b"BT" in candidate_bytes and (b"Tj" in candidate_bytes or b"TJ" in candidate_bytes):
                    parsed = _parse_pdf_text_operators(candidate_bytes, global_font_cmaps).strip()
                    if parsed and is_clean_readable_text(parsed):
                        parts.append(parsed)

        if not parts and b"BT" in raw:
            parsed = _parse_pdf_text_operators(raw, global_font_cmaps).strip()
            if parsed and is_clean_readable_text(parsed):
                parts.append(parsed)

        joined = "\n".join(parts).strip()
        if is_clean_readable_text(joined):
            return joined[:max_bytes]
    except Exception as e:
        logger.warning(f"PDF text extraction error: {e}")
    return None


def read_node_content_sample(node, max_bytes=50000):
    """
    Extract readable text from a file node across plain text, code, DOCX, PDF, or OCR.
    Never falls back to reading raw binary bytes from structured docs or binary files.
    """
    if node.type != "FILE" or not node.file_path or not os.path.exists(node.file_path):
        return None

    ext = os.path.splitext(node.name)[1].lower()

    if ext in IMAGE_EXTENSIONS:
        if not node.ocr_text or not is_clean_readable_text(node.ocr_text):
            try:
                extract_ocr_from_image(node)
            except Exception as e:
                logger.warning(f"OCR during content reading failed: {e}")
        return node.ocr_text if (node.ocr_text and is_clean_readable_text(node.ocr_text)) else None

    if ext in BINARY_EXTENSIONS:
        return None

    if ext in {".docx", ".docm"}:
        docx_txt = extract_docx_text(node.file_path, max_bytes)
        if docx_txt and is_clean_readable_text(docx_txt):
            return docx_txt
        return node.ocr_text if (node.ocr_text and is_clean_readable_text(node.ocr_text)) else None

    if ext == ".pdf":
        pdf_txt = extract_pdf_text(node.file_path, max_bytes)
        if pdf_txt and is_clean_readable_text(pdf_txt):
            return pdf_txt
        if node.ocr_text and is_clean_readable_text(node.ocr_text):
            return node.ocr_text
        return None

    if ext in STRUCTURED_DOC_EXTENSIONS:
        return node.ocr_text if (node.ocr_text and is_clean_readable_text(node.ocr_text)) else None

    text_extensions = {
        ".txt", ".md", ".markdown", ".py", ".js", ".jsx", ".ts", ".tsx",
        ".json", ".csv", ".tsv", ".log", ".html", ".htm", ".xml", ".env",
        ".yaml", ".yml", ".sql", ".sh", ".bash", ".bat", ".ps1",
        ".css", ".scss", ".rst", ".conf", ".ini", ".toml"
    }

    if ext in text_extensions or (node.size and node.size < 500000):
        try:
            with open(node.file_path, "r", encoding="utf-8", errors="ignore") as f:
                content = f.read(max_bytes)
                if is_clean_readable_text(content):
                    return content
        except Exception as e:
            logger.warning(f"Failed to read file text for {node.name}: {e}")

    if node.ocr_text and is_clean_readable_text(node.ocr_text):
        return node.ocr_text

    return None


# ========================================================
# 1. SEMANTIC & NATURAL LANGUAGE SEARCH
# ========================================================

def semantic_search_nodes(user_id, query_str, limit=30):
    """
    Intelligent semantic search across filenames, tags, AI summaries, OCR text,
    and sampled document contents.
    """
    query_tokens = tokenize(query_str)
    if not query_tokens:
        return []

    query_vec = Counter(query_tokens)

    try:
        nodes = list(Node.objects.filter(
            owner_id=user_id,
            is_trashed=False
        ))
    except Exception as e:
        logger.warning(f"Database error in semantic_search_nodes: {e}")
        return []

    scored_nodes = []

    for node in nodes:
        doc_parts = [
            node.name,
            " ".join(node.tags or []),
            " ".join(node.ai_tags or []),
            node.ai_summary or "",
            (node.ocr_text or "")[:1500]
        ]

        if node.type == "FILE" and not node.ai_summary and not node.ocr_text:
            content_sample = read_node_content_sample(node, max_bytes=1500)
            if content_sample:
                doc_parts.append(content_sample)

        doc_text = " ".join(filter(None, doc_parts))
        doc_tokens = tokenize(doc_text)
        if not doc_tokens:
            continue

        doc_vec = Counter(doc_tokens)
        sim = cosine_similarity(query_vec, doc_vec)

        lower_name = node.name.lower()
        lower_query = query_str.lower().strip()

        if lower_query in lower_name:
            sim += 0.5
        elif any(t in lower_name for t in query_tokens):
            sim += 0.25

        all_tags = (node.tags or []) + (node.ai_tags or [])
        if any(t.lower() in [x.lower() for x in all_tags] for t in query_tokens):
            sim += 0.35

        if sim > 0.04:
            reasons = []
            if lower_query in lower_name or any(t in lower_name for t in query_tokens):
                reasons.append("Filename match")
            if any(t.lower() in [x.lower() for x in all_tags] for t in query_tokens):
                reasons.append("Tag match")
            if node.ai_summary and any(t in node.ai_summary.lower() for t in query_tokens):
                reasons.append("AI summary match")
            if node.ocr_text and any(t in node.ocr_text.lower() for t in query_tokens):
                reasons.append("OCR text match")
            if not reasons:
                reasons.append("Semantic content match")

            scored_nodes.append((sim, node, " • ".join(reasons)))

    scored_nodes.sort(key=lambda x: x[0], reverse=True)
    return [
        {
            "node": node,
            "score": round(score, 3),
            "match_reason": reason
        }
        for score, node, reason in scored_nodes[:limit]
    ]


# ========================================================
# 2. DOCUMENT SUMMARIZATION (OLLAMA + LOCAL SALIENCE NLP)
# ========================================================

def local_extractive_summarize(text, num_sentences=4):
    """
    Structured local NLP summarizer using sentence-salience scoring.
    Normalizes PDF column/word line wraps into coherent sentences before scoring
    and deduplicates bullet points cleanly.
    """
    # PDF parsers often emit single newlines per glyph/word block; join short wrapped lines first
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    if lines:
        avg_line_len = sum(len(ln) for ln in lines) / len(lines)
        if avg_line_len < 42:
            normalized_text = " ".join(lines)
        else:
            normalized_text = re.sub(r"(?<!\n)\n(?!\n)", " ", text)
    else:
        normalized_text = text

    normalized_text = re.sub(r"\s{2,}", " ", normalized_text).strip()
    raw_units = re.split(r"(?<=[.!?])\s+|\n{2,}", normalized_text)
    clean_units = []
    seen_units = set()
    for u in raw_units:
        s = u.strip()
        key = s.lower()
        if len(s) > 20 and key not in seen_units:
            seen_units.add(key)
            clean_units.append(s)

    if not clean_units:
        return normalized_text[:800]

    words = tokenize(normalized_text)
    word_freq = Counter(words)

    scored = []
    for idx, u in enumerate(clean_units):
        tokens = tokenize(u)
        if not tokens:
            continue
        score = sum(word_freq[w] for w in tokens) / (len(tokens) ** 0.5)
        if idx == 0:
            score *= 1.3
        scored.append((score, idx, u))

    scored.sort(key=lambda x: x[0], reverse=True)
    top = sorted(scored[:num_sentences], key=lambda x: x[1])

    if not top:
        return normalized_text[:800]

    overview = top[0][2].strip().rstrip(".") + "."
    highlights = []
    for item in top[1:]:
        bullet = item[2].strip().rstrip(".") + "."
        if bullet.lower() != overview.lower():
            highlights.append(bullet)

    result = f"**Overview**: {overview}"
    if highlights:
        result += "\n\n**Key Takeaways**:"
        for h in highlights:
            clean_bullet = h.lstrip("-*•1234567890. ")
            result += f"\n• {clean_bullet}"
    return result


def _looks_like_off_topic_nas_hallucination(ai_text, doc_name, content):
    """
    Detect if a small local model (e.g. 1.5B) ignored the document and hallucinated
    about the NAS software or AI assistant persona instead of the file.
    """
    if not ai_text or not is_clean_readable_text(ai_text):
        return True
    ai_lower = ai_text.lower()
    src_lower = (doc_name + "\n" + content[:6000]).lower()
    hallucination_phrases = [
        "nas storage assistant",
        "local nas ai assistant",
        "cloudnas platform",
        "network-attached storage app",
        "this nas application",
        "i am an ai assistant",
        "as an ai language model",
        "cannot summarize the document because no",
    ]
    for phrase in hallucination_phrases:
        if phrase in ai_lower and phrase not in src_lower:
            return True
    if ("network-attached storage" in ai_lower or "nas system" in ai_lower) and "nas" not in src_lower:
        return True
    return False


def summarize_file_node(node):
    """
    Summarize document using local Ollama LLM (if enabled) with automatic
    fallback to built-in Salience NLP. Never sends raw binary/PDF syntax, and guards
    against off-topic persona hallucinations on small 1.5B models.
    """
    content = read_node_content_sample(node)
    ext = os.path.splitext(node.name)[1].lower()

    if not content or len(content.strip()) < 10:
        if ext in IMAGE_EXTENSIONS:
            reason = "No readable text detected in this image. Try OCR Scan first or configure an Ollama Vision model."
        elif ext in BINARY_EXTENSIONS:
            reason = f"Files of type '{ext}' cannot be summarized as text documents."
        else:
            reason = "File does not contain sufficient readable text for summarization."

        tags = auto_generate_tags_and_categorize(node)
        return {
            "summary": None,
            "error": reason,
            "source": "insufficient_content",
            "model": "none",
            "suggested_tags": tags,
            "ai_tags": tags
        }

    cfg = get_system_settings()
    if cfg.get("ai_engine") == "ollama":
        system_msg = (
            "You are a precise document summarization engine. Summarize ONLY the facts written "
            "inside the provided <document> block. Do NOT mention NAS software, storage systems, "
            "or yourself unless the document itself is literally about them."
        )
        user_msg = (
            f"Filename: {node.name}\n\n"
            f"<document>\n{content[:14000]}\n</document>\n\n"
            f"Write a structured summary based strictly on the <document> text above using this exact format:\n"
            f"**Overview**: 2 sentences stating what this specific document is about.\n\n"
            f"**Key Takeaways**:\n• Bullet points covering specific facts, names, dates, or topics in the document."
        )
        ai_text, model_used, err = ollama_chat_completion(
            [
                {"role": "system", "content": system_msg},
                {"role": "user", "content": user_msg},
            ],
            model=cfg.get("ollama_model"),
            base_url=cfg.get("ollama_base_url"),
            timeout=cfg.get("ollama_timeout"),
            options={"temperature": 0.1},
        )
        if ai_text and not _looks_like_off_topic_nas_hallucination(ai_text, node.name, content):
            node.ai_summary = ai_text
            try:
                node.save()
            except Exception:
                pass
            tags = auto_generate_tags_and_categorize(node, content=content)
            return {
                "summary": ai_text,
                "source": f"ollama ({model_used})",
                "model": model_used,
                "suggested_tags": tags,
                "ai_tags": tags
            }
        if ai_text:
            logger.warning(f"Ollama ({model_used}) returned off-topic/unclean summary for {node.name}; falling back cleanly.")
        else:
            logger.info(f"Ollama summarization fallback triggered ({err})")
        if not cfg.get("ai_auto_fallback", True):
            return {
                "summary": None,
                "error": f"Ollama error ({model_used}): {err or 'Model response was off-topic'}",
                "source": "ollama_error",
                "model": model_used,
                "suggested_tags": node.ai_tags or [],
                "ai_tags": node.ai_tags or [],
            }

    local_summary = local_extractive_summarize(content)
    node.ai_summary = local_summary
    try:
        node.save()
    except Exception:
        pass

    tags = auto_generate_tags_and_categorize(node, content=content)
    return {
        "summary": local_summary,
        "source": "local_nlp",
        "model": "extractive_salience",
        "suggested_tags": tags,
        "ai_tags": tags
    }


# ========================================================
# 3. CHAT WITH YOUR FILES (RAG Q&A VIA OLLAMA OR LOCAL NLP)
# ========================================================

def chat_with_files(nodes, question, user_id=None):
    """
    Answer questions grounded in the user's documents using local Ollama or TF-IDF fallback.
    """
    if not nodes and user_id is not None:
        semantic_matches = semantic_search_nodes(user_id, question, limit=6)
        if semantic_matches:
            nodes = [m["node"] for m in semantic_matches if m.get("node")]

    contexts = []
    used_nodes = []
    for node in nodes:
        content = read_node_content_sample(node, max_bytes=10000)
        if content and len(content.strip()) > 10:
            contexts.append(f"--- Document: {node.name} ---\n{content.strip()}")
            used_nodes.append(node)

    combined_context = "\n\n".join(contexts)
    if not combined_context:
        return {
            "answer": "No readable document or text content was found in the selected files. Upload text, PDF, Word, or code files, or run OCR on images to ask questions about your documents.",
            "citations": [],
            "sources": [],
            "model": "offline"
        }

    cfg = get_system_settings()
    if cfg.get("ai_engine") == "ollama":
        system_msg = (
            "You are a grounded document Q&A engine. Answer using ONLY facts inside the provided <documents> block. "
            "Cite filenames accurately and state clearly if an answer is not in the documents."
        )
        prompt = (
            f"<documents>\n{combined_context[:18000]}\n</documents>\n\n"
            f"User Question: {question}"
        )
        answer, model_used, err = ollama_chat_completion(
            [
                {"role": "system", "content": system_msg},
                {"role": "user", "content": prompt},
            ],
            model=cfg.get("ollama_model"),
            base_url=cfg.get("ollama_base_url"),
            timeout=cfg.get("ollama_timeout"),
            options={"temperature": 0.1},
        )
        if answer:
            citations = [n.name for n in used_nodes]
            return {
                "answer": answer,
                "citations": citations,
                "sources": citations,
                "model": f"ollama:{model_used}",
            }
        logger.info(f"Ollama chat fallback triggered ({err})")

    # Local Salience NLP Fallback
    q_tokens = tokenize(question)
    sentences_with_doc = []
    for node in used_nodes:
        content = read_node_content_sample(node, max_bytes=8000) or ""
        for s in re.split(r"(?:(?<=[.!?])\s+|\n+)", content):
            s_clean = s.strip()
            if len(s_clean) > 15:
                sentences_with_doc.append((node.name, s_clean))

    best_sentences = []
    matched_sources = set()
    for doc_name, s in sentences_with_doc:
        s_tokens = tokenize(s)
        match_count = sum(1 for t in q_tokens if t in s_tokens)
        if match_count > 0:
            best_sentences.append((match_count, doc_name, s))
            matched_sources.add(doc_name)

    best_sentences.sort(key=lambda x: x[0], reverse=True)
    if best_sentences:
        answer_lines = [f'• From [{doc_name}]: "{s}"' for _, doc_name, s in best_sentences[:4]]
        answer = "Found relevant excerpts across your files:\n" + "\n".join(answer_lines)
    else:
        answer = (
            f"I searched through your documents ({', '.join(n.name for n in used_nodes)}), "
            f"but couldn't find a direct excerpt matching '{question}'."
        )

    citations = list(matched_sources) if matched_sources else [n.name for n in used_nodes]
    return {
        "answer": answer,
        "citations": citations,
        "sources": citations,
        "model": "local_nlp"
    }


def stream_chat_with_files(nodes, question, user_id=None):
    """
    Generator yielding SSE events (`token`, `done`, `error`) for RAG Q&A chat.
    Falls back seamlessly to local_nlp if Ollama is offline or disabled.
    """
    if not nodes and user_id is not None:
        semantic_matches = semantic_search_nodes(user_id, question, limit=6)
        if semantic_matches:
            nodes = [m["node"] for m in semantic_matches if m.get("node")]

    contexts = []
    used_nodes = []
    for node in nodes:
        content = read_node_content_sample(node, max_bytes=10000)
        if content and len(content.strip()) > 10:
            contexts.append(f"--- Document: {node.name} ---\n{content.strip()}")
            used_nodes.append(node)

    combined_context = "\n\n".join(contexts)
    if not combined_context:
        msg = "No readable document or text content was found in the selected files. Upload text, PDF, Word, or code files, or run OCR on images to ask questions about your documents."
        yield {"type": "token", "token": msg}
        yield {"type": "done", "answer": msg, "citations": [], "sources": [], "model": "offline"}
        return

    cfg = get_system_settings()
    citations = [n.name for n in used_nodes]

    if cfg.get("ai_engine") == "ollama":
        system_msg = (
            "You are a grounded document Q&A engine. Answer using ONLY facts inside the provided <documents> block. "
            "Cite filenames accurately and state clearly if an answer is not in the documents."
        )
        prompt = (
            f"<documents>\n{combined_context[:18000]}\n</documents>\n\n"
            f"User Question: {question}"
        )
        buffer = []
        failed = False
        model_used = cfg.get("ollama_model")
        for kind, val in stream_ollama_chat_completion(
            [{"role": "system", "content": system_msg}, {"role": "user", "content": prompt}],
            model=model_used,
            base_url=cfg.get("ollama_base_url"),
            timeout=cfg.get("ollama_timeout"),
            options={"temperature": 0.1},
        ):
            if kind == "token":
                buffer.append(val)
                yield {"type": "token", "token": val}
            elif kind == "error":
                failed = True
                break

        full_answer = "".join(buffer).strip()
        if not failed and full_answer:
            yield {
                "type": "done",
                "answer": full_answer,
                "citations": citations,
                "sources": citations,
                "model": f"ollama:{model_used}",
            }
            return

    # Local Salience NLP fallback (or reset if Ollama failed mid-stream)
    fallback = chat_with_files(used_nodes, question, user_id=None)
    ans = fallback.get("answer", "")
    yield {"type": "replace", "answer": ans, **fallback}
    yield {"type": "done", **fallback}


def stream_summarize_file_node(node):
    """
    Generator yielding SSE events (`token`, `replace`, `done`) for document summarization.
    Protects against off-topic NAS hallucinations by falling back cleanly on final validation.
    """
    content = read_node_content_sample(node)
    ext = os.path.splitext(node.name)[1].lower()
    if not content or len(content.strip()) < 10:
        err_res = summarize_file_node(node)
        yield {"type": "done", **err_res}
        return

    cfg = get_system_settings()
    if cfg.get("ai_engine") == "ollama":
        system_msg = (
            "You are a precise document summarization engine. Summarize ONLY the facts written "
            "inside the provided <document> block. Do NOT mention NAS software, storage systems, "
            "or yourself unless the document itself is literally about them."
        )
        user_msg = (
            f"Filename: {node.name}\n\n"
            f"<document>\n{content[:14000]}\n</document>\n\n"
            f"Write a structured summary based strictly on the <document> text above using this exact format:\n"
            f"**Overview**: 2 sentences stating what this specific document is about.\n\n"
            f"**Key Takeaways**:\n• Bullet points covering specific facts, names, dates, or topics in the document."
        )
        buffer = []
        failed = False
        model_used = cfg.get("ollama_model")
        for kind, val in stream_ollama_chat_completion(
            [{"role": "system", "content": system_msg}, {"role": "user", "content": user_msg}],
            model=model_used,
            base_url=cfg.get("ollama_base_url"),
            timeout=cfg.get("ollama_timeout"),
            options={"temperature": 0.1},
        ):
            if kind == "token":
                buffer.append(val)
                yield {"type": "token", "token": val}
            elif kind == "error":
                failed = True
                break

        ai_text = "".join(buffer).strip()
        if not failed and ai_text and not _looks_like_off_topic_nas_hallucination(ai_text, node.name, content):
            node.ai_summary = ai_text
            try:
                node.save()
            except Exception:
                pass
            tags = auto_generate_tags_and_categorize(node, content=content)
            yield {
                "type": "done",
                "summary": ai_text,
                "source": f"ollama ({model_used})",
                "model": model_used,
                "suggested_tags": tags,
                "ai_tags": tags,
            }
            return

    # Grounded Local Salience NLP fallback
    local_summary = local_extractive_summarize(content)
    node.ai_summary = local_summary
    try:
        node.save()
    except Exception:
        pass
    tags = auto_generate_tags_and_categorize(node, content=content)
    res = {
        "summary": local_summary,
        "source": "local_nlp",
        "model": "extractive_salience",
        "suggested_tags": tags,
        "ai_tags": tags,
    }
    yield {"type": "replace", "summary": local_summary, **res}
    yield {"type": "done", **res}


# ========================================================
# 4. SMART DUPLICATE & REDUNDANCY DETECTION
# ========================================================

def find_storage_duplicates(user_id):
    """Find exact duplicate files via SHA-256 hash collision."""
    try:
        nodes = list(Node.objects.filter(
            owner_id=user_id,
            type="FILE",
            is_trashed=False
        ))
    except Exception as e:
        logger.warning(f"Database error in find_storage_duplicates: {e}")
        return {
            "duplicate_groups_count": 0,
            "total_reclaimable_bytes": 0,
            "reclaimable_bytes": 0,
            "wasted_bytes": 0,
            "groups": [],
            "duplicates": []
        }

    hash_groups = defaultdict(list)
    for node in nodes:
        if node.file_hash:
            hash_groups[node.file_hash].append(node)

    duplicate_groups = []
    total_reclaimable_bytes = 0

    for file_hash, group_nodes in hash_groups.items():
        if len(group_nodes) > 1:
            size = group_nodes[0].size or 0
            reclaimable = size * (len(group_nodes) - 1)
            total_reclaimable_bytes += reclaimable

            serialized_files = [{
                "id": str(n.id),
                "name": n.name,
                "size": n.size,
                "created_at": n.created_at.isoformat() if n.created_at else None,
                "parent_id": str(n.parent.id) if n.parent else None
            } for n in group_nodes]

            duplicate_groups.append({
                "file_hash": file_hash,
                "hash": file_hash,
                "count": len(group_nodes),
                "unit_size": size,
                "size": size,
                "reclaimable_bytes": reclaimable,
                "wasted_bytes": reclaimable,
                "files": serialized_files,
                "nodes": serialized_files
            })

    duplicate_groups.sort(key=lambda g: g["reclaimable_bytes"], reverse=True)

    return {
        "duplicate_groups_count": len(duplicate_groups),
        "total_reclaimable_bytes": total_reclaimable_bytes,
        "reclaimable_bytes": total_reclaimable_bytes,
        "wasted_bytes": total_reclaimable_bytes,
        "groups": duplicate_groups,
        "duplicates": duplicate_groups
    }


# ========================================================
# 5. CROSS-PLATFORM OCR & AUTO-TAGGING (TESSERACT + OLLAMA VISION)
# ========================================================

def _ocr_image_via_tesseract(image_path):
    """Run cross-platform Tesseract via pytesseract or tesseract CLI binary."""
    # 1. Try pytesseract Python binding
    try:
        import pytesseract
        from PIL import Image
        img = Image.open(image_path)
        text = pytesseract.image_to_string(img)
        if text is not None:
            cleaned = text.strip()
            return (cleaned if len(cleaned) > 1 else ""), "tesseract"
    except Exception:
        pass

    # 2. Try native tesseract CLI directly (Linux / Windows / macOS)
    tesseract_bin = shutil.which("tesseract")
    if tesseract_bin:
        try:
            proc = subprocess.run(
                [tesseract_bin, image_path, "stdout"],
                capture_output=True,
                text=True,
                timeout=25,
            )
            if proc.returncode == 0:
                cleaned = (proc.stdout or "").strip()
                return (cleaned if len(cleaned) > 1 else ""), "tesseract-cli"
        except Exception as e:
            logger.debug(f"Tesseract CLI OCR failed: {e}")

    return None, None


_KNOWN_VISION_FAMILIES = (
    "moondream", "llava", "bakllava", "minicpm", "vision", "vl", "gemma3", "pixtral", "granite-vision", "ocr"
)


def _prepare_image_b64_for_ollama(image_path):
    """Normalize image to RGB JPEG (<= 1600px) using Pillow for fast reliable Ollama Vision OCR."""
    try:
        from io import BytesIO
        from PIL import Image, ImageOps
        with Image.open(image_path) as im:
            im = ImageOps.exif_transpose(im)
            if im.mode not in ("RGB", "L"):
                im = im.convert("RGB")
            elif im.mode == "L":
                im = im.convert("RGB")
            max_dim = 1600
            if max(im.width, im.height) > max_dim:
                im.thumbnail((max_dim, max_dim))
            buf = BytesIO()
            im.save(buf, format="JPEG", quality=90)
            return base64.b64encode(buf.getvalue()).decode("utf-8")
    except Exception:
        with open(image_path, "rb") as f:
            return base64.b64encode(f.read()).decode("utf-8")


def _ocr_image_via_ollama(image_path):
    """
    Run local Ollama Vision OCR model (e.g., moondream, minicpm-v, llama3.2-vision, qwen2.5vl).
    Verifies vision capability and model presence so text-only LLMs never hallucinate OCR gibberish.
    """
    cfg = get_system_settings()
    if cfg.get("ai_engine") != "ollama":
        return None, None

    vision_model = (cfg.get("ollama_vision_model") or "").strip()
    if not vision_model or not os.path.exists(image_path):
        return None, None

    # Block text-only models from running pseudo-OCR (they silently drop images and hallucinate)
    vm_lower = vision_model.lower()
    if not any(tag in vm_lower for tag in _KNOWN_VISION_FAMILIES):
        logger.warning(f"Configured OCR model '{vision_model}' does not look like a vision model; skipping Ollama Vision OCR.")
        return None, None

    url = (cfg.get("ollama_base_url") or "http://127.0.0.1:11434").rstrip("/")
    status = check_ollama_status(url)
    if not status.get("connected"):
        return None, None

    installed = status.get("model_names", [])
    is_pulled = any(m == vision_model or m.split(":")[0] == vision_model.split(":")[0] for m in installed)
    if not is_pulled:
        logger.info(f"Ollama vision model '{vision_model}' is not pulled yet.")
        return None, None

    read_timeout = int(cfg.get("ollama_timeout") or 60)

    try:
        b64_data = _prepare_image_b64_for_ollama(image_path)
        resp = requests.post(
            f"{url}/api/generate",
            json={
                "model": vision_model,
                "prompt": (
                    "Read and transcribe ONLY the exact text visible in this image. "
                    "Do not describe objects, colors, or add commentary. Preserve line breaks. "
                    "If no readable text is present, reply strictly with NONE."
                ),
                "images": [b64_data],
                "stream": False,
                "options": {"temperature": 0.0},
            },
            timeout=(3, read_timeout),
        )
        if resp.status_code == 200:
            raw_text = (resp.json().get("response") or "").strip()
            if not raw_text or raw_text.upper() == "NONE":
                return "", f"ollama ({vision_model})"
            if is_clean_readable_text(raw_text):
                return raw_text, f"ollama ({vision_model})"
            logger.warning(f"Ollama Vision ({vision_model}) returned unclean OCR text; discarding.")
    except Exception as e:
        logger.debug(f"Ollama Vision OCR skipped/failed ({vision_model}): {e}")
    return None, None


def _ocr_image_path(image_path):
    """Run cross-platform OCR on an image file path returning (text, engine_name)."""
    # 1. Try Tesseract (Python binding or OS CLI)
    tess_text, tess_eng = _ocr_image_via_tesseract(image_path)
    if tess_text:
        return tess_text, tess_eng

    # 2. Try Ollama Vision Model if configured and running
    oll_text, oll_eng = _ocr_image_via_ollama(image_path)
    if oll_text:
        return oll_text, oll_eng

    # If either ran cleanly but found 0 text, return empty string with engine name
    if tess_eng or oll_eng:
        return "", (oll_eng or tess_eng)

    return None, None


def _render_pdf_pages_and_ocr(pdf_path):
    """
    Cross-platform scanned PDF OCR (Linux, Windows, macOS):
    1. PyMuPDF (fitz) page rendering
    2. Poppler pdftoppm CLI page rendering
    3. Pure-Python embedded JPEG (/DCTDecode) extraction from scanned PDF streams
    """
    temp_dir = tempfile.mkdtemp(prefix="nas_pdf_ocr_")
    try:
        page_images = []

        # 1. PyMuPDF (fitz)
        try:
            import fitz
            doc = fitz.open(pdf_path)
            for idx, page in enumerate(doc[:5]):
                pix = page.get_pixmap(dpi=180)
                out_png = os.path.join(temp_dir, f"page_{idx}.png")
                pix.save(out_png)
                page_images.append(out_png)
            doc.close()
        except Exception:
            pass

        # 2. Poppler pdftoppm CLI
        if not page_images:
            pdftoppm_bin = shutil.which("pdftoppm")
            if pdftoppm_bin:
                try:
                    prefix = os.path.join(temp_dir, "page")
                    proc = subprocess.run(
                        [pdftoppm_bin, "-png", "-f", "1", "-l", "5", "-r", "160", pdf_path, prefix],
                        capture_output=True,
                        text=True,
                        timeout=25,
                    )
                    if proc.returncode == 0:
                        for fname in sorted(os.listdir(temp_dir)):
                            if fname.endswith(".png"):
                                page_images.append(os.path.join(temp_dir, fname))
                except Exception as e:
                    logger.debug(f"pdftoppm failed: {e}")

        # 3. Pure-Python embedded JPEG extraction for scanned scanner PDFs
        if not page_images:
            try:
                with open(pdf_path, "rb") as f:
                    raw = f.read(15 * 1024 * 1024)
                # Locate SOI..EOI JPEG signatures embedded in PDF streams
                idx = 0
                start_pos = 0
                while idx < 5:
                    soi = raw.find(b"\xff\xd8\xff", start_pos)
                    if soi == -1:
                        break
                    eoi = raw.find(b"\xff\xd9", soi + 3)
                    if eoi == -1:
                        break
                    jpg_bytes = raw[soi:eoi + 2]
                    if len(jpg_bytes) > 512:
                        out_jpg = os.path.join(temp_dir, f"embedded_{idx}.jpg")
                        with open(out_jpg, "wb") as jf:
                            jf.write(jpg_bytes)
                        page_images.append(out_jpg)
                        idx += 1
                    start_pos = eoi + 2
            except Exception as e:
                logger.debug(f"Embedded PDF JPEG scan failed: {e}")

        if page_images:
            page_texts = []
            engine_used = None
            for img_path in page_images:
                txt, eng = _ocr_image_path(img_path)
                if eng:
                    engine_used = eng
                if txt:
                    page_texts.append(txt)
            if page_texts:
                return "\n\n".join(page_texts), engine_used or "pdf_ocr"
            return "", engine_used
    finally:
        shutil.rmtree(temp_dir, ignore_errors=True)
    return None, None


def _clear_poisoned_ocr_cache(node):
    if getattr(node, "ocr_text", None) and not is_clean_readable_text(node.ocr_text):
        node.ocr_text = None
        try:
            node.save()
        except Exception:
            pass


def run_ocr_with_metadata(node):
    """Extract readable text from an Image or PDF file node with engine diagnostics."""
    if node.type != "FILE" or not node.file_path or not os.path.exists(node.file_path):
        return {"ocr_text": None, "detected": False, "engine": "none", "message": "File missing on disk."}

    _clear_poisoned_ocr_cache(node)

    ext = os.path.splitext(node.name)[1].lower()
    if ext == ".pdf":
        pdf_txt = extract_pdf_text(node.file_path)
        if pdf_txt and is_clean_readable_text(pdf_txt):
            node.ocr_text = pdf_txt
            try:
                node.save()
            except Exception:
                pass
            return {"ocr_text": pdf_txt, "detected": True, "engine": "pdf_text", "message": "Extracted text from PDF."}

        scanned_txt, eng = _render_pdf_pages_and_ocr(node.file_path)
        if scanned_txt and is_clean_readable_text(scanned_txt):
            node.ocr_text = scanned_txt
            try:
                node.save()
            except Exception:
                pass
            return {"ocr_text": scanned_txt, "detected": True, "engine": eng, "message": f"Extracted OCR text from PDF via {eng}."}
        return {
            "ocr_text": None,
            "detected": False,
            "engine": eng or "none",
            "message": "No readable text found in PDF. Ensure an Ollama Vision model (e.g. moondream) is pulled in Admin Settings or install Tesseract/Poppler."
        }

    if ext not in IMAGE_EXTENSIONS:
        return {"ocr_text": None, "detected": False, "engine": "unsupported", "message": f"OCR supports images ({', '.join(sorted(IMAGE_EXTENSIONS))}) and PDFs."}

    text, engine = _ocr_image_path(node.file_path)
    if text and is_clean_readable_text(text):
        node.ocr_text = text
        try:
            node.save()
        except Exception:
            pass
        return {"ocr_text": text, "detected": True, "engine": engine, "message": f"OCR complete via {engine}."}

    if engine:
        return {"ocr_text": None, "detected": False, "engine": engine, "message": "No readable text detected in this image."}

    return {
        "ocr_text": None,
        "detected": False,
        "engine": "unavailable",
        "message": "No local OCR engine available. Ensure a vision model (e.g. moondream) is pulled in Ollama or install Tesseract."
    }


def extract_ocr_from_image(node):
    """Backward-compatible wrapper returning extracted OCR text string or None."""
    res = run_ocr_with_metadata(node)
    return res.get("ocr_text")


def auto_generate_tags_and_categorize(node, content=None):
    """Generate smart taxonomy tags based on extension, filename, content, OCR, and AI summary."""
    ext = os.path.splitext(node.name)[1].lower()
    name_lower = node.name.lower()
    ai_tags = set(node.ai_tags or [])

    if not content and node.type == "FILE":
        try:
            content = read_node_content_sample(node, max_bytes=8000)
        except Exception:
            pass

    combined_text = (name_lower + " " + (node.ai_summary or "") + " " + (node.ocr_text or "") + " " + (content or "")[:8000]).lower()

    if ext in IMAGE_EXTENSIONS:
        ai_tags.add("Image")
        if any(w in combined_text for w in ["screenshot", "screen_shot", "capture", "snip"]):
            ai_tags.add("Screenshot")
        if any(w in combined_text for w in ["receipt", "invoice", "bill"]):
            ai_tags.add("Receipt")

    elif ext in [".mp4", ".mov", ".mkv", ".avi", ".webm"]:
        ai_tags.add("Video")
        if any(w in combined_text for w in ["recording", "zoom", "meet", "webinar"]):
            ai_tags.add("Recording")

    elif ext in [".mp3", ".wav", ".aac", ".flac", ".ogg", ".m4a"]:
        ai_tags.add("Audio")

    elif ext in [".pdf", ".doc", ".docx", ".txt", ".odt", ".rtf", ".md"]:
        ai_tags.add("Document")

    elif ext in [".zip", ".tar", ".gz", ".7z", ".rar"]:
        ai_tags.add("Archive")

    elif ext in [".py", ".js", ".jsx", ".ts", ".tsx", ".html", ".css", ".sql", ".sh", ".json", ".yaml", ".yml"]:
        ai_tags.add("Code")

    if any(w in combined_text for w in ["invoice", "receipt", "billing", "payment", "due date", "balance due", "subtotal", "tax", "$", "usd", "revenue", "profit", "expenses", "financial", "salary"]):
        ai_tags.add("Finance")
        if any(w in combined_text for w in ["invoice", "bill to", "remit to", "due date"]):
            ai_tags.add("Invoice")

    if any(w in combined_text for w in ["agreement", "contract", "nda", "confidentiality", "terms and conditions", "clause", "parties hereto", "governing law"]):
        ai_tags.add("Legal")
        ai_tags.add("Contract")

    if any(w in combined_text for w in ["meeting", "agenda", "minutes", "action items", "discussion", "attendees"]):
        ai_tags.add("Notes")

    if any(w in combined_text for w in ["resume", "curriculum vitae", "education", "work experience", "skills", "employment history"]):
        ai_tags.add("Career")

    node.ai_tags = list(ai_tags)
    try:
        node.save()
    except Exception:
        pass
    return list(ai_tags)
