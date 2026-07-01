import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const start = searchParams.get("start");
  const end = searchParams.get("end");

  const appointments = await prisma.appointment.findMany({
    where: {
      visitAt: {
        ...(start ? { gte: new Date(start) } : {}),
        ...(end ? { lte: new Date(end) } : {}),
      },
    },
    orderBy: { visitAt: "asc" },
  });

  return NextResponse.json(appointments);
}

export async function POST(request: Request) {
  const body = (await request.json()) as {
    title?: string;
    visitAt?: string;
    note?: string;
  };

  if (!body.title || !body.visitAt) {
    return NextResponse.json({ error: "请填写就诊事项和日期" }, { status: 400 });
  }

  const appointment = await prisma.appointment.create({
    data: {
      title: body.title.trim(),
      visitAt: new Date(body.visitAt),
      note: body.note?.trim() || null,
    },
  });

  return NextResponse.json(appointment);
}
