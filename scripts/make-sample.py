#!/usr/bin/env python3
"""Make public/sample.jpg: a synthetic photo of a curled A4 page lying on a desk.

The page is drawn flat first (text, a table, a grid), then bent and photographed by a
ray tracer: the page's surface rises in a bulge between its left and right edges, as a
page does when it won't lie flat, and a pinhole camera looks down at it at an angle.
Every pixel's ray is intersected with the surface, and the flat page is sampled where
it lands. So the photo is made, not taken, and the repository holds no one else's work.

Needs numpy and Pillow, and the DejaVu fonts. Run from the repository's root:
    python3 scripts/make-sample.py
With --landmarks it prints, instead, where the page's corners and the points a third and two
thirds along each edge land in the photo (in photo pixels), for the end-to-end tests.
"""

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

FONTS = Path('/usr/share/fonts/truetype/dejavu')
OUT = Path(__file__).resolve().parent.parent / 'public' / 'sample.jpg'

# The page: A4, in millimetres, drawn at 8 px per mm.
PAGE_W, PAGE_H, PX_PER_MM = 210.0, 297.0, 8
# The photo, and how many rays per pixel along each side.
PHOTO_W, PHOTO_H, SUPERSAMPLE = 2000, 1500, 2
# The bulge: its greatest height (mm) and how far it leans toward the left edge.
LIFT, LEAN = 24.0, 0.45


def draw_page() -> np.ndarray:
    w, h = int(PAGE_W * PX_PER_MM), int(PAGE_H * PX_PER_MM)
    page = Image.new('RGB', (w, h), (250, 248, 242))
    draw = ImageDraw.Draw(page)
    mm = PX_PER_MM
    title = ImageFont.truetype(str(FONTS / 'DejaVuSans-Bold.ttf'), int(7.5 * mm))
    head = ImageFont.truetype(str(FONTS / 'DejaVuSans-Bold.ttf'), int(4.2 * mm))
    body = ImageFont.truetype(str(FONTS / 'DejaVuSerif.ttf'), int(3.4 * mm))
    mono = ImageFont.truetype(str(FONTS / 'DejaVuSansMono.ttf'), int(3.1 * mm))
    ink, faint = (34, 34, 38), (150, 150, 155)
    left, right = 20 * mm, w - 20 * mm

    y = 22 * mm
    draw.text((left, y), 'Flattening a photographed page', font=title, fill=ink)
    y += 12 * mm
    draw.text((left, y), 'Notes for the sample photo · page 1 of 1', font=mono, fill=faint)
    y += 6 * mm
    draw.line((left, y, right, y), fill=ink, width=3)
    y += 8 * mm

    paragraphs = [
        ('Why the corners are not enough',
         'A page photographed at an angle is a trapezoid, not a rectangle. Four corners fix that: they '
         'say where the page\'s rectangle went, and the photo can be mapped back onto it. But a page '
         'that will not lie flat has edges that bow, and the lines of text inside bow with them.'),
        ('Bending the edges',
         'Give each edge two more points, a third and two thirds of the way along, and draw a smooth '
         'curve through all four. The page between the four curves is filled in from them, so lines '
         'that followed the curl come out straight, and the letters keep their proportions.'),
        ('What to check',
         'Straight rules across the page should come out straight and evenly spaced. The table below '
         'has square cells on paper; after cropping they should still be square.'),
    ]
    for heading, text in paragraphs:
        draw.text((left, y), heading, font=head, fill=ink)
        y += 7 * mm
        line = ''
        for word in text.split():
            trial = f'{line} {word}'.strip()
            if draw.textlength(trial, font=body) > right - left:
                draw.text((left, y), line, font=body, fill=ink)
                y += 5.4 * mm
                line = word
            else:
                line = trial
        draw.text((left, y), line, font=body, fill=ink)
        y += 10 * mm

    # A table of square cells: 10 mm on paper.
    cell = 10 * mm
    cols, rows = 17, 6
    x0 = left
    for i in range(rows + 1):
        draw.line((x0, y + i * cell, x0 + cols * cell, y + i * cell), fill=ink, width=2 if i in (0, rows) else 1)
    for j in range(cols + 1):
        draw.line((x0 + j * cell, y, x0 + j * cell, y + rows * cell), fill=ink, width=2 if j in (0, cols) else 1)
    for i in range(rows):
        for j in range(cols):
            if (i + j) % 5 == 0:
                draw.rectangle((x0 + j * cell + 3, y + i * cell + 3, x0 + (j + 1) * cell - 3, y + (i + 1) * cell - 3), fill=(11, 114, 133))
    y += rows * cell + 12 * mm

    # Ruled lines to the foot of the page.
    while y < h - 26 * mm:
        draw.line((left, y, right, y), fill=(170, 190, 210), width=2)
        y += 8 * mm
    draw.text((left, h - 16 * mm), 'Corner Cropper sample · synthetic photo, made by scripts/make-sample.py', font=mono, fill=faint)
    return np.asarray(page, dtype=np.float32) / 255


def height(a: np.ndarray) -> np.ndarray:
    """The page's height above the desk at `a`, a share (0..1) of its flat width across the desk."""
    return LIFT * 4 * a * (1 - a) * (1 + LEAN * (1 - 2 * a)) / (1 + LEAN / 4)


def slope(a: np.ndarray, flat_width: float) -> np.ndarray:
    """d(height)/dx at `a`, per millimetre across the desk."""
    eps = 1e-4
    return (height(np.clip(a + eps, 0, 1)) - height(np.clip(a - eps, 0, 1))) / (2 * eps * flat_width)


def flatten_profile():
    """The page's flat width across the desk, and a table from desk position to distance along the page."""
    # The page keeps its length: find the desk width whose curve is PAGE_W long.
    a = np.linspace(0, 1, 4001)
    flat = PAGE_W
    for _ in range(30):
        x = a * flat
        z = height(a)
        length = np.sum(np.hypot(np.diff(x), np.diff(z)))
        flat *= PAGE_W / length
    x, z = a * flat, height(a)
    along = np.concatenate([[0], np.cumsum(np.hypot(np.diff(x), np.diff(z)))])
    return flat, a, along


def bilinear(image: np.ndarray, u: np.ndarray, v: np.ndarray) -> np.ndarray:
    """Sample `image` (h, w, 3) at pixel positions u (across) and v (down)."""
    h, w = image.shape[:2]
    u = np.clip(u, 0, w - 1.001)
    v = np.clip(v, 0, h - 1.001)
    u0, v0 = np.floor(u).astype(np.int32), np.floor(v).astype(np.int32)
    fu, fv = (u - u0)[..., None], (v - v0)[..., None]
    top = image[v0, u0] * (1 - fu) + image[v0, u0 + 1] * fu
    bottom = image[v0 + 1, u0] * (1 - fu) + image[v0 + 1, u0 + 1] * fu
    return top * (1 - fv) + bottom * fv


def look_at(eye, target, roll_degrees):
    forward = target - eye
    forward /= np.linalg.norm(forward)
    right = np.cross(np.array([0.0, 0.0, 1.0]), forward)
    right /= np.linalg.norm(right)
    down = np.cross(right, forward)
    roll = np.radians(roll_degrees)
    right, down = right * np.cos(roll) + down * np.sin(roll), down * np.cos(roll) - right * np.sin(roll)
    return forward, right, down


def camera():
    """World: x across the desk (the page's width), y down the page, z up; the page is centred on the origin.
    Returns the eye, its forward, right and down directions, and the focal length in supersampled pixels."""
    eye = np.array([30.0, 285.0, 330.0])
    forward, right, down = look_at(eye, np.array([6.0, 22.0, 0.0]), roll_degrees=-6)
    return eye, forward, right, down, 0.95 * PHOTO_W * SUPERSAMPLE


def landmarks():
    """Where points of the page land in the photo, in photo pixels."""
    flat_w, profile_a, profile_along = flatten_profile()
    eye, forward, right, down, focal = camera()

    def project(along_mm, down_mm):
        a = np.interp(along_mm, profile_along, profile_a)
        point = np.array([a * flat_w - flat_w / 2, down_mm - PAGE_H / 2, height(np.array(a))])
        rel = point - eye
        depth = rel @ forward
        x = (rel @ right) / depth * focal + PHOTO_W * SUPERSAMPLE / 2
        y = (rel @ down) / depth * focal + PHOTO_H * SUPERSAMPLE / 2
        return {'x': round(float(x) / SUPERSAMPLE, 1), 'y': round(float(y) / SUPERSAMPLE, 1)}

    w, h = PAGE_W, PAGE_H
    return {
        'corners': {'tl': project(0, 0), 'tr': project(w, 0), 'br': project(w, h), 'bl': project(0, h)},
        'edges': {
            'top': [project(w / 3, 0), project(2 * w / 3, 0)],
            'bottom': [project(w / 3, h), project(2 * w / 3, h)],
            'left': [project(0, h / 3), project(0, 2 * h / 3)],
            'right': [project(w, h / 3), project(w, 2 * h / 3)],
        },
        'page': {'width': w, 'height': h},
    }


def main():
    if '--landmarks' in sys.argv:
        print(json.dumps(landmarks(), indent=2))
        return
    page = draw_page()
    flat_w, profile_a, profile_along = flatten_profile()
    rng = np.random.default_rng(7)

    eye, forward, right, down, focal = camera()
    width, height_px = PHOTO_W * SUPERSAMPLE, PHOTO_H * SUPERSAMPLE
    light = np.array([-0.35, -0.45, 0.82])
    light /= np.linalg.norm(light)

    photo = np.empty((height_px, width, 3), dtype=np.float32)
    columns = np.arange(width, dtype=np.float32) - width / 2 + 0.5
    for start in range(0, height_px, 256):
        rows = np.arange(start, min(start + 256, height_px), dtype=np.float32) - height_px / 2 + 0.5
        px, py = np.meshgrid(columns, rows)
        d = forward * focal + right * px[..., None] + down * py[..., None]
        dx, dy, dz = d[..., 0], d[..., 1], d[..., 2]

        # Where the ray meets the desk, then Newton's method onto the page's raised surface.
        t_desk = -eye[2] / dz
        t = t_desk.copy()
        for _ in range(12):
            x = eye[0] + t * dx
            a = np.clip((x + flat_w / 2) / flat_w, 0, 1)
            g = eye[2] + t * dz - height(a)
            dg = dz - slope(a, flat_w) * dx
            t = t - g / dg
        x = eye[0] + t * dx
        y = eye[1] + t * dy
        a = (x + flat_w / 2) / flat_w
        on_page = (a >= 0) & (a <= 1) & (y >= -PAGE_H / 2) & (y <= PAGE_H / 2)

        # The page: sample the flat drawing at the distance along its surface, and shade it by its tilt.
        along = np.interp(np.clip(a, 0, 1), profile_a, profile_along)
        colour = bilinear(page, along * PX_PER_MM, (y + PAGE_H / 2) * PX_PER_MM)
        s = slope(np.clip(a, 0, 1), flat_w)
        normal_z = 1 / np.sqrt(1 + s * s)
        lit = (-s * light[0] + light[2]) * normal_z
        colour *= (0.62 + 0.42 * lit)[..., None]

        # The desk: dark grey with a grain, and the page's soft shadow, cast toward the bottom right.
        xd, yd = eye[0] + t_desk * dx, eye[1] + t_desk * dy
        grain = 0.5 + 0.5 * np.sin(yd * 0.21 + np.sin(xd * 0.013) * 6) * np.sin(yd * 0.037 + xd * 0.002)
        desk = np.stack([0.30 + 0.05 * grain, 0.27 + 0.04 * grain, 0.24 + 0.03 * grain], axis=-1)
        sx, sy = xd - 7, yd - 9
        gap_x = np.maximum(np.abs(sx) - flat_w / 2, 0)
        gap_y = np.maximum(np.abs(sy) - PAGE_H / 2, 0)
        shadow = np.exp(-np.hypot(gap_x, gap_y) / 9)
        desk *= (1 - 0.55 * shadow)[..., None]

        block = np.where(on_page[..., None], colour, desk)
        # A little falloff toward the corners, as from a phone's lens.
        r2 = (px / width) ** 2 + (py / height_px) ** 2
        block *= (1 - 0.35 * r2)[..., None]
        photo[start:start + len(rows)] = block

    photo = photo.reshape(PHOTO_H, SUPERSAMPLE, PHOTO_W, SUPERSAMPLE, 3).mean(axis=(1, 3))
    photo += rng.normal(0, 0.008, photo.shape).astype(np.float32)
    Image.fromarray((np.clip(photo, 0, 1) * 255 + 0.5).astype(np.uint8)).save(OUT, quality=88, optimize=True, progressive=True)
    print(f'wrote {OUT} ({OUT.stat().st_size // 1024} KB)')


if __name__ == '__main__':
    main()
