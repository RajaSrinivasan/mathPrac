"""Train a tiny MNIST CNN and write src/ink-model.ts plus test bitmaps.

The network is small enough to run in plain TypeScript: two 5x5 convolutions,
2x2 max-pools, and a linear layer. Inputs are binary, matching the ink pad.
Training uses MNIST plus rotation, shift, scale, thickness, and a share of
simple stroke digits so a thick, wobbly mark is closer to what a child writes.
"""

from __future__ import annotations

import gzip
import math
import struct
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

ROOT = Path(__file__).resolve().parents[1]
MNIST = Path("/tmp/mnist")
MODEL_PATH = ROOT / "src" / "ink-model.ts"
SAMPLES_PATH = ROOT / "tests" / "digit-samples.ts"


def load_images(path: Path) -> torch.Tensor:
    with gzip.open(path, "rb") as handle:
        _, count, rows, cols = struct.unpack(">IIII", handle.read(16))
        raw = np.frombuffer(handle.read(), dtype=np.uint8).reshape(count, 1, rows, cols).copy()
    data = torch.from_numpy(raw).float().div_(255)
    return (data > 0.5).float()


def load_labels(path: Path) -> torch.Tensor:
    with gzip.open(path, "rb") as handle:
        _, count = struct.unpack(">II", handle.read(8))
        raw = np.frombuffer(handle.read(), dtype=np.uint8).copy()
    return torch.from_numpy(raw.astype(np.int64)).reshape(count)


class TinyDigits(nn.Module):
    def __init__(self) -> None:
        super().__init__()
        self.conv1 = nn.Conv2d(1, 8, 5)
        self.conv2 = nn.Conv2d(8, 16, 5)
        self.fc = nn.Linear(16 * 4 * 4, 10)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        x = F.relu(self.conv1(x))
        x = F.max_pool2d(x, 2)
        x = F.relu(self.conv2(x))
        x = F.max_pool2d(x, 2)
        return self.fc(torch.flatten(x, 1))


def augment(images: torch.Tensor) -> torch.Tensor:
    count = images.shape[0]
    angles = (torch.rand(count) * 2 - 1) * math.radians(22)
    scales = 0.82 + torch.rand(count) * 0.36
    cos = torch.cos(angles) / scales
    sin = torch.sin(angles) / scales
    theta = torch.zeros(count, 2, 3)
    theta[:, 0, 0] = cos
    theta[:, 0, 1] = -sin
    theta[:, 1, 0] = sin
    theta[:, 1, 1] = cos
    theta[:, 0, 2] = (torch.rand(count) * 2 - 1) * 0.18
    theta[:, 1, 2] = (torch.rand(count) * 2 - 1) * 0.18
    grid = F.affine_grid(theta, images.shape, align_corners=False)
    warped = F.grid_sample(images, grid, align_corners=False, padding_mode="zeros")
    thick = F.max_pool2d(warped, 3, stride=1, padding=1)
    thin = 1 - F.max_pool2d(1 - warped, 3, stride=1, padding=1)
    choice = torch.rand(count, 1, 1, 1)
    mixed = torch.where(choice < 0.45, thick, torch.where(choice < 0.6, thin, warped))
    return (mixed > 0.4).float()


def stroke(image: np.ndarray, points: list[tuple[float, float]], radius: float) -> None:
    height, width = image.shape
    yy, xx = np.ogrid[0:height, 0:width]
    for start, end in zip(points, points[1:]):
        dist = math.hypot(end[0] - start[0], end[1] - start[1])
        steps = max(1, int(math.ceil(dist / max(0.4, radius * 0.45))))
        for step in range(steps + 1):
            t = step / steps
            x = start[0] + (end[0] - start[0]) * t
            y = start[1] + (end[1] - start[1]) * t
            image[(yy + 0.5 - y) ** 2 + (xx + 0.5 - x) ** 2 <= radius * radius] = 1


def kid_digit(label: int, jitter: float, radius: float) -> torch.Tensor:
    """A thick stick-figure digit in a 28x28 box, the sort a child draws."""
    image = np.zeros((28, 28), dtype=np.float32)

    def point(x: float, y: float) -> tuple[float, float]:
        jx = (np.random.random() * 2 - 1) * jitter
        jy = (np.random.random() * 2 - 1) * jitter
        return (14 + x * 8 + jx, 14 + y * 8 + jy)

    paths = {
        0: [[(-0.7, -0.2), (-0.5, -0.8), (0.5, -0.8), (0.7, 0), (0.5, 0.8), (-0.5, 0.8), (-0.7, 0.1), (-0.7, -0.2)]],
        1: [[(-0.15, -0.85), (0.05, -0.85), (0.05, 0.85)], [(-0.45, 0.85), (0.45, 0.85)]],
        2: [[(-0.6, -0.45), (-0.2, -0.85), (0.5, -0.7), (0.45, -0.15), (-0.55, 0.55), (-0.6, 0.8), (0.65, 0.8)]],
        3: [[(-0.55, -0.7), (0.45, -0.85), (0.15, -0.1), (-0.1, -0.05), (0.55, 0.25), (0.2, 0.85), (-0.6, 0.6)]],
        4: [[(0.45, -0.9), (0.45, 0.9)], [(-0.7, -0.15), (0.35, -0.85), (0.15, 0.15), (0.7, 0.15)]],
        5: [[(0.55, -0.8), (-0.5, -0.75), (-0.55, -0.05), (0.15, -0.2), (0.6, 0.2), (0.2, 0.85), (-0.6, 0.65)]],
        6: [[(0.45, -0.7), (-0.15, -0.85), (-0.65, -0.1), (-0.4, 0.75), (0.4, 0.7), (0.55, 0.15), (-0.45, 0.05)]],
        7: [[(-0.65, -0.75), (0.65, -0.8), (0.55, -0.55), (-0.15, 0.9)]],
        8: [[(0, -0.15), (-0.55, -0.55), (0, -0.9), (0.55, -0.5), (0, -0.1), (-0.55, 0.45), (0, 0.9), (0.55, 0.45), (0, -0.05)]],
        9: [[(-0.45, 0.15), (-0.35, -0.55), (0.25, -0.8), (0.6, -0.35), (0.15, 0.05), (-0.4, -0.15), (0.35, 0.15), (0.15, 0.9), (-0.45, 0.7)]],
    }
    for path in paths[label]:
        stroke(image, [point(*xy) for xy in path], radius)
    return torch.from_numpy(image)


SYNTH_X: torch.Tensor | None = None
SYNTH_Y: torch.Tensor | None = None


def synthetic_bank() -> tuple[torch.Tensor, torch.Tensor]:
    global SYNTH_X, SYNTH_Y
    if SYNTH_X is not None and SYNTH_Y is not None:
        return SYNTH_X, SYNTH_Y
    count = 4000
    images = torch.zeros(count, 1, 28, 28)
    labels = torch.randint(0, 10, (count,))
    for index in range(count):
        images[index, 0] = kid_digit(int(labels[index]), jitter=1.5, radius=1.3 + np.random.random() * 0.8)
    SYNTH_X, SYNTH_Y = images, labels
    return images, labels


def synthetic_batch(count: int) -> tuple[torch.Tensor, torch.Tensor]:
    images, labels = synthetic_bank()
    pick = torch.randint(0, images.shape[0], (count,))
    return images[pick], labels[pick]


def write_array(name: str, values: list[float]) -> str:
    body = ",".join(f"{value:.5f}" for value in values)
    return f"export const {name} = new Float32Array([{body}]);\n"


def main() -> None:
    train_x = load_images(MNIST / "train-images-idx3-ubyte.gz")
    train_y = load_labels(MNIST / "train-labels-idx1-ubyte.gz")
    test_x = load_images(MNIST / "t10k-images-idx3-ubyte.gz")
    test_y = load_labels(MNIST / "t10k-labels-idx1-ubyte.gz")

    model = TinyDigits()
    optimizer = torch.optim.Adam(model.parameters(), lr=1e-3)
    loss_fn = nn.CrossEntropyLoss()
    batch = 128

    model.train()
    for epoch in range(8):
        order = torch.randperm(train_x.shape[0])
        total = 0.0
        seen = 0
        for start in range(0, train_x.shape[0], batch):
            index = order[start : start + batch]
            images = augment(train_x[index])
            labels = train_y[index]
            extra_x, extra_y = synthetic_batch(32)
            images = torch.cat([images, extra_x], 0)
            labels = torch.cat([labels, extra_y], 0)
            optimizer.zero_grad()
            loss = loss_fn(model(images), labels)
            loss.backward()
            optimizer.step()
            total += float(loss) * images.shape[0]
            seen += images.shape[0]
        model.eval()
        with torch.no_grad():
            correct = 0
            for start in range(0, test_x.shape[0], 512):
                logits = model(test_x[start : start + 512])
                correct += int((logits.argmax(1) == test_y[start : start + 512]).sum())
            synth_x, synth_y = synthetic_batch(400)
            synth_hit = int((model(synth_x).argmax(1) == synth_y).sum())
        print(f"epoch {epoch + 1} loss {total / seen:.4f} mnist {correct / test_x.shape[0]:.4f} strokes {synth_hit / 400:.4f}")
        model.train()

    model.eval()
    conv1w = model.conv1.weight.detach().flatten().tolist()
    conv1b = model.conv1.bias.detach().flatten().tolist()
    conv2w = model.conv2.weight.detach().flatten().tolist()
    conv2b = model.conv2.bias.detach().flatten().tolist()
    fcw = model.fc.weight.detach().flatten().tolist()
    fcb = model.fc.bias.detach().flatten().tolist()
    MODEL_PATH.write_text(
        "/** Generated by scripts/train-digits.py. Binary MNIST CNN, channels-first. */\n"
        + write_array("conv1w", conv1w)
        + write_array("conv1b", conv1b)
        + write_array("conv2w", conv2w)
        + write_array("conv2b", conv2b)
        + write_array("fcw", fcw)
        + write_array("fcb", fcb),
        encoding="utf-8",
    )

    with torch.no_grad():
        logits = model(test_x)
        probs = torch.softmax(logits, 1)
        chosen: list[tuple[int, torch.Tensor, float]] = []
        for digit in range(10):
            pool = (test_y == digit).nonzero().flatten()
            scores = probs[pool, digit]
            best = pool[int(scores.argmax())]
            chosen.append((digit, test_x[best, 0], float(probs[best, digit])))
        for digit in (0, 1, 7):
            image = kid_digit(digit, jitter=0.4, radius=1.6).unsqueeze(0).unsqueeze(0)
            prob = torch.softmax(model(image), 1)[0]
            guess = int(prob.argmax())
            print(f"stroke {digit} -> {guess} {float(prob[guess]):.3f}")
            if guess == digit and float(prob[guess]) >= 0.7:
                chosen.append((digit, image[0, 0], float(prob[guess])))

    lines = [
        "/** 28x28 binary digits the bundled model should read. Generated with the weights. */",
        "export interface DigitSample { digit: number; confidence: number; pixels: string }",
        "export const digitSamples: DigitSample[] = [",
    ]
    for digit, image, confidence in chosen:
        raw = bytes(int(value) for value in image.flatten().tolist())
        import base64

        lines.append(
            f"  {{ digit: {digit}, confidence: {confidence:.4f}, pixels: \"{base64.b64encode(raw).decode()}\" }},"
        )
    lines.append("];")
    lines.append("")
    SAMPLES_PATH.write_text("\n".join(lines), encoding="utf-8")
    print(f"wrote {MODEL_PATH} and {SAMPLES_PATH}")


if __name__ == "__main__":
    main()
