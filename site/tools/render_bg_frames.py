"""
Renders a 'warp-speed' frame sequence — classic hyperspace look.

Each star is drawn as a streak from its position N frames ago to its
current position. Camera moves forward fast in Z, so streaks emanate
radially from the center vanishing point.

Output: site/bg-frames/frame-0001.jpg .. frame-NNNN.jpg
"""

import math
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

# ---------------------------------------------------------------------------
# Config
# ---------------------------------------------------------------------------

OUT_DIR     = Path(__file__).resolve().parent.parent / "bg-frames"
W, H        = 1024, 576
FRAMES      = 180
STARS       = 900            # lots of stars for a dense warp field
HOT_STARS   = 30             # extra bright "comet" streaks
SPACE_X     = 22.0           # half-width of star field box
SPACE_Y     = 14.0
SPACE_Z     = 60.0           # depth of recycle space
SPEED       = SPACE_Z / FRAMES * 1.4
FOV_DEG     = 78
FOCAL       = (W / 2) / math.tan(math.radians(FOV_DEG) / 2)
NEAR_CLIP   = 0.4
FAR_CLIP    = SPACE_Z * 0.95
STREAK_DZ   = 1.6            # how far back the streak extends in z-units (controls streak length)
HOT_DZ      = 3.2            # hot stars have longer streaks
BG_COLOR    = (3, 5, 12)
ACCENT      = (44, 169, 225)     # site cyan
ACCENT_HI   = (170, 240, 255)
WHITE_HOT   = (250, 252, 255)
JPEG_QUALITY = 76

random.seed(11)

# ---------------------------------------------------------------------------
# Stars uniformly in a box — we want streaks across the whole screen,
# not concentrated in a tunnel.
# ---------------------------------------------------------------------------

stars = [
    (
        random.uniform(-SPACE_X, SPACE_X),
        random.uniform(-SPACE_Y, SPACE_Y),
        random.uniform(0, SPACE_Z),
        random.uniform(0.55, 1.0),    # brightness
    )
    for _ in range(STARS)
]

hot_stars = [
    (
        random.uniform(-SPACE_X * 0.85, SPACE_X * 0.85),
        random.uniform(-SPACE_Y * 0.85, SPACE_Y * 0.85),
        random.uniform(0, SPACE_Z),
    )
    for _ in range(HOT_STARS)
]

print(f"Stars: {len(stars)}  hot: {len(hot_stars)}")


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def project(x, y, z_rel):
    sx = W / 2 + (x * FOCAL / z_rel)
    sy = H / 2 + (y * FOCAL / z_rel)
    return sx, sy, FOCAL / z_rel


def lerp_color(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def vignette(img):
    mask = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(mask)
    cx, cy = W / 2, H / 2
    max_r = min(W, H) / 2 * 1.1
    steps = 36
    for i in range(steps, 0, -1):
        t = i / steps
        r = max_r * t
        alpha = int(255 * (1 - (1 - t) ** 1.6))
        if r < 2: continue
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=alpha)
    mask = mask.filter(ImageFilter.GaussianBlur(80))
    dark = Image.new("RGB", (W, H), (0, 0, 0))
    return Image.composite(img, dark, mask)


def in_bounds(sx, sy, margin=120):
    return -margin < sx < W + margin and -margin < sy < H + margin


# ---------------------------------------------------------------------------
# Render
# ---------------------------------------------------------------------------

OUT_DIR.mkdir(parents=True, exist_ok=True)

for f in range(FRAMES):
    cam_z = f * SPEED

    base = Image.new("RGB", (W, H), BG_COLOR)

    # Subtle central glow at vanishing point
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    cx, cy = W / 2, H / 2
    for r in range(180, 0, -10):
        t = r / 180
        a = int((1 - t) ** 2 * 50)
        col = lerp_color(ACCENT, ACCENT_HI, (1 - t) * 0.4)
        gd.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(*col, a))
    glow = glow.filter(ImageFilter.GaussianBlur(50))
    base = Image.alpha_composite(base.convert("RGBA"), glow).convert("RGB")

    # Streak layers
    streak_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(streak_layer)
    head_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    hd = ImageDraw.Draw(head_layer)

    # Regular stars
    for x, y, z, br in stars:
        z_rel = ((z - cam_z) % SPACE_Z)
        if z_rel < NEAR_CLIP or z_rel > FAR_CLIP: continue

        # Front position (current)
        sx, sy, scale = project(x, y, z_rel)
        if not in_bounds(sx, sy): continue

        # Back position (where the star "was" STREAK_DZ frames ago)
        z_back = z_rel + STREAK_DZ
        if z_back > FAR_CLIP: continue
        bx, by, _ = project(x, y, z_back)

        depth_t = max(0.0, min(1.0, 1 - z_rel / FAR_CLIP))
        # Radial distance from center — drives streak intensity (edges feel faster)
        rad = math.hypot(sx - cx, sy - cy)
        rad_t = min(1.0, rad / (W * 0.55))

        # Streak appearance
        col = lerp_color(ACCENT, ACCENT_HI, depth_t * 0.7)
        thickness = max(1, int(scale * 0.04 * br))
        alpha = int((130 * depth_t * br) * (0.55 + 0.45 * rad_t))
        if alpha < 6: continue
        sd.line([(bx, by), (sx, sy)], fill=(*col, alpha), width=thickness)

        # Bright leading head
        head_size = max(0.9, scale * 0.05 * br)
        head_alpha = min(255, int(220 * depth_t * br + 35))
        hd.ellipse([sx - head_size, sy - head_size, sx + head_size, sy + head_size],
                   fill=(*WHITE_HOT, head_alpha))

    # Hot "comet" stars — longer, brighter, white-cyan streaks
    for x, y, z in hot_stars:
        z_rel = ((z - cam_z) % SPACE_Z)
        if z_rel < NEAR_CLIP or z_rel > FAR_CLIP: continue
        sx, sy, scale = project(x, y, z_rel)
        if not in_bounds(sx, sy): continue
        z_back = z_rel + HOT_DZ
        if z_back > FAR_CLIP: continue
        bx, by, _ = project(x, y, z_back)

        depth_t = max(0.0, min(1.0, 1 - z_rel / FAR_CLIP))
        # Long bright trail (rendered as multiple lines for thickness gradient)
        thickness = max(2, int(scale * 0.07))
        sd.line([(bx, by), (sx, sy)], fill=(*ACCENT_HI, int(180 * depth_t)), width=thickness)
        sd.line([(bx, by), (sx, sy)], fill=(*WHITE_HOT, int(120 * depth_t)), width=max(1, thickness // 2))
        head_size = max(2, scale * 0.09)
        hd.ellipse([sx - head_size, sy - head_size, sx + head_size, sy + head_size],
                   fill=(*WHITE_HOT, min(255, int(255 * depth_t + 50))))

    # Bloom: blur halo of streaks for that "lit from within" warp glow
    streak_glow = streak_layer.filter(ImageFilter.GaussianBlur(2.4))
    head_glow   = head_layer.filter(ImageFilter.GaussianBlur(3.5))

    # Composite
    base = Image.alpha_composite(base.convert("RGBA"), streak_glow)
    base = Image.alpha_composite(base, streak_layer)
    base = Image.alpha_composite(base, head_glow)
    base = Image.alpha_composite(base, head_layer).convert("RGB")

    base = vignette(base)

    fname = OUT_DIR / f"frame-{f + 1:04d}.jpg"
    base.save(fname, "JPEG", quality=JPEG_QUALITY, optimize=True)

    if (f + 1) % 25 == 0 or f == 0:
        print(f"  rendered {f + 1}/{FRAMES}")

print(f"\nDone. {FRAMES} frames in {OUT_DIR}")
