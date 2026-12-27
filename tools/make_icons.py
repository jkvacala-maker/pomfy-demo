"""Ikony appky: biely znak Pomfy na vínovom pozadí (192 a 512 px, maskable safe zone)."""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent / "app" / "img"
WINE = (74, 22, 38, 255)


def main():
    mark = Image.open(ROOT / "logo-icon.png").convert("RGBA")
    for size in (192, 512):
        bg = Image.new("RGBA", (size, size), WINE)
        inner = int(size * 0.62)
        m = mark.resize((inner, inner), Image.LANCZOS)
        off = (size - inner) // 2
        bg.alpha_composite(m, (off, off))
        bg.convert("RGB").save(ROOT / f"icon-{size}.png", optimize=True)
        print("icon", size)


if __name__ == "__main__":
    main()
