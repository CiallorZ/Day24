#!/usr/bin/env python3
"""
App 图标与启动图（可复现：改配色只需改下面的常量，然后重跑）。

    python3 design/make-app-icons.py

标记语言沿用产品自身的签名：一条细墨线弧 + 一枚琥珀「现在点」。
生成到 apps/mobile/assets/：
    icon.png           1024×1024  App 图标（iOS 不接受透明通道）
    adaptive-icon.png  1024×1024  Android 自适应前景（内容留在中间 66% 安全区）
    splash.png         1024×1024  启动图（背景色由 app.json 给 #F6F6F4）
    favicon.png         48×48     Web / Expo 用
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "apps/mobile/assets"

CANVAS = (246, 246, 244)   # ref.light.canvas
INK = (17, 17, 19)         # ref.light.ink
TINT = (180, 121, 31)      # ref.light.tint
GLOW = (242, 201, 122)     # ref.light.glow
CREAM = (255, 251, 240)    # ref.light.cream

S = 1024
CX, CY = S / 2, S / 2


def radial(size: int, center, radius: float, colour, alpha: float) -> Image.Image:
    """256 上算光晕再放大 —— 比逐像素插值快两个数量级，视觉无差"""
    small = 256
    img = Image.new("L", (small, small), 0)
    px = img.load()
    sc = small / size
    cx, cy, r = center[0] * sc, center[1] * sc, radius * sc
    for y in range(small):
        for x in range(small):
            d = ((x - cx) ** 2 + (y - cy) ** 2) ** 0.5
            if d < r:
                px[x, y] = int(255 * alpha * (1 - d / r) ** 2)
    layer = Image.new("RGBA", (size, size), colour + (0,))
    layer.putalpha(img.resize((size, size), Image.BICUBIC))
    return layer


def mark(background: tuple | None, scale: float = 0.62) -> Image.Image:
    base = Image.new("RGB", (S, S), background or CANVAS)
    img = base.convert("RGBA")

    if background is not None:
        # 只留一枚右上暖光晕：图标尺寸下，任何渐变带都会露出接缝
        img = Image.alpha_composite(img, radial(S, (S * 0.72, S * 0.24), S * 0.56, GLOW, 0.6))

    # 弧：一条 2.6% 宽度的墨线。PIL 的 arc 没有圆头，所以画折线 + 两端补圆
    k = scale / 0.62
    r = S * 0.30 * k
    cy = S * 0.5 + r / 2                      # 让「穹顶」的包围盒垂直居中
    arc_w = int(S * 0.026)
    d = ImageDraw.Draw(img)
    pts = []
    for step in range(0, 161, 2):             # 190° → 350°
        a = (190 + step) * 3.141592653589793 / 180
        pts.append((CX + r * __import__("math").cos(a), cy + r * __import__("math").sin(a)))
    d.line(pts, fill=INK + (255,), width=arc_w, joint="curve")
    for end in (pts[0], pts[-1]):
        d.ellipse([end[0] - arc_w / 2, end[1] - arc_w / 2, end[0] + arc_w / 2, end[1] + arc_w / 2], fill=INK + (255,))

    # 现在点：白环 + 琥珀心 + 光晕（落在弧顶）
    dot_r = S * 0.052 * k
    dot = (CX, cy - r)
    img = Image.alpha_composite(img, radial(S, dot, dot_r * 3.4, GLOW, 0.85))
    d = ImageDraw.Draw(img)
    d.ellipse([dot[0] - dot_r, dot[1] - dot_r, dot[0] + dot_r, dot[1] + dot_r], fill=CREAM + (255,))
    d.ellipse([dot[0] - dot_r * 0.58, dot[1] - dot_r * 0.58, dot[0] + dot_r * 0.58, dot[1] + dot_r * 0.58], fill=TINT + (255,))

    return img


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    icon = mark(CANVAS).convert("RGB")           # iOS 图标不能带透明
    icon.save(OUT / "icon.png")

    adaptive = mark(CANVAS, scale=0.62 * 0.66)   # 自适应图标只保留中间安全区
    adaptive.convert("RGB").save(OUT / "adaptive-icon.png")

    splash = mark(None, scale=0.9)               # 启动图透明底，背景色由 app.json 提供
    splash.save(OUT / "splash.png")

    favicon = icon.resize((48, 48), Image.LANCZOS)
    favicon.save(OUT / "favicon.png")

    notification = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(notification)
    r = S * 0.28
    cy = S * 0.52 + r / 2
    width = int(S * 0.055)
    d.arc([CX - r, cy - r, CX + r, cy + r], 190, 350, fill=(255, 255, 255, 255), width=width)
    dot_r = S * 0.065
    d.ellipse([CX - dot_r, cy - r - dot_r, CX + dot_r, cy - r + dot_r], fill=(255, 255, 255, 255))
    notification.resize((96, 96), Image.LANCZOS).save(OUT / "notification-icon.png")
    print("✓ apps/mobile/assets/{icon,adaptive-icon,splash,favicon,notification-icon}.png")


if __name__ == "__main__":
    main()
