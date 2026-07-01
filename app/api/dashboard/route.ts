import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

function startOfDay(date: Date) {
  const value = new Date(date);
  value.setHours(0, 0, 0, 0);
  return value;
}

function endOfDay(date: Date) {
  const value = new Date(date);
  value.setHours(23, 59, 59, 999);
  return value;
}

function monthBounds(month: string | null) {
  const base = month ? new Date(`${month}-01T00:00:00`) : new Date();
  const start = new Date(base.getFullYear(), base.getMonth(), 1);
  const end = new Date(base.getFullYear(), base.getMonth() + 1, 0, 23, 59, 59, 999);
  return { start, end };
}

function calendarBounds(monthStart: Date) {
  const start = new Date(monthStart);
  start.setDate(start.getDate() - start.getDay());
  start.setHours(0, 0, 0, 0);

  const end = new Date(start);
  end.setDate(end.getDate() + 41);
  end.setHours(23, 59, 59, 999);

  return { start, end };
}

function dateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const { start: monthStart } = monthBounds(searchParams.get("month"));
  const { start, end } = calendarBounds(monthStart);
  const appointmentQueryEnd = new Date(end);
  appointmentQueryEnd.setDate(appointmentQueryEnd.getDate() + 2);
  const metricId = searchParams.get("metricId");
  const todayStart = startOfDay(new Date());
  const todayEnd = endOfDay(new Date());

  const [monthDoses, todayCount, metricRecords, appointments] = await Promise.all([
    prisma.doseRecord.findMany({
      where: { takenAt: { gte: start, lte: end } },
      include: { medication: true },
      orderBy: { takenAt: "asc" },
    }),
    prisma.doseRecord.count({
      where: { takenAt: { gte: todayStart, lte: todayEnd } },
    }),
    prisma.metricRecord.findMany({
      where: metricId ? { metricId } : undefined,
      include: { metric: true },
      orderBy: { measuredAt: "asc" },
      take: 12,
    }),
    prisma.appointment.findMany({
      where: { visitAt: { gte: start, lte: appointmentQueryEnd } },
      orderBy: { visitAt: "asc" },
    }),
  ]);

  const calendar = new Map<string, typeof monthDoses>();
  for (const dose of monthDoses) {
    const key = dateKey(dose.takenAt);
    calendar.set(key, [...(calendar.get(key) ?? []), dose]);
  }

  const appointmentsByDate = new Map<string, typeof appointments>();
  const appointmentRemindersByDate = new Map<string, typeof appointments>();
  for (const appointment of appointments) {
    const visitKey = dateKey(appointment.visitAt);
    appointmentsByDate.set(visitKey, [...(appointmentsByDate.get(visitKey) ?? []), appointment]);

    for (const daysBefore of [1, 2]) {
      const reminderDate = new Date(appointment.visitAt);
      reminderDate.setDate(reminderDate.getDate() - daysBefore);
      const reminderKey = dateKey(reminderDate);
      appointmentRemindersByDate.set(reminderKey, [...(appointmentRemindersByDate.get(reminderKey) ?? []), appointment]);
    }
  }

  const days = [];
  for (let date = new Date(start); date <= end; date.setDate(date.getDate() + 1)) {
    const key = dateKey(date);
    days.push({
      date: key,
      records: calendar.get(key) ?? [],
      hasDose: calendar.has(key),
      appointments: appointmentsByDate.get(key) ?? [],
      appointmentReminders: appointmentRemindersByDate.get(key) ?? [],
    });
  }

  const intervals = [];
  for (let index = 1; index < metricRecords.length; index += 1) {
    const previous = metricRecords[index - 1];
    const current = metricRecords[index];
    const doses = await prisma.doseRecord.findMany({
      where: {
        takenAt: {
          gt: previous.measuredAt,
          lte: current.measuredAt,
        },
      },
      include: { medication: true },
    });

    const totals = new Map<string, number>();
    for (const dose of doses) {
      const key = `${dose.medication.name} ${dose.unit}`;
      totals.set(key, (totals.get(key) ?? 0) + dose.amount);
    }

    intervals.push({
      from: previous.measuredAt,
      to: current.measuredAt,
      fromValue: previous.value,
      toValue: current.value,
      totalLabel:
        totals.size > 0
          ? Array.from(totals, ([name, amount]) => `${name}: ${Number(amount.toFixed(2))}`).join("；")
          : "无用药记录",
    });
  }

  return NextResponse.json({
    todayMissingDose: todayCount === 0,
    days,
    metricRecords,
    intervals,
  });
}
