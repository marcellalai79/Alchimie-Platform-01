"""Prepare uncropped, density-selectable images from a published local cover."""

import hashlib
import io
import json
import sys
from pathlib import Path

from PIL import Image, ImageOps


def cover_variants(source, target):
    with Image.open(source, formats=("JPEG", "PNG", "WEBP")) as original:
        # Animated artwork keeps its original frames and timing.
        if getattr(original, "is_animated", False):
            return dict(width=original.width, height=original.height, variants=[])
        image = ImageOps.exif_transpose(original)
    if image.mode == "CMYK" and image.info.get("icc_profile"):
        # Preserve press-ready artwork with its CMYK profile on the original.
        return dict(width=image.width, height=image.height, variants=[])
    variants = []
    for width in sorted({min(image.width, size) for size in (480, 800, 1200)}):
        height = max(1, round(width * image.height / image.width))
        if height > 16383:
            continue
        resized = image.resize((width, height), Image.Resampling.LANCZOS)
        encoded = io.BytesIO()
        resized.save(encoded, format="WEBP", quality=86, icc_profile=image.info.get("icc_profile", b""))
        data = encoded.getvalue()
        if len(data) >= source.stat().st_size:
            continue
        fingerprint = hashlib.sha256(data).hexdigest()[:16]
        name = f"cover-{width}-{fingerprint}.webp"
        target.mkdir(exist_ok=True)
        (target / name).write_bytes(data)
        variants.append(dict(width=width, name=name))
    return dict(width=image.width, height=image.height, variants=variants)


if __name__ == "__main__":
    print(json.dumps(cover_variants(Path(sys.argv[1]), Path(sys.argv[2]))))
