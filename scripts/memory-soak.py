#!/usr/bin/env python3
"""Run a repeatable ADB tab/scroll workload and record process memory."""

import argparse
import json
import re
import subprocess
import time
from pathlib import Path


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--minutes", type=int, default=15)
    parser.add_argument("--serial", default="emulator-5554")
    parser.add_argument("--package", default="app.day24.mobile")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()

    def adb(*command: str) -> str:
        return subprocess.check_output(
            ["adb", "-s", args.serial, *command], stderr=subprocess.DEVNULL
        ).decode(errors="replace")

    def sample(minute: int, started: float) -> dict[str, float | int | None]:
        raw = adb("shell", "dumpsys", "meminfo", args.package)
        total = re.search(r"TOTAL PSS:\s+(\d+)", raw)
        native = re.search(r"Native Heap\s+(\d+)\s+(\d+)", raw)
        return {
            "minute": minute,
            "elapsedSeconds": round(time.monotonic() - started, 1),
            "pssKiB": int(total.group(1)) if total else None,
            "nativeHeapPssKiB": int(native.group(2)) if native else None,
        }

    adb("shell", "am", "force-stop", args.package)
    adb("shell", "am", "start", "-W", "-n", f"{args.package}/.MainActivity")
    time.sleep(10)
    started = time.monotonic()
    samples = [sample(0, started)]

    for minute in range(1, args.minutes + 1):
        cycle = time.monotonic()
        for x in (440, 620, 260, 440, 620, 260):
            adb("shell", "input", "tap", str(x), "2240")
            time.sleep(1)
        for y1, y2 in ((1900, 650), (650, 1900), (1900, 650), (650, 1900)):
            adb("shell", "input", "swipe", "500", str(y1), "500", str(y2), "350")
            time.sleep(1)
        remaining = 60 - (time.monotonic() - cycle)
        if remaining > 0:
            time.sleep(remaining)
        samples.append(sample(minute, started))
        args.output.write_text(json.dumps({"samples": samples}, indent=2))

    print(json.dumps({"samples": samples}, indent=2))


if __name__ == "__main__":
    main()
