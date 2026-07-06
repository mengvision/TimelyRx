#!/usr/bin/env python3
"""Run local OCR for metric screenshots and emit line-level JSON.

The Next.js API owns parsing and matching. This worker only normalizes the
image enough for OCR and returns text lines with confidence and coordinates.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any


def _preprocess_image(image_path: Path) -> tuple[Path, int, int]:
    try:
        from PIL import Image, ImageChops, ImageEnhance
    except ImportError as exc:
        raise RuntimeError("缺少 Pillow，请先安装 scripts/requirements-ocr.txt 中的依赖") from exc

    output_path = image_path.with_suffix(f"{image_path.suffix}.ocr.png")
    with Image.open(image_path) as image:
        image = image.convert("RGB")
        image.thumbnail((2200, 2200))
        hsv = image.convert("HSV")
        _, saturation, value = hsv.split()
        low_saturation_mask = saturation.point(lambda pixel: 255 if pixel < 28 else 0)
        light_pixel_mask = value.point(lambda pixel: 255 if pixel > 210 else 0)
        watermark_mask = ImageChops.multiply(low_saturation_mask, light_pixel_mask)
        image = Image.composite(Image.new("RGB", image.size, "white"), image, watermark_mask)
        image = image.convert("L")
        image = ImageEnhance.Contrast(image).enhance(1.35)
        image = ImageEnhance.Sharpness(image).enhance(1.25)
        image.convert("RGB").save(output_path)
        width, height = image.size

    return output_path, width, height


def _normalize_box(raw_box: Any) -> list[list[float]]:
    if hasattr(raw_box, "tolist"):
        raw_box = raw_box.tolist()

    if not isinstance(raw_box, list):
        return []

    points: list[list[float]] = []
    for point in raw_box:
        if isinstance(point, (list, tuple)) and len(point) >= 2:
            try:
                points.append([float(point[0]), float(point[1])])
            except (TypeError, ValueError):
                continue
    return points


def _extract_lines(result: Any) -> list[dict[str, Any]]:
    lines: list[dict[str, Any]] = []

    # PaddleOCR 2.x returns [[[box], [text, score]], ...] and 3.x may wrap it
    # in a page-level list. Walk the shape defensively so minor version changes
    # do not break the app.
    pages = result if isinstance(result, list) else []
    if pages and all(isinstance(item, list) and len(item) >= 2 and isinstance(item[1], (list, tuple)) for item in pages):
        pages = [pages]

    for page in pages:
        if isinstance(page, dict):
            texts = page.get("rec_texts") or page.get("texts") or []
            scores = page.get("rec_scores") or page.get("scores") or []
            boxes = page.get("dt_polys") or page.get("rec_polys") or page.get("boxes") or []
            for index, text_value in enumerate(texts):
                text = str(text_value).strip()
                if not text:
                    continue
                box = _normalize_box(boxes[index]) if index < len(boxes) else []
                y_values = [point[1] for point in box]
                x_values = [point[0] for point in box]
                try:
                    confidence = float(scores[index]) if index < len(scores) else None
                except (TypeError, ValueError):
                    confidence = None
                lines.append(
                    {
                        "text": text,
                        "confidence": confidence,
                        "box": box,
                        "x": min(x_values) if x_values else 0,
                        "y": min(y_values) if y_values else float(index * 20),
                    }
                )
            continue

        if not isinstance(page, list):
            continue
        for item in page:
            if not isinstance(item, (list, tuple)) or len(item) < 2:
                continue

            box = _normalize_box(item[0])
            text_info = item[1]
            if not isinstance(text_info, (list, tuple)) or not text_info:
                continue

            text = str(text_info[0]).strip()
            if not text:
                continue

            try:
                confidence = float(text_info[1]) if len(text_info) > 1 else None
            except (TypeError, ValueError):
                confidence = None

            y_values = [point[1] for point in box]
            x_values = [point[0] for point in box]
            lines.append(
                {
                    "text": text,
                    "confidence": confidence,
                    "box": box,
                    "x": min(x_values) if x_values else 0,
                    "y": min(y_values) if y_values else 0,
                }
            )

    return sorted(lines, key=lambda line: (line["y"], line["x"]))


def recognize(image_path: Path) -> dict[str, Any]:
    try:
        from paddleocr import PaddleOCR
    except ImportError as exc:
        raise RuntimeError("缺少 PaddleOCR，请先安装 scripts/requirements-ocr.txt 中的依赖") from exc

    preprocessed_path, width, height = _preprocess_image(image_path)
    try:
        try:
            ocr = PaddleOCR(
                lang="ch",
                text_detection_model_name="PP-OCRv4_mobile_det",
                text_recognition_model_name="PP-OCRv4_mobile_rec",
                use_doc_orientation_classify=False,
                use_doc_unwarping=False,
                use_textline_orientation=True,
            )
            result = ocr.ocr(str(preprocessed_path))
        except Exception:
            ocr = PaddleOCR(
                lang="ch",
                use_angle_cls=True,
                show_log=False,
            )
            result = ocr.ocr(str(preprocessed_path), cls=True)
    finally:
        try:
            preprocessed_path.unlink()
        except OSError:
            pass

    return {"imageSize": {"width": width, "height": height}, "lines": _extract_lines(result)}


def main() -> int:
    parser = argparse.ArgumentParser(description="Recognize metric screenshot text")
    parser.add_argument("image", type=Path)
    args = parser.parse_args()

    try:
        payload = recognize(args.image)
    except Exception as exc:  # noqa: BLE001 - report a clean JSON error to Node.
        print(json.dumps({"error": str(exc)}, ensure_ascii=False), file=sys.stderr)
        return 1

    print(json.dumps(payload, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
