import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from PIL import Image


class BookCoverTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)

    def prepare(self, name):
        script = Path(__file__).resolve().parents[1] / "scripts/hosting/book-cover.py"
        result = subprocess.check_output(
            [sys.executable, script, self.root / name, self.root / "covers"], text=True
        )
        return json.loads(result)

    def test_phone_photograph_preserves_orientation_and_avoids_upscaling(self):
        image = Image.effect_noise((900, 600), 64).convert("RGB")
        exif = image.getexif()
        exif[274] = 6
        image.save(self.root / "portrait.jpg", quality=96, exif=exif)
        result = self.prepare("portrait.jpg")
        self.assertEqual((result["width"], result["height"]), (600, 900))
        widths = [variant["width"] for variant in result["variants"]]
        self.assertIn(480, widths)
        for variant in result["variants"]:
            self.assertLessEqual(variant["width"], 600)
            path = self.root / "covers" / variant["name"]
            with Image.open(path) as output:
                self.assertEqual(output.size, (variant["width"], variant["width"] * 3 // 2))
                self.assertLess(path.stat().st_size, (self.root / "portrait.jpg").stat().st_size)

    def test_animated_cover_keeps_original_frames(self):
        frames = [Image.new("RGB", (32, 48), color) for color in ("red", "blue")]
        frames[0].save(self.root / "animated.png", save_all=True, append_images=frames[1:], duration=120)
        self.assertEqual(self.prepare("animated.png"), dict(width=32, height=48, variants=[]))
