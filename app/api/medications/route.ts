import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const medications = await prisma.medication.findMany({
    where: { active: true },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json(
    medications.map((medication) => ({
      ...medication,
      scheduleTimes: JSON.parse(medication.scheduleTimes) as string[],
    })),
  );
}

export async function POST(request: Request) {
  const body = (await request.json()) as {
    name?: string;
    defaultDose?: number;
    unit?: string;
    color?: string;
    scheduleTimes?: string[];
  };

  if (!body.name || !body.unit || !Number.isFinite(body.defaultDose)) {
    return NextResponse.json({ error: "请填写药名、默认药量和单位" }, { status: 400 });
  }

  const medication = await prisma.medication.create({
    data: {
      name: body.name.trim(),
      defaultDose: Number(body.defaultDose),
      unit: body.unit.trim(),
      color: body.color ?? "#06b6d4",
      scheduleTimes: JSON.stringify(body.scheduleTimes ?? []),
    },
  });

  return NextResponse.json({
    ...medication,
    scheduleTimes: JSON.parse(medication.scheduleTimes) as string[],
  });
}
