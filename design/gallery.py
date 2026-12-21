#!/usr/bin/env python3
"""
画廊图（把多屏并排成一张）。

    python3 design/gallery.py            # 亮色 4 屏 / 暗色 3 屏
依赖同 shoot.py；同样不要加 --with-deps 安装 chromium。
"""
from pathlib import Path
import os

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
PROTOTYPE = (ROOT / "prototype").as_uri() + "/"
OUT = ROOT / "mockups"

# 屏数与主题绑定在原型里（亮色 4 屏 / 暗色 3 屏），这里只决定画布大小
JOBS = [
    ("gallery-light", "light", 1720, 1000),
    ("gallery-dark",  "dark",  1300, 1000),
]


def main() -> None:
    OUT.mkdir(exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch(channel=os.environ.get("DAY24_CHROMIUM_CHANNEL"), args=["--force-color-profile=srgb"])
        for name, theme, w, h in JOBS:
            ctx = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=2)
            page = ctx.new_page()
            page.goto(f"{PROTOTYPE}index.html?view=gallery&theme={theme}&ui=0")
            page.wait_for_timeout(1600)
            page.screenshot(path=str(OUT / f"{name}.png"))
            print("✓", name)
            ctx.close()
        browser.close()


if __name__ == "__main__":
    main()
