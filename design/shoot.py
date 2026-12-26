#!/usr/bin/env python3
"""
单屏效果图（3× DPR）。

用法：
    python3 design/shoot.py                 # 全部重出到 mockups/
    python3 design/shoot.py --only today    # 只重出某屏

依赖：playwright + chromium（`python3 -m playwright install chromium`，不要加 --with-deps）
中文渲染：需要系统里有可用中文字体，否则截图里的汉字会变成方框。
  在 Ubuntu 容器里可以这样放一份（本仓库不携带字体，见 docs/09 §环境）：
    mkdir -p ~/.fonts && cp NotoSansSC.ttf ~/.fonts/ && fc-cache -f
"""
from pathlib import Path
import os
import sys

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
PROTOTYPE = (ROOT / "prototype").as_uri() + "/"
OUT = ROOT / "mockups"

JOBS = [
    ("today",  "shot-today-light",  "index.html?theme=light&screen=today&ui=0",  460, 940, 3),
    ("hourly", "shot-hourly-light", "index.html?theme=light&screen=hourly&ui=0", 460, 940, 3),
    ("week",   "shot-week-light",   "index.html?theme=light&screen=week&ui=0",   460, 940, 3),
    ("sun",    "shot-sun-light",    "index.html?theme=light&screen=sun&ui=0",    460, 940, 3),
    ("dark",   "shot-today-dark",   "index.html?theme=dark&screen=today&ui=0",   460, 940, 3),
    ("tablet-today",  "shot-tablet-today-light",  "index.html?theme=light&screen=today&ui=0&width=1280&height=800",   1360, 880, 1),
    ("tablet-hourly", "shot-tablet-hourly-light", "index.html?theme=light&screen=hourly&ui=0&width=1280&height=800",  1360, 880, 1),
    ("tablet-week",   "shot-tablet-week-light",   "index.html?theme=light&screen=week&ui=0&width=1280&height=800",    1360, 880, 1),
    ("landscape",     "shot-landscape-today-light", "index.html?theme=light&screen=today&ui=0&width=852&height=393",   920, 470, 2),
]


def main() -> None:
    only = None
    if "--only" in sys.argv:
        only = sys.argv[sys.argv.index("--only") + 1]
    OUT.mkdir(exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch(channel=os.environ.get("DAY24_CHROMIUM_CHANNEL"), args=["--force-color-profile=srgb"])
        for key, name, query, w, h, dsf in JOBS:
            if only and key != only:
                continue
            ctx = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=dsf)
            page = ctx.new_page()
            page.goto(PROTOTYPE + query)
            page.wait_for_timeout(1300)
            page.screenshot(path=str(OUT / f"{name}.png"))
            print("✓", name)
            ctx.close()
        browser.close()


if __name__ == "__main__":
    main()
