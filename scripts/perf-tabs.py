import csv
import io
import json
import re
import subprocess
import sys
import time
from pathlib import Path

SERIAL = sys.argv[1]
LABEL = sys.argv[2]
OUTPUT = Path(sys.argv[3])
HEADER = "Flags,FrameTimelineVsyncId,IntendedVsync,Vsync,"
TAB_X = [265, 445, 625]
TAB_Y = 2240


def adb(*args):
    return subprocess.check_output(["adb", "-s", SERIAL, *args], stderr=subprocess.DEVNULL).decode("utf-8", errors="replace")


def rows(raw):
    start = raw.find(HEADER)
    if start < 0:
        return []
    end = raw.find("---PROFILEDATA---", start)
    return [row for row in csv.DictReader(io.StringIO(raw[start:end])) if row.get("IntendedVsync", "").isdigit()]


def dump():
    return adb("shell", "dumpsys", "gfxinfo", "app.day24.mobile", "framestats")


def begin(name):
    adb("shell", "dumpsys", "gfxinfo", "app.day24.mobile", "reset")
    stamps = [int(row["IntendedVsync"]) for row in rows(dump())]
    return name, max(stamps, default=0)


def end(case, settle=0.8):
    time.sleep(settle)
    name, threshold = case
    raw = dump()
    (OUTPUT / f"{LABEL}-{name}.txt").write_text(raw, encoding="utf-8")
    selected = [row for row in rows(raw) if int(row["IntendedVsync"]) > threshold and int(row.get("FrameCompleted") or 0) > 0]
    completion = [(int(row["FrameCompleted"]) - int(row["IntendedVsync"])) / 1e6 for row in selected]
    return {
        "name": name,
        "sampleFrames": len(selected),
        "completionOver20ms": sum(v > 20 for v in completion),
        "completionOver34ms": sum(v > 34 for v in completion),
        "maxCompletionMs": round(max(completion, default=0), 2),
    }


report = {"label": LABEL, "serial": SERIAL, "device": adb("shell", "getprop", "ro.product.model").strip(), "tabs": [], "scroll": []}
adb("shell", "am", "force-stop", "app.day24.mobile")
adb("shell", "am", "start", "-W", "-n", "app.day24.mobile/.MainActivity")
time.sleep(12)
if not re.search(r"mCurrentFocus=.*app\.day24\.mobile", adb("shell", "dumpsys", "window")):
    raise RuntimeError("Day24 is not foreground")
adb("shell", "input", "tap", str(TAB_X[0]), str(TAB_Y))
time.sleep(1)

sequence = [1, 2, 0, 1, 2, 0, 1, 2, 0]
for index, tab in enumerate(sequence):
    case = begin(f"tab-{index + 1:02d}")
    adb("shell", "input", "tap", str(TAB_X[tab]), str(TAB_Y))
    report["tabs"].append(end(case, 0.9))

adb("shell", "input", "tap", str(TAB_X[0]), str(TAB_Y))
time.sleep(1)
for index in range(8):
    case = begin(f"scroll-{index + 1:02d}")
    y1, y2 = (1900, 650) if index % 2 == 0 else (650, 1900)
    adb("shell", "input", "swipe", "540", str(y1), "540", str(y2), "350")
    report["scroll"].append(end(case, 0.7))

focus = adb("shell", "dumpsys", "window")
report["appRemainedForeground"] = bool(re.search(r"mCurrentFocus=.*app\.day24\.mobile", focus))
meminfo = adb("shell", "dumpsys", "meminfo", "app.day24.mobile")
pss = re.search(r"TOTAL PSS:\s+(\d+)", meminfo)
report["totalPssKb"] = int(pss.group(1)) if pss else None
report["tabTotals"] = {
    "sampleFrames": sum(t["sampleFrames"] for t in report["tabs"]),
    "completionOver20ms": sum(t["completionOver20ms"] for t in report["tabs"]),
    "completionOver34ms": sum(t["completionOver34ms"] for t in report["tabs"]),
    "maxCompletionMs": max(t["maxCompletionMs"] for t in report["tabs"]),
}
report["scrollTotals"] = {
    "sampleFrames": sum(s["sampleFrames"] for s in report["scroll"]),
    "completionOver20ms": sum(s["completionOver20ms"] for s in report["scroll"]),
    "maxCompletionMs": max(s["maxCompletionMs"] for s in report["scroll"]),
}
(OUTPUT / f"{LABEL}-summary.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps({"label": LABEL, "tabs": report["tabTotals"], "scroll": report["scrollTotals"], "pssKb": report["totalPssKb"], "foreground": report["appRemainedForeground"]}, ensure_ascii=False))

