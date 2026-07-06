import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { NextResponse } from "next/server";
import { filterUsefulOcrLines, groupMetricOcrLines, parseMetricOcrLines, type OcrImageSize, type OcrLine } from "@/lib/metric-ocr";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

const execFileAsync = promisify(execFile);
const allowedTypes = new Set(["image/png", "image/jpeg", "image/webp"]);
const maxImageSize = 8 * 1024 * 1024;

type ExecFileError = Error & {
  stderr?: string;
};

function extensionForType(type: string) {
  if (type === "image/png") {
    return ".png";
  }
  if (type === "image/webp") {
    return ".webp";
  }
  return ".jpg";
}

function extractWorkerError(error: unknown) {
  if (error instanceof Error) {
    const stderr = (error as ExecFileError).stderr;
    if (stderr) {
      try {
        const payload = JSON.parse(stderr) as { error?: string };
        if (payload.error) {
          return payload.error;
        }
      } catch {
        return stderr.trim();
      }
    }

    return error.message;
  }

  return "OCR 识别失败";
}

function parseWorkerOutput(stdout: string) {
  const payload = stdout
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("{") && line.endsWith("}"))
    .at(-1);

  if (!payload) {
    throw new Error("OCR 识别没有返回有效结果");
  }

  return JSON.parse(payload) as { imageSize?: OcrImageSize; lines?: OcrLine[] };
}

export async function POST(request: Request) {
  const formData = await request.formData();
  const image = formData.get("image");

  if (!(image instanceof File)) {
    return NextResponse.json({ error: "请上传检查单截图" }, { status: 400 });
  }

  if (!allowedTypes.has(image.type)) {
    return NextResponse.json({ error: "仅支持 PNG、JPG 或 WebP 图片" }, { status: 400 });
  }

  if (image.size > maxImageSize) {
    return NextResponse.json({ error: "图片不能超过 8MB" }, { status: 400 });
  }

  const buffer = Buffer.from(await image.arrayBuffer());
  const imageHash = createHash("sha256").update(buffer).digest("hex");
  const tempDir = await mkdtemp(path.join(tmpdir(), "timelyrx-ocr-"));
  const imagePath = path.join(tempDir, `${imageHash}${extensionForType(image.type)}`);

  try {
    await writeFile(imagePath, buffer);

    const workerPath = path.join(process.cwd(), "scripts", "metric_ocr_worker.py");
    const pythonCommand = process.env.OCR_PYTHON ?? "python3";
    const { stdout } = await execFileAsync(pythonCommand, [workerPath, imagePath], {
      cwd: process.cwd(),
      timeout: 120_000,
      maxBuffer: 4 * 1024 * 1024,
    });
    const ocrResult = parseWorkerOutput(stdout);
    const rawLines = filterUsefulOcrLines(groupMetricOcrLines(ocrResult.lines ?? []), ocrResult.imageSize);
    const metrics = await prisma.healthMetric.findMany({
      orderBy: { createdAt: "desc" },
    });
    const candidates = parseMetricOcrLines(rawLines, metrics);

    return NextResponse.json({
      imageHash,
      imageSize: ocrResult.imageSize ?? null,
      rawLineCount: rawLines.length,
      rawLines,
      candidates,
    });
  } catch (error) {
    return NextResponse.json({ error: extractWorkerError(error) }, { status: 500 });
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}
