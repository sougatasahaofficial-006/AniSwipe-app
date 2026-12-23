from __future__ import annotations

import argparse
from pathlib import Path
from PIL import Image, ImageOps

ANDROID_DENSITIES: dict[str, int] = {
    "mipmap-mdpi": 48,
    "mipmap-hdpi": 72,
    "mipmap-xhdpi": 96,
    "mipmap-xxhdpi": 144,
    "mipmap-xxxhdpi": 192,
}


def fit_square(src: Image.Image, size: int, bg_rgba: tuple[int, int, int, int] = (0, 0, 0, 0)) -> Image.Image:
    """Fits `src` inside a square canvas of `size x size` without distortion."""
    canvas = Image.new("RGBA", (size, size), bg_rgba)
    fitted = ImageOps.contain(src, (size, size), Image.Resampling.LANCZOS)
    offset = ((size - fitted.width) // 2, (size - fitted.height) // 2)
    canvas.alpha_composite(fitted, offset)
    return canvas


def make_maskable(src: Image.Image, size: int = 512, bg_hex: str = "#0d0a1a", safe_ratio: float = 0.8) -> Image.Image:
    """Places the logo inside an ~80% safe zone (~20% total padding) for Android adaptive crops."""
    canvas = Image.new("RGBA", (size, size), bg_hex)
    safe_size = int(round(size * safe_ratio))
    fitted = ImageOps.contain(src, (safe_size, safe_size), Image.Resampling.LANCZOS)
    offset = ((size - fitted.width) // 2, (size - fitted.height) // 2)
    canvas.alpha_composite(fitted, offset)
    return canvas


def trim_transparent_padding(img: Image.Image) -> Image.Image:
    """Crops outer empty transparent borders before fitting so the mark scales consistently."""
    bbox = img.getbbox()
    return img.crop(bbox) if bbox else img


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate PWA and Android TWA icon assets from a master logo.")
    parser.add_argument("master", type=Path, help="Path to the source logo image (e.g. public/icons/logo.png)")
    parser.add_argument("--out-dir", type=Path, default=Path("public/icons"), help="Output directory for PWA icons")
    parser.add_argument("--bg", default="#0d0a1a", help="Background hex for maskable icon")
    parser.add_argument("--safe-ratio", type=float, default=0.8, help="Foreground scale ratio (0.8 = ~20% safe padding)")
    parser.add_argument("--android-res", type=Path, default=None, help="Optional path to TWA app/src/main/res")
    args = parser.parse_args()

    with Image.open(args.master) as raw:
        master = trim_transparent_padding(raw.convert("RGBA"))

    out_dir = args.out_dir
    out_dir.mkdir(parents=True, exist_ok=True)

    fit_square(master, 192).save(out_dir / "icon-192.png", "PNG")
    fit_square(master, 512).save(out_dir / "icon-512.png", "PNG")
    make_maskable(master, size=512, bg_hex=args.bg, safe_ratio=args.safe_ratio).save(
        out_dir / "maskable-512.png", "PNG"
    )

    if args.android_res:
        for folder, px in ANDROID_DENSITIES.items():
            target = args.android_res / folder
            target.mkdir(parents=True, exist_ok=True)
            make_maskable(master, size=px, bg_hex=args.bg, safe_ratio=args.safe_ratio).convert("RGB").save(
                target / "ic_launcher.png", "PNG"
            )

    print(f"Wrote {out_dir / 'icon-192.png'}")
    print(f"Wrote {out_dir / 'icon-512.png'}")
    print(f"Wrote {out_dir / 'maskable-512.png'}")


if __name__ == "__main__":
    main()