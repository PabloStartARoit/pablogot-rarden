"""Export pixel-art spritesheet, 3 scrolling stage maps, title graphics, and BGM for PABLOGOT RARDEN."""
from __future__ import annotations

import json
import math
import os
import random
import shutil
import subprocess
import sys
from math import atan2, cos, pi, sin, sqrt, tau
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

REF_ROOT = Path(r"F:\CodexData\ChatGPT-projects\三维建模渲染\RIOT_IV_Arcade")
OUT_DIR = Path(__file__).resolve().parent.parent / "public" / "assets"
OUT_DIR.mkdir(parents=True, exist_ok=True)


def rgb(v):
    if isinstance(v, str):
        return tuple(bytes.fromhex(v))
    return v


def pal(v: str):
    return [rgb(t) for t in v.split()]


ink, blue, iron, gray, silver, high, cream = pal("10121d 1e2935 3f5163 73888d adb8ac dee3cb fffdd7")
red = pal("360d1c 680f25 a21e25 e82b19 ff6530 ffa050 fff19c")
teal = pal("10202d 0c3948 10536a 048895 36c2c2 83e4da d6ffeb")
slate = pal("111421 282435 413b4b 686172 98919a cbbfb0 f8eec7")
ochre = pal("381924 6c3e2b 996033 bd8b42 ebb24e fadc75 ffffac")
olive = pal("1d241f 2f382c 454d35 6e7345 9e9858 c7bf75 efe0a0")
deep = pal("030914 0c1732 25395a 395880 6386a1 95b7c7 d8eff2")
sea = pal("103448 15516a 19687b 237c87 509a98 92c8bb d8e3b9")
crimson = pal("200814 481020 7a1828 b42432 e4423b ff7858 ffc89c")

fb: Image.Image | None = None
d: ImageDraw.ImageDraw | None = None


def bind(m: Image.Image):
    global d, fb
    fb = m
    d = ImageDraw.Draw(m)


def line(pts, col, w=1):
    d.line([(round(x), round(y)) for x, y in pts], fill=rgb(col), width=w)


def seg(x, y, a, b, c, w=1):
    line([(x, y), (a, b)], c, w)


def px(x, y, c):
    d.point((round(x), round(y)), rgb(c))


def rect(x, y, w, h, c):
    if w < 1 or h < 1:
        return
    d.rectangle((round(x), round(y), round(x) + round(w) - 1, round(y) + round(h) - 1), rgb(c))


def oval(x, y, rx, ry, c):
    d.ellipse((round(x) - rx, round(y) - ry, round(x) + rx, round(y) + ry), rgb(c))


def disk(x, y, r, c):
    oval(x, y, r, r, c)


def poly(pts, c):
    d.polygon([(round(x), round(y)) for x, y in pts], rgb(c))


def face(x, y, w, h, p, k=3):
    rect(x, y, w, h, p[0])
    rect(x, y, w - 1, h - 1, p[min(6, k + 1)])
    rect(x + 1, y + 1, w - 2, h - 2, p[max(1, k - 2)])
    rect(x + 1, y + 1, w - 3, h - 3, p[k])


def _cubic_pts(p0, p1, p2, p3, steps=18):
    pts = []
    for i in range(1, steps + 1):
        t = i / steps
        u = 1.0 - t
        x = (u ** 3) * p0[0] + 3 * (u ** 2) * t * p1[0] + 3 * u * (t ** 2) * p2[0] + (t ** 3) * p3[0]
        y = (u ** 3) * p0[1] + 3 * (u ** 2) * t * p1[1] + 3 * u * (t ** 2) * p2[1] + (t ** 3) * p3[1]
        pts.append((x, y))
    return pts


def trefoil_mask(w: int, h: int, pad: int = 1, snap_stripes: bool = True) -> np.ndarray:
    """Rasterize exact 8-path official Adidas Originals Trefoil (viewBox 2 0 282 198)."""
    iw = max(4, w - 2 * pad)
    ih = max(4, h - 2 * pad)
    SS = 8
    hi_im = Image.new("L", (w * SS, h * SS), 0)
    hi_d = ImageDraw.Draw(hi_im)

    def mp(x: float, y: float):
        return ((pad + (x - 2.0) / 282.0 * iw) * SS, (pad + y / 198.0 * ih) * SS)

    def poly_from(segs):
        pts = [segs[0]]
        cur = segs[0]
        for s in segs[1:]:
            if len(s) == 2:
                pts.append(s)
                cur = s
            else:
                pts.extend(_cubic_pts(cur, s[0], s[1], s[2]))
                cur = s[2]
        hi_d.polygon([mp(x, y) for x, y in pts], fill=255)

    # 1. Bar 1
    poly_from([(262.9, 128.7), ((261.1, 132.2), (258.0, 136.9), (255.2, 139.8)), (30.0, 139.8), ((28.2, 137.6), (24.2, 132.5), (22.6, 128.7))])
    # 2. Bar 2
    poly_from([(246.1, 151.2), (39.3, 151.2), ((42.6, 155.2), (46.1, 158.7), (49.9, 161.3)), (234.5, 161.3), ((239.2, 158.7), (243.4, 155.2), (246.1, 151.2))])
    # 3. Bottom-right tip
    poly_from([(220.6, 172.0), (163.8, 172.0), ((162.2, 181.0), (162.2, 189.4), (162.2, 195.4)), ((178.8, 194.3), (200.6, 186.8), (220.6, 172.0))])
    # 4. Right leaf top
    poly_from([(284.0, 55.3), ((258.1, 56.9), (220.9, 74.3), (196.8, 102.6)), ((192.4, 107.7), (188.4, 112.7), (185.3, 118.1)), (268.4, 118.1), ((279.8, 95.7), (285.6, 73.4), (284.0, 55.3))])
    # 5. Bottom-left tip
    poly_from([(122.8, 195.4), ((123.1, 189.5), (123.1, 181.1), (121.9, 172.0)), (64.7, 172.0), ((85.1, 186.8), (106.9, 194.3), (122.8, 195.4))])
    # 6. Bottom-center V-tip
    poly_from([(142.7, 197.2), ((148.7, 191.0), (154.9, 182.6), (160.4, 172.0)), (124.8, 172.0), ((130.8, 182.6), (136.3, 191.0), (142.7, 197.2))])
    # 7. Left leaf top
    poly_from([(100.3, 118.0), ((97.2, 112.7), (93.0, 107.6), (88.8, 102.5)), ((64.7, 74.3), (27.3, 56.8), (2.0, 55.3)), ((0.2, 73.4), (5.9, 95.7), (17.0, 118.0))])
    # 8. Center leaf top
    poly_from([(178.8, 118.0), ((179.3, 111.6), (179.9, 105.4), (179.9, 98.1)), ((179.9, 58.7), (162.2, 18.1), (142.8, 0.0)), ((123.2, 18.1), (105.9, 58.7), (105.9, 98.1)), ((105.9, 105.4), (105.9, 111.6), (107.0, 118.0))])

    lo_im = hi_im.resize((w, h), Image.Resampling.BOX)
    mask = np.asarray(lo_im) >= (88 if ih <= 22 else 110)

    return mask


def render_trefoil_rgba(
    w: int,
    h: int,
    palette_4: list,
    sheen_phase: float = -1.0,
    outline: bool = True,
    snap_stripes: bool = True,
) -> Image.Image:
    """Render richly shaded pixel-art Trefoil with 1px ink outline, upper-left highlight & lower-right bevel."""
    pad = 1 if outline else 0
    mask = trefoil_mask(w, h, pad=pad, snap_stripes=snap_stripes)
    arr = np.zeros((h, w, 4), dtype="u1")

    # Directional neighbor checks
    up = np.zeros_like(mask)
    up[1:, :] = mask[:-1, :]
    down = np.zeros_like(mask)
    down[:-1, :] = mask[1:, :]
    left = np.zeros_like(mask)
    left[:, 1:] = mask[:, :-1]
    right = np.zeros_like(mask)
    right[:, :-1] = mask[:, 1:]

    if outline:
        # 4-connected ink border
        border = (~mask) & (up | down | left | right)
        arr[border] = (*ink, 255)

    # Base mid-tone fill
    arr[mask] = (*rgb(palette_4[1]), 255)
    # Lower-right shadow bevel
    bevel_dark = mask & ((~down) | (~right))
    arr[bevel_dark] = (*rgb(palette_4[0]), 255)
    # Upper-left specular highlight rim
    bevel_light = mask & ((~up) | (~left))
    arr[bevel_light] = (*rgb(palette_4[2]), 255)
    # Topmost crisp glint
    glint = mask & (~up) & (~left)
    arr[glint] = (*rgb(palette_4[3]), 255)

    # Optional diagonal sheen band across frames
    if sheen_phase >= 0.0:
        yy, xx = np.indices((h, w), dtype="f")
        band_pos = -0.2 + sheen_phase * 1.4
        diag = (xx / w * 0.7 + yy / h * 0.3)
        band = mask & (np.abs(diag - band_pos) < 0.11)
        arr[band] = (*rgb(palette_4[2]), 255)
        core_band = mask & (np.abs(diag - band_pos) < 0.045)
        arr[core_band] = (*rgb(palette_4[3]), 255)

    return Image.fromarray(arr, mode="RGBA")


def load_clean_pill_logo(fname: str) -> Image.Image:
    """Load PMI.png / SU.png, remove any opaque black exterior around the white stadium pill, keep interior ink solid."""
    src_p = REF_ROOT / "05_edit/v07/media" / fname
    im = Image.open(src_p).convert("RGBA")
    arr = np.array(im)
    h, w = arr.shape[:2]
    if arr[0, 0, 3] > 20 and arr[0, 0, 0] < 40:
        dark = (arr[:, :, 0] < 55) & (arr[:, :, 1] < 55) & (arr[:, :, 2] < 55)
        visited = np.zeros((h, w), dtype=bool)
        stack = [(0, 0), (0, w - 1), (h - 1, 0), (h - 1, w - 1)]
        while stack:
            cy, cx = stack.pop()
            if cy < 0 or cy >= h or cx < 0 or cx >= w or visited[cy, cx] or not dark[cy, cx]:
                continue
            visited[cy, cx] = True
            stack.extend([(cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)])
        arr[visited, 3] = 0
    return Image.fromarray(arr, mode="RGBA")


def stamp_brand_logo(map_im: Image.Image, logo_rgba: Image.Image, cx: int, cy: int, target_w: int, draw_pad: bool = True):
    """Stamp weathered tactical PMI / S/U stadium-pill emblem onto ground/deck/runway maps."""
    target_h = max(10, round(target_w * logo_rgba.height / logo_rgba.width))
    if draw_pad:
        bind(map_im)
        pw = target_w + 10
        ph = target_h + 10
        x0 = cx - pw // 2
        y0 = cy - ph // 2
        face(x0, y0, pw, ph, slate, 2)
        face(x0 + 2, y0 + 2, pw - 4, ph - 4, slate, 3)
        for dx in (2, pw - 4):
            for dy in (2, ph - 4):
                rect(x0 + dx, y0 + dy, 2, 2, ochre[5])
    scaled = logo_rgba.resize((target_w, target_h), Image.Resampling.LANCZOS)
    arr = np.array(scaled)
    alpha = arr[:, :, 3] > 100
    bright = (arr[:, :, 0].astype("i4") + arr[:, :, 1] + arr[:, :, 2]) > 360
    out = np.zeros_like(arr)
    out[alpha & bright] = (230, 234, 214, 255)
    out[alpha & (~bright)] = (*ink, 255)
    st = Image.fromarray(out, mode="RGBA")
    map_im.paste(st, (cx - target_w // 2, cy - target_h // 2), st)
    bind(map_im)


def stamp_map_trefoil(im: Image.Image, cx: int, cy: int, w: int, h: int, fill_col, shadow_col=None):
    """Stamp weathered stencil Trefoil onto an opaque ground/runway map."""
    mask = trefoil_mask(w, h, pad=0, snap_stripes=False)
    arr = np.array(im)
    x0 = cx - w // 2
    y0 = cy - h // 2
    mh, mw = arr.shape[:2]
    ys, xs = np.where(mask)
    if shadow_col is not None:
        sc = np.array(rgb(shadow_col), dtype="u1")
        sx = np.clip(x0 + xs + 2, 0, mw - 1)
        sy = np.clip(y0 + ys + 2, 0, mh - 1)
        arr[sy, sx] = sc
    fc = np.array(rgb(fill_col), dtype="u1")
    fx = np.clip(x0 + xs, 0, mw - 1)
    fy = np.clip(y0 + ys, 0, mh - 1)
    arr[fy, fx] = fc
    im.paste(Image.fromarray(arr, mode=im.mode))
    bind(im)


chars = {
    "A": "0e11111f111111", "B": "1e11111e11111e", "C": "0e11101010110e", "D": "1e11111111111e",
    "E": "1f10101e10101f", "F": "1f10101e101010", "G": "0e11101711110e", "H": "1111111f111111",
    "I": "0e04040404040e", "J": "0702020212120c", "K": "11121418141211", "L": "1010101010101f",
    "M": "111b1515111111", "N": "11191915131311", "O": "0e11111111110e", "P": "1e11111e101010",
    "Q": "0e11111115120d", "R": "1e11111e141211", "S": "0f10100e01011e", "T": "1f040404040404",
    "U": "1111111111110e", "V": "111111110a0a04", "W": "1111111515150a", "X": "11110a040a1111",
    "Y": "11110a04040404", "Z": "1f01020408101f", "0": "0e11131519110e", "1": "040c040404040e",
    "2": "0e11010204081f", "3": "1e01010e01011e", "4": "02060a121f0202", "5": "1f10101e01011e",
    "6": "0e10101e11110e", "7": "1f010204080808", "8": "0e11110e11110e", "9": "0e11110f01010e",
    "+": "0004041f040400", "-": "0000001f000000", "?": "0e110102040004", "/": "01010204081010",
    ":": "00040000000400", "!": "04040404040004", ".": "00000000000c0c", " ": "00000000000000",
    "*": "00150e1f0e1500", ">": "10080402040810", "<": "01020408040201", "=": "00001f001f0000",
}


def type5(x, y, t, c, bg=ink, s=1, anchor="l", spacing=1, italic=False, bold=0):
    if anchor == "c":
        x -= int(((5 + spacing) * len(t) - spacing) * s / 2)
    if anchor == "r":
        x -= int(((5 + spacing) * len(t) - spacing) * s)
    passes = [(s, s, True), (0, s, True), (0, 0, False)] if bg else [(0, 0, False)]
    for dx, dy, shadow in passes:
        for i, a in enumerate(t):
            if a == " ":
                continue
            for j, b in enumerate(bytes.fromhex(chars[a])):
                for k in range(5):
                    if b & (16 >> k):
                        col = bg if shadow else (c[min(j, len(c) - 1)] if isinstance(c, list) else c)
                        rect(
                            x + dx + ((5 + spacing) * i + k) * s + ((6 - j) * s // 3 if italic else 0),
                            y + dy + j * s,
                            s + bold,
                            s,
                            col,
                        )


def sprite(w, h):
    im = Image.new("RGBA", (w, h))
    bind(im)
    return im


def falcon(bank, flame):
    im = sprite(49, 51)
    cx, cy = 24, 23

    def p(x, y):
        return round(cx + x * (1 - 0.19 * abs(bank)) - bank * 1.1 - y * 0.045 * bank), round(
            cy + y + bank * x * 0.12
        )

    def loc(v, c):
        poly([p(*a) for a in v], c)

    def path(v, c):
        line([p(*a) for a in v], c)

    def pair(v, c):
        loc([(x * s, y) for x, y in v], c)

    for s in (-1, 1):
        l = 8 + int(2 * sin(flame * 2.3 + s * 0.84))
        pair([(3, 9), (7, 9), (5, 11 + l)], "1f70de")
        pair([(3, 9), (6, 9), (5, 9 + l)], "26dfef")
        path([(s * 5, 10), (s * 5, 13 + l * 0.28)], cream)
        pair([(1, -9), (4, -6), (6, -3), (17, 6), (17, 9), (7, 7), (11, 11), (11, 13), (3, 11), (0, 7)], ink)
        pair([(2, -7), (5, -3), (16, 6), (16, 8), (10, 6), (6, 5), (3, 7)], deep[3] if bank * s < 1 else deep[2])
        pair([(6, -2), (16, 6), (8, 4), (5, 2)], deep[4])
        path([(s * 6, -2), (s * 16, 6)], high)
        for j in (0, 2):
            path([((10 + j) * s, 3 + j * 0.63), ((9 + j) * s, 4 + j * 0.63)], cream)
        # Originals Three-Stripes wing livery + royal blue accent
        for st in range(3):
            ox_s = (7 + st * 3) * s
            oy_s = 0 + st * 1.4
            path([(ox_s, oy_s), (ox_s - 2 * s, oy_s + 3.2)], cream)
        path([(s * 15, 6), (s * 16, 7)], "1464dc")
        pair([(3, 6), (7, 7), (10, 11), (5, 10)], deep[4])
        pair([(4, 6), (6, 6), (9, 11), (6, 10)], red[3])
        path([(4 * s, 6), (7 * s, 10)], red[5])
        pair([(2, -7), (5, -5), (7, 9), (6, 10), (3, 10)], ink)
        pair([(2, -6), (4, -4), (6, 7), (4, 8)], silver)
        path([(s * 4, -4), (s * 5, 4)], deep[4])
        path([(s * 3, -4), (s * 4, 6)], deep[5])
        path([(s * 4, 10), (s * 6, 10)], teal[5])
        path([(s * 4, 9), (s * 6, 9)], blue)
        path([(s * 4, -3), (s * 4, -1)], ink)

    loc([(0, -17), (-2, -10), (-3, 2), (-2, 10), (0, 13), (2, 10), (3, 2), (2, -10)], ink)
    loc([(0, -15), (-1, -8), (-2, 2), (0, 11), (2, 3), (1, -8)], deep[4])
    path([(0, -14), (-1, -4), (-1, 4), (0, 9)], cream)
    path([(0, -15), (0, -11)], red[4])
    path([(1, -7), (1, 6)], deep[2])
    loc([(0, -10), (-2, -5), (0, 0), (1, -3)], ink)
    path([(0, -8), (-1, -4), (0, -2)], teal[4])
    px(*p(0, -7), cream)
    path([(-1, 3), (0, 8)], red[3])
    path([(1, 2), (0, 4)], red[5])
    return im


def manta(b, palette):
    im = sprite(37, 29)
    for s in [-1, 1]:
        def P(q):
            return [(18 + s * x * (1 - abs(b) * 0.16), 13 + y + x * s * b * 0.19) for x, y in q]

        def fill(q, c):
            poly(P(q), c)

        def ray(q, c):
            line(P(q), c)

        fill([(1, -6), (5, -8), (7, -4), (13, -1), (16, -6), (15, 3), (12, 5), (6, 4), (3, 8), (0, 6)], ink)
        fill([(2, -4), (5, -6), (6, -2), (13, 0), (15, -3), (14, 3), (12, 4), (6, 3), (2, 6)], palette[2])
        fill([(4, -5), (6, -3), (13, 0), (15, -2), (13, 2), (6, 1)], palette[4])
        ray([(5, -5), (8, -2), (13, 0)], palette[5])
        ray([(12, 3), (14, 2), (15, -2)], palette[1])
        ray([(7, 0), (13, 2)], red[2])
        ray([(4, -6), (6, 0), (4, 6)], deep[1])
        ray([(4, -4), (5, 0), (4, 4)], slate[5])
        ray([(4, 4), (3, 7)], red[4])
        ray([(4, -7), (5, -9)], red[4])
    disk(18, 14, 5, ink)
    disk(18, 14, 4, palette[3])
    disk(18, 14, 3, red[1])
    disk(18, 15, 2, red[3])
    disk(17, 14, 1, red[5])
    px(17, 13, cream)
    px(20, 15, red[4])
    return im


def gunship(frame_idx, palette):
    im = sprite(57, 45)
    ox, oy = 28, 22
    for s in (-1, 1):
        def P(q):
            return [(ox + s * x, oy + y) for x, y in q]
        poly(P([(0, -16), (9, -14), (16, -6), (26, -10), (26, 6), (17, 11), (10, 16), (0, 18)]), ink)
        poly(P([(2, -13), (8, -11), (15, -4), (24, -8), (24, 5), (16, 9), (9, 14), (0, 15)]), palette[2])
        poly(P([(5, -9), (13, -3), (22, -6), (22, 3), (14, 6), (7, 10)]), palette[4])
        line(P([(3, -12), (14, -4), (24, -7)]), palette[5])
        face(ox + s * 11 - 2, oy - 7, 5, 13, slate, 3)
        rect(ox + s * 11 - 1, oy + 7, 3, 2 + (frame_idx % 2), teal[4])
    disk(ox, oy, 7, ink)
    disk(ox, oy, 6, palette[3])
    disk(ox, oy + 1, 4, red[2])
    disk(ox, oy + 1, 2, red[5])
    px(ox - 1, oy, cream)
    return im


def truck(a, kind):
    im = sprite(43, 45)
    x, y = 21, 22
    p = olive if kind else slate
    for k in (-1, 1):
        face(x + k * 9 - 2, y - 12, 6, 25, slate, 2)
        for j in range(-11, 12, 3):
            rect(x + k * 9 - 2, y + j, 5, 1, slate[4])
    face(x - 8, y - 14, 17, 28, p, 3)
    face(x - 6, y - 12, 13, 23, p, 4)
    for i in range(3):
        rect(x - 3, y + 7 + i * 2, 7, 1, p[1])
    disk(x, y - 1, 8, p[0])
    disk(x, y - 2, 7, p[4])
    disk(x, y - 1, 6, p[2])
    disk(x - 1, y - 2, 5, p[3])
    rect(x + 1, y - 5, 2, 3, p[6])
    rect(x - 3, y - 4, 2, 2, red[3])
    for l, w, c in ((1, 4, ink), (2, 2, p[5]), (9, 2, p[0])):
        seg(x + l * cos(a), y + l * sin(a), x + 16 * cos(a), y + 16 * sin(a), c, w)
    return im


def turret(a):
    im = sprite(35, 35)
    x, y = 17, 17
    face(x - 10, y - 10, 20, 20, slate, 2)
    for dx in (-7, 5):
        for dy in (-7, 5):
            rect(x + dx, y + dy, 2, 2, ochre[4])
    disk(x, y, 7, ink)
    disk(x, y, 6, deep[3])
    disk(x - 1, y - 1, 4, deep[4])
    px(x - 2, y - 2, cream)
    for off in (-2.2, 2.2):
        nx = -sin(a) * off
        ny = cos(a) * off
        seg(x + nx + 2 * cos(a), y + ny + 2 * sin(a), x + nx + 13 * cos(a), y + ny + 13 * sin(a), ink, 3)
        seg(x + nx + 3 * cos(a), y + ny + 3 * sin(a), x + nx + 12 * cos(a), y + ny + 12 * sin(a), silver, 1)
    return im


def cruiser(phase):
    im = sprite(123, 87)
    ox, oy = 61, 41
    for s in (-1, 1):
        def P(q):
            return [(ox + s * x, oy + y) for x, y in q]

        def fill(q, c):
            poly(P(q), c)

        def ray(q, c, w=1):
            line(P(q), c, w)

        fill([(0, -27), (14, -25), (25, -18), (38, -15), (50, -21), (59, -31), (56, -4), (53, 2), (36, 7), (32, 28), (27, 30), (18, 17), (5, 21), (0, 26)], ink)
        fill([(8, -22), (23, -16), (39, -13), (51, -20), (57, -27), (54, -5), (51, 1), (26, 6), (17, 10), (0, 17)], deep[3])
        for j in range(5):
            a = j * 4
            fill([(34 + a, -10 - j), (37 + a, -11 - j * 2), (36 + a, 5 - j), (33 + a, 4 - j)], deep[1])
            ray([(34 + a, -10 - j), (36 + a, -10 - j * 2), (34 + a, 3 - j)], slate[4])
            ray([(33 + a, 3 - j), (34 + a, 2 - j)], red[4])
        ray([(12, -22), (24, -16), (39, -13), (51, -20), (57, -26)], high)
        ray([(42, -8), (50, -11), (55, -19)], red[3], 2)
        fill([(12, -19), (18, -23), (31, -17), (35, -4), (33, 15), (29, 27), (27, 27), (19, 10), (12, 9)], ink)
        fill([(15, -17), (18, -21), (30, -15), (33, -4), (30, 15), (28, 23), (19, 8), (14, 7)], slate[3])
        fill([(17, -11), (22, -20), (31, -14), (24, -10), (23, 6), (19, 9)], deep[4])
        ray([(17, -11), (22, -20), (30, -15)], slate[5])
        ray([(18, -8), (27, 11), (30, 0)], ink, 2)
        for j in range(3):
            x = ox + s * (18 + j * 5)
            face(x - 2, oy + 5 + j * 3, 5, 14, deep, 3)
            rect(x - 1, oy + 6 + j * 3, 2, 9, slate[5])
            rect(x - 2, oy + 15 + j * 3, 4, 2, red[3])
            px(x, oy + 16 + j * 3, red[6])
            face(x - 2, oy - 23 - j, 5, 6, slate, 3)
            rect(x - 1, oy - 22 - j, 2, 1, red[3])
        for j in range(5):
            ray([(26, -8 + j * 2), (31, -10 + j * 2)], deep[1])
        for j in range(12):
            x, y = P([(30 + 2 * j, 4 - j * 0.31)])[0]
            px(x, y, red[5] if j % 4 == 0 else deep[5])

    disk(ox, oy, 18, ink)
    disk(ox, oy, 17, deep[5])
    disk(ox, oy + 1, 16, deep[2])
    disk(ox, oy + 1, 13, red[3])
    disk(ox, oy + 1, 12, red[0])
    for j in range(12):
        a = j * pi / 6 + phase
        poly([(ox + r * cos(a + ang), oy + 1 + r * sin(a + ang)) for r, ang in [(16, 0), (16, 0.38), (9, 0.04), (9, -0.3)]], deep[4 if j % 3 else 3])
        seg(ox + 16 * cos(a), oy + 16 * sin(a), ox + 10 * cos(a - 0.3), oy + 10 * sin(a - 0.3), deep[5])
    disk(ox, oy + 1, 9, ink)
    disk(ox, oy + 1, 8, red[2])
    disk(ox, oy + 2, 6, red[3])
    disk(ox - 1, oy, 4, red[5])
    disk(ox - 2, oy - 1, 2, cream)
    for j in range(5):
        a = phase + j * tau / 5
        oval(ox + 11 * cos(a), oy + 11 * sin(a), 1, 1, red[6])
    return im


def carrier(phase):
    im = sprite(135, 95)
    ox, oy = 67, 45
    for s in (-1, 1):
        def P(q):
            return [(ox + s * x, oy + y) for x, y in q]
        poly(P([(0, -32), (18, -30), (35, -18), (58, -22), (64, -10), (61, 14), (44, 24), (22, 18), (12, 32), (0, 34)]), ink)
        poly(P([(0, -29), (16, -27), (33, -15), (55, -19), (60, -9), (57, 12), (41, 21), (20, 15), (10, 29), (0, 31)]), crimson[2])
        poly(P([(6, -23), (28, -12), (51, -15), (55, -6), (52, 9), (38, 17), (18, 11)]), slate[3])
        line(P([(8, -23), (30, -12), (52, -15)]), high)
        face(ox + s * 36 - 9, oy - 10, 18, 26, slate, 3)
        rect(ox + s * 36 - 4, oy + 14, 8, 5, ochre[5])
        face(ox + s * 20 - 6, oy - 24, 12, 18, crimson, 3)
        disk(ox + s * 36, oy + 2, 5, ink)
        disk(ox + s * 36, oy + 2, 4, ochre[5] if int(phase * 4) % 2 == 0 else red[4])
    disk(ox, oy, 19, ink)
    disk(ox, oy, 17, ochre[2])
    disk(ox, oy, 13, red[3])
    for j in range(8):
        a = phase + j * pi / 4
        seg(ox + 7 * cos(a), oy + 7 * sin(a), ox + 15 * cos(a), oy + 15 * sin(a), ochre[5], 2)
    disk(ox, oy, 7, ink)
    disk(ox, oy, 5, ochre[5])
    disk(ox - 1, oy - 1, 2, cream)
    return im


def citadel(phase):
    im = sprite(155, 105)
    ox, oy = 77, 50
    for s in (-1, 1):
        def P(q):
            return [(ox + s * x, oy + y) for x, y in q]
        poly(P([(0, -38), (24, -36), (45, -24), (70, -28), (74, -4), (66, 20), (42, 32), (18, 26), (10, 38), (0, 40)]), ink)
        poly(P([(0, -35), (22, -33), (42, -21), (66, -24), (70, -4), (62, 17), (39, 28), (16, 23), (8, 34), (0, 36)]), deep[2])
        poly(P([(8, -28), (36, -18), (60, -20), (63, -4), (56, 14), (34, 22), (14, 18)]), slate[3])
        line(P([(8, -28), (36, -18), (61, -20)]), cream)
        face(ox + s * 46 - 12, oy - 14, 24, 32, deep, 3)
        face(ox + s * 46 - 8, oy - 10, 16, 22, slate, 4)
        disk(ox + s * 46, oy + 2, 7, ink)
        disk(ox + s * 46, oy + 2, 5, teal[4])
        px(ox + s * 46 - 1, oy + 1, cream)
        for j in range(3):
            rect(ox + s * (22 + j * 7) - 2, oy + 22, 4, 8, ochre[5] if (j + int(phase * 3)) % 2 == 0 else red[4])
    disk(ox, oy, 22, ink)
    disk(ox, oy, 20, slate[2])
    disk(ox, oy, 16, teal[1])
    for j in range(12):
        a = phase * 1.5 + j * pi / 6
        seg(ox + 9 * cos(a), oy + 9 * sin(a), ox + 17 * cos(a), oy + 17 * sin(a), teal[4], 2)
    disk(ox, oy, 9, ink)
    disk(ox, oy, 7, teal[5])
    disk(ox - 1, oy - 1, 3, cream)
    return im


def fireball(size, seed, age):
    A = size * 2 + 8
    im = sprite(A, A)
    g = random.Random(seed)
    t = age
    if t < 0 or t > 1:
        return im
    x0 = y0 = A // 2
    weight = sin(t * pi) ** 0.67
    for i in range(11):
        a = i * 2.3999 + seed * 0.5
        r = size * (0.11 + 0.73 * t ** 0.8) * g.uniform(0.41, 0.97)
        x = round(x0 + cos(a) * r)
        y = round(y0 + sin(a) * r - size * t * 0.12)
        scale_v = max(1, int(weight * size * g.uniform(0.22, 0.58)))
        colors = (
            pal("371824 7c2122 b82d17 e9590d fea10b ffe949 fffeb3")
            if t < 0.52 + g.uniform(-0.18, 0.20)
            else pal("241829 372533 533443 76505a a65a42 eb773b e99456")
        )
        for j in range(7):
            rr = int(scale_v * (1 - j * 0.139))
            disk(x - j // 4, y - j // 3, rr, colors[j])
        for j in range(scale_v // 2 + 1):
            a2 = g.uniform(0, tau)
            px(x + sin(a2) * scale_v * 0.74, y + cos(a2) * scale_v * 0.69, colors[1 + j % 3])
    if t < 0.37:
        disk(x0, y0, max(1, int(size * (0.63 - t))), cream)
    for j in range(17):
        a = g.random() * tau
        r = size * g.uniform(0.8, 1.6) * t
        col = ochre[6 - j % 3] if t < 0.78 else red[2 + j % 2]
        seg(x0 + r * cos(a), y0 + r * sin(a), x0 + r * cos(a) * 0.93, y0 + r * sin(a) * 0.93, col)
    return im


def trefoil_hud():
    return render_trefoil_rgba(25, 18, ["0a358c", "1464dc", "55dcff", "fffdd7"], outline=True, snap_stripes=False)


def trefoil_badge():
    return render_trefoil_rgba(46, 33, ["0a358c", "1464dc", "55dcff", "fffdd7"], sheen_phase=0.35, outline=True, snap_stripes=False)


def trefoil_crest(frame_idx):
    palettes = [
        ["0a358c", "1464dc", "55dcff", "fffdd7"],
        ["0c46a8", "1e7ef0", "83e4da", "fffdd7"],
        ["1464dc", "3698ff", "d6ffeb", "ffffac"],
        ["0c46a8", "1e7ef0", "55dcff", "fffdd7"],
    ]
    return render_trefoil_rgba(132, 94, palettes[frame_idx % 4], sheen_phase=frame_idx / 3.0, outline=True, snap_stripes=False)


def pickup(letter, alt):
    a = sprite(24, 24)
    face(2, 2, 20, 20, deep, 3)
    if letter == "M":
        face(4, 4, 16, 16, (deep, teal)[alt], 3)
        emblem = render_trefoil_rgba(
            18,
            13,
            ["0a358c", "1464dc", "55dcff", "fffdd7"] if alt == 0 else ["6c3e2b", "bd8b42", "fadc75", "ffffac"],
            outline=False,
            snap_stripes=True,
        )
        a.paste(emblem, (3, 5), emblem)
    else:
        p = {"P": (red, teal), "B": (deep, ochre), "1": (teal, ochre)}[letter][alt]
        face(4, 4, 16, 16, p, 3)
        type5(12, 9, letter, cream, ink, 1, "c", bold=1)
    for i in [3, 19]:
        for j in [3, 19]:
            px(i, j, cream)
    return a


def build_spritesheet():
    frames = []  # list of (key, img)
    for s in (-1, 0, 1):
        for i in range(4):
            frames.append((f"falcon_{s}_{i}", falcon(s, i)))
    for pname, ppal in [("slate", slate), ("deep", deep), ("ochre", ochre), ("crimson", crimson)]:
        for s in (-1, 0, 1):
            frames.append((f"manta_{pname}_{s}", manta(s, ppal)))
    for pname, ppal in [("slate", slate), ("crimson", crimson)]:
        for i in range(2):
            frames.append((f"gunship_{pname}_{i}", gunship(i, ppal)))
    for kind in (0, 1):
        for i in range(32):
            frames.append((f"truck_{kind}_{i}", truck(i * pi / 16, kind)))
    for i in range(32):
        frames.append((f"turret_{i}", turret(i * pi / 16)))
    for i in range(16):
        frames.append((f"cruiser_{i}", cruiser(i * tau / 16)))
    for i in range(16):
        frames.append((f"carrier_{i}", carrier(i * tau / 16)))
    for i in range(16):
        frames.append((f"citadel_{i}", citadel(i * tau / 16)))
    for letter in ("P", "B", "M", "1"):
        for alt in (0, 1):
            frames.append((f"pickup_{letter}_{alt}", pickup(letter, alt)))
    frames.append(("trefoil_hud", trefoil_hud()))
    frames.append(("trefoil_badge", trefoil_badge()))
    for f in range(4):
        frames.append((f"trefoil_crest_{f}", trefoil_crest(f)))

    for tag, fname in [("logo_pmi", "PMI.png"), ("logo_su", "SU.png")]:
        src_p = REF_ROOT / "05_edit/v07/media" / fname
        if src_p.exists():
            lim = load_clean_pill_logo(fname)
            lim_sm = lim.resize((46, 21), Image.Resampling.LANCZOS)
            frames.append((tag, lim_sm))
            lim_ui = lim.resize((132, 62), Image.Resampling.LANCZOS)
            lim_ui.save(OUT_DIR / f"{tag.replace('logo_', '')}_logo.png", optimize=True)
    for sz in (8, 16, 22, 34, 48):
        for seed in (0, 1, 2):
            for f in range(18):
                frames.append((f"fire_{sz}_{seed}_{f}", fireball(sz, seed * 17 + sz, f / 18.0)))

    # Pack into shelves
    atlas_w = 1024
    x, y, row_h = 2, 2, 0
    placements = {}
    for key, im in frames:
        w, h = im.size
        if x + w + 2 > atlas_w:
            x = 2
            y += row_h + 2
            row_h = 0
        placements[key] = (x, y, w, h)
        x += w + 2
        row_h = max(row_h, h)
    atlas_h = y + row_h + 2
    atlas = Image.new("RGBA", (atlas_w, atlas_h), (0, 0, 0, 0))
    meta = {}
    for key, im in frames:
        px_x, px_y, w, h = placements[key]
        atlas.paste(im, (px_x, px_y), im)
        meta[key] = {"x": px_x, "y": px_y, "w": w, "h": h}
    atlas.save(OUT_DIR / "sprites.webp", "WEBP", lossless=True, quality=100, method=6)
    old_png = OUT_DIR / "sprites.png"
    if old_png.exists():
        old_png.unlink()
    meta_json = json.dumps(meta, separators=(",", ":"))
    old_meta = OUT_DIR / "sprites.json"
    if old_meta.exists():
        old_meta.unlink()
    meta_ts = f"import type {{ SpriteRect }} from './assets';\n\nexport const SPRITES_META: Record<string, SpriteRect> = {meta_json};\n"
    (Path(__file__).resolve().parent.parent / "src" / "spritesMeta.ts").write_text(meta_ts, encoding="utf-8")
    print(f"Exported sprites.webp ({atlas_w}x{atlas_h}) with {len(meta)} frames")


def make_noise(rng, rw, rh, h, w):
    arr = rng.uniform(-1, 1, (h, w)).astype("f")
    im = Image.fromarray(arr, mode="F").resize((rw, rh), Image.Resampling.BICUBIC)
    return np.asarray(im, dtype="f")


def build_stage1_map():
    """Exact Bay_04_map (400x1100) + seamless 1100px southern coastal approach = 400x2200."""
    bay_src = REF_ROOT / "05_edit/v06/media/Bay_04_map.png"
    bay_im = Image.open(bay_src).convert("RGB")
    rw, rh = 400, 1100
    rng = np.random.default_rng(701)
    rand = random.Random(701)
    u = rand.randrange
    yy, xx = np.indices((rh, rw), dtype="f")
    tide = make_noise(rng, rw, rh, 95, 15) * 0.61 + make_noise(rng, rw, rh, 361, 72) * 0.34 + make_noise(rng, rw, rh, rh, rw) * 0.22
    veg = make_noise(rng, rw, rh, 58, 26) * 0.79 + make_noise(rng, rw, rh, 214, 99) * 0.54 + make_noise(rng, rw, rh, rh, rw) * 0.61
    # Archipelago islands in approach sector
    island1 = np.sqrt(((xx - 105) / 85) ** 2 + ((yy - 420) / 145) ** 2) + veg * 0.14
    island2 = np.sqrt(((xx - 305) / 90) ** 2 + ((yy - 730) / 160) ** 2) + veg * 0.14
    island3 = np.sqrt(((xx - 190) / 110) ** 2 + ((yy - 165) / 95) ** 2) + veg * 0.13
    dist = np.minimum(island1 - 1.0, np.minimum(island2 - 1.0, island3 - 1.0)) * 55.0
    idx = np.clip((tide * 1.52 + 2.31 + 1.25 * np.exp(-np.maximum(0, dist) * 0.056) + 0.4 * np.sin(yy * 0.07 + xx * 0.017)).astype(int), 0, 5)
    arr = np.asarray(sea, "u1")[idx]
    arr[(dist > 0) & (dist < 5 + 1.45 * tide)] = sea[4]
    arr[(dist > 0) & (dist < 2.8 + 1.24 * tide)] = sea[6]
    arr[(dist > 0) & (dist < 1.6)] = sea[5]
    strip = pal("786645 99805b b59260 d0af76 c9b478 a49562")
    inds = np.clip((veg * 0.83 + 3.22 + np.sin(yy * 0.38 + xx * 0.017) * 0.16).astype(int), 0, 5)
    arr[dist < 0] = np.array(strip, "u1")[inds[dist < 0]]
    forest = pal("273827 34492c 4b5b34 526d3c 627744 798147 928743")
    grass = np.array(forest, "u1")[np.clip((veg * 1.24 + 2.85).astype(int), 0, 6)]
    arr[dist < -16 + veg * 2.4] = grass[dist < -16 + veg * 2.4]
    south = Image.fromarray(arr)
    bind(south)
    for _ in range(1200):
        x, y = u(0, rw), u(0, rh)
        if dist[y, x] > 3:
            seg(x, y, x + u(1, 7), y, sea[u(2, 5)])
    for cx, cy in [(105, 420), (305, 730), (190, 165)]:
        rect(cx - 24, cy - 18, 48, 36, iron)
        face(cx - 20, cy - 14, 40, 28, slate, 3)
        face(cx - 10, cy - 8, 20, 16, deep, 3)
    # Naval patrol ship in open water
    for bx, by in [(210, 560), (95, 890)]:
        face(bx - 11, by - 26, 22, 52, slate, 2)
        face(bx - 8, by - 22, 16, 42, slate, 3)
        face(bx - 5, by - 8, 10, 16, deep, 3)
        rect(bx - 3, by + 18, 6, 4, red[3])

    full = Image.new("RGB", (400, 2200))
    full.paste(bay_im, (0, 0))
    full.paste(south, (0, 1100))
    # Paint Originals Trefoil, Three-Stripes, PMI & S/U onto Runway 04, Container Yard & Approach Barges
    pmi_logo = load_clean_pill_logo("PMI.png")
    su_logo = load_clean_pill_logo("SU.png")
    bind(full)
    stamp_map_trefoil(full, 231, 130, 60, 42, silver, ink)
    for st in range(3):
        rect(206 + st * 18, 25, 10, 22, high)
    for px_c, py_c in [(105, 1520), (305, 1830)]:
        stamp_map_trefoil(full, px_c, py_c, 34, 24, silver, ink)

    stamp_brand_logo(full, pmi_logo, 148, 2015, 78, draw_pad=True)
    stamp_brand_logo(full, su_logo, 252, 1855, 78, draw_pad=True)
    stamp_brand_logo(full, pmi_logo, 210, 1660, 72, draw_pad=True)
    stamp_brand_logo(full, su_logo, 145, 1430, 74, draw_pad=True)
    stamp_brand_logo(full, pmi_logo, 255, 1230, 74, draw_pad=True)
    stamp_brand_logo(full, su_logo, 152, 925, 74, draw_pad=True)
    stamp_brand_logo(full, pmi_logo, 202, 665, 78, draw_pad=True)
    stamp_brand_logo(full, pmi_logo, 152, 395, 64, draw_pad=True)
    stamp_brand_logo(full, su_logo, 248, 395, 64, draw_pad=True)
    stamp_brand_logo(full, pmi_logo, 138, 165, 84, draw_pad=True)
    stamp_brand_logo(full, su_logo, 231, 78, 84, draw_pad=False)
    full.save(OUT_DIR / "stage1_bay04.webp", "WEBP", lossless=True, quality=100, method=6)
    old_s1 = OUT_DIR / "stage1_bay04.png"
    if old_s1.exists():
        old_s1.unlink()
    print("Exported stage1_bay04.webp (400x2200)")


def build_stage2_map():
    """FLIR 07: Thermal Canyon, Refinery & Radar Array (400x2400)."""
    rw, rh = 400, 2400
    rng = np.random.default_rng(702)
    rand = random.Random(702)
    u = rand.randrange
    yy, xx = np.indices((rh, rw), dtype="f")
    rock_n = make_noise(rng, rw, rh, 80, 20) * 0.65 + make_noise(rng, rw, rh, 260, 80) * 0.35 + make_noise(rng, rw, rh, rh, rw) * 0.2
    canyon_center = 200 + 68 * np.sin(yy * 0.0052) + 26 * np.cos(yy * 0.015)
    river_d = np.abs(xx - canyon_center) - (36 + 14 * np.sin(yy * 0.009))
    canyon = pal("14101d 281b2a 3d2734 59373c 7a4a44 9c6452")
    thermal = pal("2e0b16 64151c 9f241c d64918 f88320 fdc645")
    cidx = np.clip((rock_n * 1.4 + 2.6 + 0.5 * np.sin(yy * 0.04)).astype(int), 0, 5)
    arr = np.asarray(canyon, "u1")[cidx]
    tidx = np.clip((rock_n * 1.5 + 2.8 + 1.5 * np.exp(-np.maximum(0, -river_d) * 0.08)).astype(int), 0, 5)
    arr[river_d < 0] = np.asarray(thermal, "u1")[tidx[river_d < 0]]
    arr[(river_d >= -3) & (river_d < 1)] = ochre[4]
    im = Image.fromarray(arr)
    bind(im)
    # Refinery decks & rail bridges across thermal trench (including opening bridge at 2110)
    for by in list(range(180, 2200, 340)) + [2110]:
        face(18, by, 364, 56, slate, 2)
        face(22, by + 4, 356, 48, slate, 3)
        for rx in range(36, 360, 36):
            face(rx, by + 8, 22, 40, deep, 3)
            rect(rx + 4, by + 12, 14, 6, ochre[5])
        for ry in (by + 16, by + 38):
            rect(18, ry, 364, 2, iron)
    for rx, ry in [(52, 400), (300, 650), (48, 980), (310, 1300), (54, 1650), (295, 1960)]:
        face(rx, ry, 58, 72, slate, 2)
        disk(rx + 29, ry + 36, 18, ink)
        disk(rx + 29, ry + 36, 15, deep[3])
        disk(rx + 29, ry + 36, 8, red[3])
        px(rx + 27, ry + 34, cream)
    for _ in range(900):
        px(u(0, rw), u(0, rh), canyon[u(0, 5)])
    pmi_logo = load_clean_pill_logo("PMI.png")
    su_logo = load_clean_pill_logo("SU.png")
    for by in list(range(180, 2200, 340)) + [2110]:
        stamp_map_trefoil(im, 200, by + 28, 46, 32, high, ink)
        stamp_brand_logo(im, pmi_logo, 136, by + 28, 68, draw_pad=False)
        stamp_brand_logo(im, su_logo, 264, by + 28, 68, draw_pad=False)
        for st in range(3):
            rect(50 + st * 12, by + 10, 6, 36, cream)
            rect(322 + st * 12, by + 10, 6, 36, cream)
    im.save(OUT_DIR / "stage2_flir07.webp", "WEBP", lossless=True, quality=100, method=6)
    old_s2 = OUT_DIR / "stage2_flir07.png"
    if old_s2.exists():
        old_s2.unlink()
    print("Exported stage2_flir07.webp (400x2400)")


def build_stage3_map():
    """RIOT 09: Storm Fleet & Citadel Launch Deck (400x2600)."""
    rw, rh = 400, 2600
    rng = np.random.default_rng(703)
    rand = random.Random(703)
    u = rand.randrange
    yy, xx = np.indices((rh, rw), dtype="f")
    wave = make_noise(rng, rw, rh, 120, 24) * 0.65 + make_noise(rng, rw, rh, 400, 90) * 0.35
    storm = pal("070c18 0c172b 12233d 193152 24456a 386288")
    idx = np.clip((wave * 1.4 + 2.5 + 0.4 * np.sin(yy * 0.08 + xx * 0.03)).astype(int), 0, 5)
    arr = np.asarray(storm, "u1")[idx]
    im = Image.fromarray(arr)
    bind(im)
    for _ in range(1800):
        x, y = u(0, rw), u(0, rh)
        seg(x, y, x + u(2, 9), y, storm[u(2, 5)])
    # Escort carriers in lower ocean (including opening carrier at 2380)
    pmi_logo = load_clean_pill_logo("PMI.png")
    su_logo = load_clean_pill_logo("SU.png")
    carriers = [(200, 2380), (140, 2150), (260, 1850), (145, 1520), (255, 1220)]
    for idx_c, (bx, by) in enumerate(carriers):
        face(bx - 36, by - 88, 72, 176, deep, 2)
        face(bx - 30, by - 82, 60, 164, slate, 3)
        for dy in range(-65, 70, 22):
            rect(bx - 2, by + dy, 4, 10, ochre[5])
        face(bx + 16, by - 35, 12, 46, deep, 4)
        rect(bx - 24, by + 68, 48, 6, red[4])
        stamp_brand_logo(im, pmi_logo if idx_c % 2 == 0 else su_logo, bx, by + 18, 64, draw_pad=False)
    # Citadel fortress deck in top 980px
    face(16, 0, 368, 980, deep, 1)
    for gy in range(20, 960, 48):
        for gx in range(24, 360, 48):
            face(gx, gy, 44, 44, slate, 2)
            rect(gx + 6, gy + 6, 32, 32, deep[1])
            px(gx + 8, gy + 8, teal[4])
    rect(152, 0, 96, 980, blue)
    for ky in range(16, 960, 32):
        rect(198, ky, 4, 14, teal[4])
    type5(200, 360, "RIOT IV", teal[4], ink, 3, "c")
    type5(200, 620, "09", ochre[5], ink, 4, "c")
    stamp_map_trefoil(im, 200, 490, 92, 65, teal[5], ink)
    for cy_d in (820, 220):
        stamp_brand_logo(im, pmi_logo, 135, cy_d, 78, draw_pad=True)
        stamp_brand_logo(im, su_logo, 265, cy_d, 78, draw_pad=True)
    for st in range(3):
        rect(164 + st * 28, 720, 16, 120, teal[4])
    im.save(OUT_DIR / "stage3_riot09.webp", "WEBP", lossless=True, quality=100, method=6)
    old_s3 = OUT_DIR / "stage3_riot09.png"
    if old_s3.exists():
        old_s3.unlink()
    print("Exported stage3_riot09.webp (400x2600)")


def export_title_and_audio():
    cover_src = REF_ROOT / "05_edit/v06/media/cover.png"
    if cover_src.exists():
        atlas = Image.open(cover_src).convert("RGBA")
        title = atlas.crop((49, 47, 1510, 439)).resize((474, 127), Image.Resampling.LANCZOS)
        title.save(OUT_DIR / "title_logo.webp", "WEBP", lossless=False, quality=88, method=6)
        old_t = OUT_DIR / "title_logo.png"
        if old_t.exists():
            old_t.unlink()
        print("Exported title_logo.webp")

    bg_src = REF_ROOT / "_ref/screen_cover_pablo_v1.png"
    if bg_src.exists():
        bg = Image.open(bg_src).convert("RGB").resize((854, 480), Image.Resampling.LANCZOS)
        bg.save(OUT_DIR / "cover_bg.webp", quality=72, method=6)
        print("Exported cover_bg.webp")

    bgm_src = REF_ROOT / "_ref/bgm_stripper_life.mp3"
    bgm_dst = OUT_DIR / "bgm.mp3"
    if bgm_src.exists():
        ff = shutil.which("ffmpeg")
        if ff:
            subprocess.run(
                [ff, "-y", "-v", "error", "-i", str(bgm_src), "-map", "0:a:0", "-codec:a", "libmp3lame", "-ar", "44100", "-ac", "2", "-b:a", "96k", str(bgm_dst)],
                check=True,
            )
            print("Exported full original bgm.mp3 (96kbps) via ffmpeg")
        else:
            shutil.copyfile(bgm_src, bgm_dst)
            print("ffmpeg not found, copied bgm_stripper_life.mp3")


if __name__ == "__main__":
    build_spritesheet()
    build_stage1_map()
    build_stage2_map()
    build_stage3_map()
    export_title_and_audio()

    # Export 4x zoomed QA inspection sheet for Trefoil sprites
    qa_dir = Path(r"F:\游戏\_handoff")
    qa_dir.mkdir(parents=True, exist_ok=True)
    qa = Image.new("RGB", (680, 240), (16, 18, 29))
    samples = [trefoil_hud(), pickup("M", 0), trefoil_badge(), trefoil_crest(0)]
    cx = 16
    for s in samples:
        up = s.resize((s.width * 2, s.height * 2), Image.Resampling.NEAREST)
        qa.paste(up, (cx, (240 - up.height) // 2), up)
        cx += up.width + 24
    qa.save(qa_dir / "trefoil_qa.png")

    m1 = Image.open(OUT_DIR / "stage1_bay04.webp")
    m2 = Image.open(OUT_DIR / "stage2_flir07.webp")
    m3 = Image.open(OUT_DIR / "stage3_riot09.webp")
    mqa = Image.new("RGB", (640, 480), (16, 18, 29))
    mqa.paste(m1.crop((40, 1820, 360, 2060)), (0, 0))
    mqa.paste(m1.crop((40, 40, 360, 280)), (320, 0))
    mqa.paste(m2.crop((40, 2020, 360, 2260)), (0, 240))
    mqa.paste(m3.crop((40, 700, 360, 940)), (320, 240))
    mqa.save(qa_dir / "map_logos_qa.png")
    print("ALL ASSETS EXPORTED SUCCESSFULLY")
