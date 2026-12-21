"""Compare app screenshots against the prototype viewport, excluding its device frame."""
import argparse
from pathlib import Path

import numpy as np
from PIL import Image


def load_viewport(path: Path, crop: tuple[int, int, int, int] | None) -> np.ndarray:
    with Image.open(path) as source:
        viewport = source.convert("RGB")
        if crop:
            viewport = viewport.crop(crop)
        return np.asarray(viewport.resize((393, 852), Image.Resampling.LANCZOS), dtype=np.float64)


def local_mean(values: np.ndarray) -> np.ndarray:
    # An 11×11 uniform local window, evaluated with integral images.
    padded = np.pad(values, ((5, 5), (5, 5), (0, 0)), mode="reflect")
    integral = np.pad(padded, ((1, 0), (1, 0), (0, 0))).cumsum(0).cumsum(1)
    return (integral[11:, 11:] - integral[:-11, 11:] - integral[11:, :-11] + integral[:-11, :-11]) / 121


def ssim(reference: np.ndarray, device: np.ndarray) -> float:
    a, b = local_mean(reference), local_mean(device)
    va = local_mean(reference * reference) - a * a
    vb = local_mean(device * device) - b * b
    covariance = local_mean(reference * device) - a * b
    c1, c2 = (0.01 * 255) ** 2, (0.03 * 255) ** 2
    score = ((2 * a * b + c1) * (2 * covariance + c2)) / ((a * a + b * b + c1) * (va + vb + c2))
    return float(score.mean())


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("reference", type=Path)
    parser.add_argument("device", type=Path)
    parser.add_argument("--reference-crop", type=int, nargs=4, default=(102, 132, 1281, 2688), metavar=("X1", "Y1", "X2", "Y2"))
    parser.add_argument("--device-crop", type=int, nargs=4)
    parser.add_argument("--output", type=Path, default=Path("mockups/diff"))
    parser.add_argument("--threshold", type=float, default=0.97)
    args = parser.parse_args()
    reference = load_viewport(args.reference, tuple(args.reference_crop))
    device = load_viewport(args.device, tuple(args.device_crop) if args.device_crop else None)
    score = ssim(reference, device)
    difference = np.abs(reference - device).mean(axis=2)
    heat = np.zeros_like(reference, dtype=np.uint8)
    heat[:, :, 0] = np.clip(difference * 3, 0, 255).astype(np.uint8)
    heat[:, :, 1] = np.clip(difference - 85, 0, 170).astype(np.uint8)
    args.output.mkdir(parents=True, exist_ok=True)
    Image.fromarray(heat).save(args.output / f"{args.device.stem}-diff.png")
    print(f"{args.device.name}: SSIM {score:.5f} (threshold {args.threshold:.2f})")
    raise SystemExit(0 if score >= args.threshold else 1)


if __name__ == "__main__":
    main()
