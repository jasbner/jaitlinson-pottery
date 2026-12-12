"""Builds the site icons from design/logo-source.png (the logo as generated: a dark mark on a
light background). Run from the repo root:  python3 scripts/make-icons.py  (needs Pillow).

Writes public/favicon.ico, public/logo192.png, public/logo512.png, public/apple-touch-icon.png
and public/logo-mark.png (the mark alone on a transparent background, for the header)."""
from PIL import Image, ImageDraw, ImageFilter

INK = (62, 44, 34)        # the logo's brown
PAPER = (247, 245, 242)   # the logo's off-white

src = Image.open('design/logo-source.png').convert('L')
# Turn the drawing into a clean alpha mask: background -> 0, ink -> 255, soft edges kept.
bg, ink = 244, 50
mask = src.point(lambda v: max(0, min(255, round((bg - v) * 255 / (bg - ink)))))
mask = mask.point(lambda v: 0 if v < 20 else v)  # drop the background's faint texture
box = mask.getbbox()
mask = mask.crop(box)
side = max(mask.size)
sq = Image.new('L', (side, side), 0)
sq.paste(mask, ((side - mask.width) // 2, (side - mask.height) // 2))
mask = sq

def mark(size, mask=mask):
    """The brown mark on transparency, size x size."""
    m = mask.resize((size, size), Image.LANCZOS)
    out = Image.new('RGBA', (size, size), INK + (0,))
    out.putalpha(m)
    return out

def icon(size, scale, disk_only=False, bold=0):
    """Mark centered at `scale` of the canvas, on an off-white square (or only a disk behind the mark)."""
    m = mask.filter(ImageFilter.MaxFilter(bold)) if bold else mask
    inner = round(size * scale)
    canvas = Image.new('RGBA', (size, size), (0, 0, 0, 0) if disk_only else PAPER + (255,))
    if disk_only:  # fill the ring's inside so the mark reads on dark browser tabs too
        big = size * 4
        d = Image.new('L', (big, big), 0)
        o = (big - inner * 4) // 2
        ImageDraw.Draw(d).ellipse([o, o, o + inner * 4 - 1, o + inner * 4 - 1], fill=255)
        disk = Image.new('RGBA', (size, size), PAPER + (255,))
        disk.putalpha(d.resize((size, size), Image.LANCZOS))
        canvas.alpha_composite(disk)
    off = (size - inner) // 2
    canvas.alpha_composite(mark(inner, m), (off, off))
    return canvas

# Phone/app icons: full square background; mark within the 80% "maskable" safe zone.
icon(512, 0.62).convert('RGB').save('public/logo512.png', optimize=True)
icon(192, 0.62).convert('RGB').save('public/logo192.png', optimize=True)
icon(180, 0.62).convert('RGB').save('public/apple-touch-icon.png', optimize=True)
# Browser tab: the stamp fills the icon; strokes thickened so they survive 16 px.
sizes = [(16, 7), (32, 5), (48, 3)]
frames = [icon(s, 1.0, disk_only=True, bold=b) for s, b in sizes]
# Pillow builds the .ico from the largest frame and uses the others for their sizes.
frames[-1].save('public/favicon.ico', format='ICO', sizes=[(s, s) for s, _ in sizes], append_images=frames[:-1])
# Header: the mark alone, drawn at 32 px on the page (96 px covers 3x screens).
mark(96).save('public/logo-mark.png', optimize=True)
print('icons written')
