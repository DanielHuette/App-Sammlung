"""Prepare the start-screen and icon assets from the finished hologram artwork.

Context: One-off asset build; the live hologram is rendered in the browser on top of the background plate.
| Input: plate without hologram, finished still, glow layer of the render, rotation video.
| Output: WebP/MP4/PNG files below public/.

Usage:
    python3 scripts/grafik/buehne_vorbereiten.py \
        --grundbild fein-1.png --standbild kneipe-10.png --glow G_1.3.png \
        --video kneipe-10-drehung.mp4 --ziel public
"""

from __future__ import annotations

import argparse
import logging
import subprocess
from dataclasses import dataclass
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

LOGGER = logging.getLogger(__name__)

PLATE_SIZE = (2528, 1696)
LENS_IN_PLATE = (1222.0, 1077.0)
LENS_IN_RENDER = (1264.0, 1069.4)
WEB_WIDTH = 1896
VIDEO_WIDTH = 1264


@dataclass(frozen=True)
class Sources:
    """Paths of the source artwork."""

    plate: Path
    still: Path
    glow: Path
    video: Path


def add_light_pool(plate: Image.Image) -> Image.Image:
    """Add the warm light pool around the projector lens, as in the finished still."""
    pool = Image.new("RGB", plate.size, (0, 0, 0))
    radius = plate.width * 0.14
    tx, ty = LENS_IN_PLATE
    ImageDraw.Draw(pool).ellipse([tx - radius, ty - radius * 0.35, tx + radius, ty + radius * 0.35], fill=(110, 70, 30))
    return ImageChops.add(plate, pool.filter(ImageFilter.GaussianBlur(plate.width * 0.04)))


def add_cone_scatter(plate: Image.Image, glow: Image.Image) -> Image.Image:
    """Bake the soft scattered light of the cone into the plate; the sharp cone is drawn live."""
    dx = int(round(LENS_IN_PLATE[0] - LENS_IN_RENDER[0]))
    dy = int(round(LENS_IN_PLATE[1] - LENS_IN_RENDER[1]))
    shifted = Image.new("RGB", plate.size, (0, 0, 0))
    shifted.paste(glow, (dx, dy))
    scatter = ImageChops.multiply(
        shifted.filter(ImageFilter.GaussianBlur(plate.width * 0.02)), Image.new("RGB", plate.size, (120, 120, 120))
    )
    return ImageChops.add(plate, scatter)


def save_webp(image: Image.Image, target: Path, width: int, quality: int = 80) -> None:
    """Scale to the given width and write a WebP file."""
    height = round(image.height * width / image.width)
    target.parent.mkdir(parents=True, exist_ok=True)
    image.resize((width, height), Image.LANCZOS).save(target, "WEBP", quality=quality, method=6)
    LOGGER.info("%s (%d KB)", target, target.stat().st_size // 1024)


def build_icons(still: Image.Image, target_dir: Path) -> None:
    """Cut the AI letters with light cone and pod as square app icons."""
    cx, cy, side = 1216, 745, 820
    square = still.crop((cx - side // 2, cy - side // 2, cx + side // 2, cy + side // 2))
    target_dir.mkdir(parents=True, exist_ok=True)
    for size, name in ((512, "icon-512.png"), (192, "icon-192.png"), (180, "apple-touch-icon.png"), (48, "favicon-48.png")):
        square.resize((size, size), Image.LANCZOS).save(target_dir / name, optimize=True)
    # Maskable icons need the motif inside the central safe zone (80 %).
    wide = still.crop((cx - side * 5 // 8, cy - side * 5 // 8, cx + side * 5 // 8, cy + side * 5 // 8))
    wide.resize((512, 512), Image.LANCZOS).save(target_dir / "maskable-512.png", optimize=True)
    LOGGER.info("icons written to %s", target_dir)


def encode_video(video: Path, target: Path) -> None:
    """Re-encode the rotation loop for phones: smaller frame, no audio, fast start."""
    target.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        [
            "ffmpeg", "-y", "-loglevel", "error", "-i", str(video),
            "-vf", f"scale={VIDEO_WIDTH}:-2:flags=lanczos", "-c:v", "libx264", "-profile:v", "main",
            "-pix_fmt", "yuv420p", "-crf", "27", "-preset", "slow", "-an", "-movflags", "+faststart", str(target),
        ],
        check=True,
        timeout=600,
    )
    LOGGER.info("%s (%d KB)", target, target.stat().st_size // 1024)


def build(sources: Sources, public_dir: Path) -> None:
    """Write all derived assets below the public directory."""
    plate = Image.open(sources.plate).convert("RGB")
    still = Image.open(sources.still).convert("RGB")
    glow = Image.open(sources.glow).convert("RGB")
    if plate.size != PLATE_SIZE or still.size != PLATE_SIZE:
        raise ValueError(f"expected {PLATE_SIZE}, got plate {plate.size} and still {still.size}")
    background = add_cone_scatter(add_light_pool(plate), glow)
    save_webp(background, public_dir / "buehne" / "grundbild.webp", WEB_WIDTH)
    save_webp(still, public_dir / "buehne" / "standbild.webp", WEB_WIDTH)
    save_webp(still, public_dir / "logos" / "hologramm.webp", 1200, quality=78)
    build_icons(still, public_dir / "icons")
    encode_video(sources.video, public_dir / "buehne" / "drehung.mp4")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--grundbild", type=Path, required=True)
    parser.add_argument("--standbild", type=Path, required=True)
    parser.add_argument("--glow", type=Path, required=True)
    parser.add_argument("--video", type=Path, required=True)
    parser.add_argument("--ziel", type=Path, required=True)
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    build(Sources(args.grundbild, args.standbild, args.glow, args.video), args.ziel)


if __name__ == "__main__":
    main()
