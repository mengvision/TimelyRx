import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const start = searchParams.get("start");
  const end = searchParams.get("end");

  const records = await prisma.doseRecord.findMany({
    where: {
      takenAt: {
        ...(start ? { gte: new Date(start) } : {}),
        ...(end ? { lte: new Date(end) } : {}),
      },
    },
    include: { medication: true },
    orderBy: { takenAt: "desc" },
  });

  return NextResponse.json(records);
}

export async function POST(request: Request) {
  const body = (await request.json()) as {
    medicationId?: string;
    amount?: number;
    unit?: string;
    takenAt?: string;
    note?: string;
  };

  if (!body.medicationId || !Number.isFinite(body.amount) || !body.unit || !body.takenAt) {
    return NextResponse.json({ error: "请填写药品、药量、单位和吃药时间" }, { status: 400 });
  }

  const record = await prisma.doseRecord.create({
    data: {
      medicationId: body.medicationId,
      amount: Number(body.amount),
      unit: body.unit.trim(),
      takenAt: new Date(body.takenAt),
      note: body.note?.trim() || null,
    },
    include: { medication: true },
  });

  return NextResponse.json(record);
}

export async function DELETE(request: Request) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");

  if (!id) {
    return NextResponse.json({ error: "缺少记录 ID" }, { status: 400 });
  }

  await prisma.doseRecord.delete({
    where: { id },
  });

  return NextResponse.json({ ok: true });
}
