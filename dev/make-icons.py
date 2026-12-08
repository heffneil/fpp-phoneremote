"""Draws the plugin icons: a phone showing the remote (progress bar, song list with
the current row lit, and the Stop button), on the same dark theme as the page.

Standard library only. Run from the plugin root:

    python3 -I dev/make-icons.py

Writes icon.png (256 px, shown in FPP's plugin list) and assets/icon-180.png (the
iOS home-screen icon).
"""
import math
import struct
import zlib
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def hex_rgb(value):
    value = value.lstrip('#')
    return tuple(int(value[i:i + 2], 16) for i in (0, 2, 4))


def sd_round_rect(px, py, cx, cy, hw, hh, r):
    """Signed distance from (px, py) to a rounded rectangle; negative inside."""
    qx = abs(px - cx) - (hw - r)
    qy = abs(py - cy) - (hh - r)
    outside = math.hypot(max(qx, 0.0), max(qy, 0.0))
    inside = min(max(qx, qy), 0.0)
    return outside + inside - r


def rect(x0, y0, x1, y1, r, color):
    return ((x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2, r, hex_rgb(color))


# Painted in order, later shapes over earlier ones. Coordinates are 0..1.
BACKGROUND = rect(0, 0, 1, 1, 0.22, '#1b1e24')
SHAPES = [
    rect(0.285, 0.145, 0.715, 0.855, 0.085, '#5dcaa5'),   # phone outline (teal) ...
    rect(0.310, 0.170, 0.690, 0.830, 0.065, '#15171b'),   # ... screen
    rect(0.345, 0.225, 0.655, 0.250, 0.0125, '#2a2f38'),  # progress track
    rect(0.345, 0.225, 0.515, 0.250, 0.0125, '#5dcaa5'),  # progress
    rect(0.345, 0.315, 0.600, 0.345, 0.015, '#4a5059'),   # played row
    rect(0.320, 0.385, 0.680, 0.485, 0.025, '#2b3039'),   # current row
    rect(0.320, 0.385, 0.334, 0.485, 0.007, '#378add'),   # its accent
    rect(0.360, 0.420, 0.640, 0.450, 0.015, '#ffffff'),   # its name
    rect(0.345, 0.525, 0.620, 0.555, 0.015, '#8a9099'),   # next row
    rect(0.345, 0.595, 0.570, 0.625, 0.015, '#8a9099'),   # next row
    rect(0.340, 0.685, 0.430, 0.775, 0.022, '#3a404b'),   # previous
    rect(0.455, 0.685, 0.545, 0.775, 0.022, '#a32d2d'),   # stop
    rect(0.570, 0.685, 0.660, 0.775, 0.022, '#3a404b'),   # next
]


def render(size, samples=3):
    pixels = bytearray()
    step = 1.0 / (size * samples)
    for y in range(size):
        pixels.append(0)  # PNG filter type 0 for this row
        for x in range(size):
            r = g = b = a = 0
            for sy in range(samples):
                py = (y * samples + sy + 0.5) * step
                for sx in range(samples):
                    px = (x * samples + sx + 0.5) * step
                    if sd_round_rect(px, py, *BACKGROUND[:5]) > 0:
                        continue
                    colour = BACKGROUND[5]
                    for shape in SHAPES:
                        if sd_round_rect(px, py, *shape[:5]) <= 0:
                            colour = shape[5]
                    r += colour[0]
                    g += colour[1]
                    b += colour[2]
                    a += 1
            total = samples * samples
            if a:
                pixels += bytes((r // a, g // a, b // a, round(255 * a / total)))
            else:
                pixels += bytes((0, 0, 0, 0))
    return bytes(pixels)


def png(size, raw):
    def chunk(kind, data):
        body = kind + data
        return struct.pack('>I', len(data)) + body + struct.pack('>I', zlib.crc32(body) & 0xffffffff)
    header = struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', header) + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b'')


def write(path, size):
    with open(os.path.join(ROOT, path), 'wb') as handle:
        handle.write(png(size, render(size)))
    print('wrote', path, size)


if __name__ == '__main__':
    write('icon.png', 256)
    write('assets/icon-180.png', 180)
