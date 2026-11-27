import mimetypes
from io import BytesIO
import logging
import os
from PIL import Image
from django.http import FileResponse

logger = logging.getLogger("nas")

def get_mime_type(filename):
    mime, _ = mimetypes.guess_type(filename)
    return mime or "application/octet-stream"


def is_image(filename):
    mime = get_mime_type(filename)
    return mime.startswith("image/")


def generate_thumbnail(file_path):
    try:
        with Image.open(file_path) as image:
            image.thumbnail((400, 400))
            if image.mode in ("RGBA", "P"):
                image = image.convert("RGB")
            buffer = BytesIO()
            image.save(buffer, format="WEBP", quality=75)
            buffer.seek(0)

            response = FileResponse(buffer, content_type="image/webp")
            response["Cache-Control"] = "public,max-age=86400"
            return response
    except Exception as e:
        logger.warning(f"Failed to generate image thumbnail for {file_path}: {e}")
        return None


def generate_video_thumbnail(video_path, thumbnail_path):
    try:
        from moviepy import VideoFileClip
        clip = VideoFileClip(video_path)
        duration = clip.duration or 0.0
        t = min(1.0, max(0.0, duration / 2.0)) if duration > 0 else 0.0

        frame = clip.get_frame(t)
        image = Image.fromarray(frame)
        image.thumbnail((300, 300))
        if image.mode != "RGB":
            image = image.convert("RGB")

        image.save(thumbnail_path, "JPEG", quality=85)
        clip.close()
        return thumbnail_path
    except Exception as e:
        logger.warning(f"Failed to generate video thumbnail for {video_path}: {e}")
        return None
