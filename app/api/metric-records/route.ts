import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const metricId = searchParams.get("metricId");

  const records = await prisma.metricRecord.findMany({
    where: metricId ? { metricId } : undefined,
    include: { metric: true },
    orderBy: { measuredAt: "asc" },
  });

  return NextResponse.json(records);
}

export async function POST(request: Request) {
  const body = (await request.json()) as {
    metricId?: string;
    value?: number;
    measuredAt?: string;
    note?: string;
  };

  if (!body.metricId || !Number.isFinite(body.value) || !body.measuredAt) {
    return NextResponse.json({ error: "请填写指标、数值和检查日期" }, { status: 400 });
  }

  const record = await prisma.metricRecord.create({
    data: {
      metricId: body.metricId,
      value: Number(body.value),
      measuredAt: new Date(body.measuredAt),
      note: body.note?.trim() || null,
    },
    include: { metric: true },
  });

  return NextResponse.json(record);
}
