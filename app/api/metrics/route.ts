import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const metrics = await prisma.healthMetric.findMany({
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json(metrics);
}

export async function POST(request: Request) {
  const body = (await request.json()) as {
    name?: string;
    unit?: string;
    description?: string;
  };

  if (!body.name || !body.unit) {
    return NextResponse.json({ error: "请填写指标名称和单位" }, { status: 400 });
  }

  const metric = await prisma.healthMetric.create({
    data: {
      name: body.name.trim(),
      unit: body.unit.trim(),
      description: body.description?.trim() || null,
    },
  });

  return NextResponse.json(metric);
}
