"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

type Medication = {
  id: string;
  name: string;
  defaultDose: number;
  unit: string;
  color: string;
  scheduleTimes: string[];
};

type DoseRecord = {
  id: string;
  amount: number;
  unit: string;
  takenAt: string;
  medication: Medication;
};

type Appointment = {
  id: string;
  title: string;
  visitAt: string;
  note: string | null;
};

type HealthMetric = {
  id: string;
  name: string;
  unit: string;
  description: string | null;
};

type DashboardDay = {
  date: string;
  hasDose: boolean;
  records: DoseRecord[];
  appointments: Appointment[];
  appointmentReminders: Appointment[];
};

type Dashboard = {
  todayMissingDose: boolean;
  days: DashboardDay[];
};

type CalendarCell = {
  dateKey: string;
  inMonth: boolean;
  day?: DashboardDay;
};

const weekdays = ["日", "一", "二", "三", "四", "五", "六"];
const colorOptions = ["#06b6d4", "#22c55e", "#f97316", "#a855f7", "#ef4444", "#64748b"];

function pad(value: number) {
  return String(value).padStart(2, "0");
}

function toDateKey(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function toMonthKey(date = new Date()) {
  return toDateKey(date).slice(0, 7);
}

function shiftMonth(monthKey: string, delta: number) {
  const date = parseLocalDate(`${monthKey}-01`);
  date.setMonth(date.getMonth() + delta);
  return toMonthKey(date);
}

function buildMonthRange(centerMonth: string, before = 6, after = 6) {
  return Array.from({ length: before + after + 1 }, (_, index) => shiftMonth(centerMonth, index - before));
}

function parseLocalDate(dateKey: string) {
  return new Date(`${dateKey}T00:00:00`);
}

function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function formatMonth(monthKey: string) {
  const date = parseLocalDate(`${monthKey}-01`);
  return `${date.getFullYear()}年 ${date.getMonth() + 1}月`;
}

function formatDateLabel(dateKey: string) {
  const date = parseLocalDate(dateKey);
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}

function formatTime(value: string) {
  const date = new Date(value);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

async function postJson(url: string, body: unknown) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const data = (await response.json()) as { error?: string };
    throw new Error(data.error ?? "保存失败");
  }
}

async function deleteJson(url: string) {
  const response = await fetch(url, {
    method: "DELETE",
  });

  if (!response.ok) {
    const data = (await response.json()) as { error?: string };
    throw new Error(data.error ?? "删除失败");
  }
}

function emptyMetricEntry(metric?: HealthMetric) {
  return {
    metricId: metric?.id ?? "",
    name: metric?.name ?? "",
    unit: metric?.unit ?? "",
    value: "",
  };
}

export default function Home() {
  const todayKey = toDateKey();
  const [month, setMonth] = useState(toMonthKey());
  const [calendarMonths, setCalendarMonths] = useState(() => buildMonthRange(toMonthKey()));
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [dashboards, setDashboards] = useState<Record<string, Dashboard>>({});
  const [medications, setMedications] = useState<Medication[]>([]);
  const [metrics, setMetrics] = useState<HealthMetric[]>([]);
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [showDoseSheet, setShowDoseSheet] = useState(false);
  const [showAddMedicine, setShowAddMedicine] = useState(false);
  const [showReportSheet, setShowReportSheet] = useState(false);
  const [showAppointmentSheet, setShowAppointmentSheet] = useState(false);
  const [message, setMessage] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const calendarScrollerRef = useRef<HTMLDivElement | null>(null);
  const pendingScrollMonth = useRef(toMonthKey());
  const [medicineForm, setMedicineForm] = useState({
    name: "",
    defaultDose: "",
    unit: "mg",
    color: colorOptions[0],
  });
  const [reportDate, setReportDate] = useState(todayKey);
  const [metricEntries, setMetricEntries] = useState(() => [emptyMetricEntry()]);
  const [appointmentForm, setAppointmentForm] = useState({
    title: "",
    visitAt: todayKey,
    note: "",
  });

  async function loadData() {
    const [dashboardResponses, medicationResponse, metricResponse] = await Promise.all([
      Promise.all(calendarMonths.map((monthKey) => fetch(`/api/dashboard?${new URLSearchParams({ month: monthKey }).toString()}`))),
      fetch("/api/medications"),
      fetch("/api/metrics"),
    ]);
    const dashboardEntries = await Promise.all(
      dashboardResponses.map(async (response, index) => [calendarMonths[index], (await response.json()) as Dashboard] as const),
    );

    setDashboards(Object.fromEntries(dashboardEntries));
    setMedications((await medicationResponse.json()) as Medication[]);
    const metricData = (await metricResponse.json()) as HealthMetric[];
    setMetrics(metricData);
    setMetricEntries((current) => {
      if (current.length > 1 || current[0]?.value || current[0]?.name) {
        return current;
      }

      return metricData.length > 0 ? metricData.map((metric) => emptyMetricEntry(metric)) : [emptyMetricEntry()];
    });
  }

  useEffect(() => {
    void loadData();
  }, [calendarMonths]);

  const dashboard = dashboards[month];
  const monthDays = dashboard?.days ?? [];
  const takenCount = monthDays.filter((day) => day.date.startsWith(month) && day.hasDose).length;
  const monthLogs = monthDays
    .filter((day) => day.date.startsWith(month))
    .flatMap((day) => day.records.map((record) => ({ ...record, date: day.date })))
    .sort((a, b) => new Date(b.takenAt).getTime() - new Date(a.takenAt).getTime());

  const dayByDate = new Map<string, DashboardDay>();
  for (const visibleDashboard of Object.values(dashboards)) {
    for (const day of visibleDashboard.days) {
      dayByDate.set(day.date, day);
    }
  }
  const selectedDay = dayByDate.get(selectedDate);
  const firstLoadedMonth = calendarMonths[0] ?? month;
  const lastLoadedMonth = calendarMonths[calendarMonths.length - 1] ?? month;
  const firstLoadedDate = parseLocalDate(`${firstLoadedMonth}-01`);
  const calendarStart = addDays(firstLoadedDate, -firstLoadedDate.getDay());
  const lastLoadedDate = parseLocalDate(`${lastLoadedMonth}-01`);
  const lastMonthEnd = new Date(lastLoadedDate.getFullYear(), lastLoadedDate.getMonth() + 1, 0);
  const calendarEnd = addDays(lastMonthEnd, 6 - lastMonthEnd.getDay());
  const calendarWeeks: CalendarCell[][] = [];

  for (let weekStart = new Date(calendarStart); weekStart <= calendarEnd; weekStart = addDays(weekStart, 7)) {
    calendarWeeks.push(
      Array.from({ length: 7 }, (_, dayIndex) => {
        const date = addDays(weekStart, dayIndex);
        const dateKey = toDateKey(date);

        return {
          dateKey,
          inMonth: dateKey.startsWith(month),
          day: dayByDate.get(dateKey),
        };
      }),
    );
  }

  function changeMonth(delta: number) {
    const nextMonth = shiftMonth(month, delta);
    if (!calendarMonths.includes(nextMonth)) {
      setCalendarMonths(buildMonthRange(nextMonth));
    } else {
      window.requestAnimationFrame(() => scrollCalendarToMonth(nextMonth));
    }
    pendingScrollMonth.current = nextMonth;
    setMonth(nextMonth);
    setSelectedDate(`${nextMonth}-01`);
    setShowDoseSheet(false);
    setMessage("");
  }

  function openDoseSheet(cell: CalendarCell) {
    setSelectedDate(cell.dateKey);
    setShowAddMedicine(false);
    setShowDoseSheet(true);
    setMessage("");
  }

  function scrollCalendarToMonth(monthKey: string) {
    const scroller = calendarScrollerRef.current;
    if (!scroller) {
      return;
    }

    const targetWeekIndex = calendarWeeks.findIndex((week) => week.some((cell) => cell.dateKey === `${monthKey}-01`));
    if (targetWeekIndex >= 0) {
      scroller.scrollTo({
        top: targetWeekIndex * 48,
        behavior: "auto",
      });
    }
  }

  function handleCalendarScroll() {
    const scroller = calendarScrollerRef.current;
    if (!scroller) {
      return;
    }

    const firstVisibleWeek = Math.max(0, Math.floor(scroller.scrollTop / 48));
    const lastVisibleWeek = Math.min(calendarWeeks.length - 1, Math.floor((scroller.scrollTop + scroller.clientHeight - 1) / 48));
    const visibleMonthCounts = new Map<string, number>();

    for (let weekIndex = firstVisibleWeek; weekIndex <= lastVisibleWeek; weekIndex += 1) {
      for (const cell of calendarWeeks[weekIndex] ?? []) {
        const monthKey = cell.dateKey.slice(0, 7);
        visibleMonthCounts.set(monthKey, (visibleMonthCounts.get(monthKey) ?? 0) + 1);
      }
    }

    const currentMonth = Array.from(visibleMonthCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0];

    if (currentMonth && currentMonth !== month) {
      setMonth(currentMonth);
    }
  }

  useEffect(() => {
    window.requestAnimationFrame(() => scrollCalendarToMonth(pendingScrollMonth.current));
  }, [calendarMonths, dashboards]);

  async function confirmDose(medication: Medication) {
    setIsSaving(true);
    setMessage("");

    try {
      const now = new Date();
      await postJson("/api/doses", {
        medicationId: medication.id,
        amount: medication.defaultDose,
        unit: medication.unit,
        takenAt: `${selectedDate}T${pad(now.getHours())}:${pad(now.getMinutes())}:00`,
      });
      await loadData();
      setMessage(`已记录 ${medication.name}`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "保存失败");
    } finally {
      setIsSaving(false);
    }
  }

  async function addMedication(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSaving(true);
    setMessage("");

    try {
      await postJson("/api/medications", {
        name: medicineForm.name,
        defaultDose: Number(medicineForm.defaultDose),
        unit: medicineForm.unit,
        color: medicineForm.color,
        scheduleTimes: [],
      });
      setMedicineForm({ name: "", defaultDose: "", unit: "mg", color: colorOptions[0] });
      setShowAddMedicine(false);
      setShowAddMenu(false);
      await loadData();
      setMessage("常用药物已添加");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "保存失败");
    } finally {
      setIsSaving(false);
    }
  }

  async function addReport(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSaving(true);
    setMessage("");

    try {
      let savedCount = 0;

      for (const entry of metricEntries) {
        if (!entry.value) {
          continue;
        }

        let metricId = entry.metricId;
        if (!metricId) {
          if (!entry.name || !entry.unit) {
            throw new Error("新增指标需要填写名称和单位");
          }

          const response = await fetch("/api/metrics", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: entry.name, unit: entry.unit }),
          });

          if (!response.ok) {
            const data = (await response.json()) as { error?: string };
            throw new Error(data.error ?? "保存指标失败");
          }

          const metric = (await response.json()) as HealthMetric;
          metricId = metric.id;
        }

        await postJson("/api/metric-records", {
          metricId,
          value: Number(entry.value),
          measuredAt: `${reportDate}T09:00:00`,
        });
        savedCount += 1;
      }

      if (savedCount === 0) {
        throw new Error("请至少填写一个指标值");
      }

      setShowReportSheet(false);
      setShowAddMenu(false);
      await loadData();
      setMessage(`检查报告已保存 ${savedCount} 项`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "保存失败");
    } finally {
      setIsSaving(false);
    }
  }

  async function addAppointment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSaving(true);
    setMessage("");

    try {
      await postJson("/api/appointments", {
        title: appointmentForm.title,
        visitAt: `${appointmentForm.visitAt}T09:00:00`,
        note: appointmentForm.note,
      });
      setAppointmentForm({ title: "", visitAt: todayKey, note: "" });
      setShowAppointmentSheet(false);
      setShowAddMenu(false);
      await loadData();
      setMessage("就诊时间已添加");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "保存失败");
    } finally {
      setIsSaving(false);
    }
  }

  async function deleteDose(recordId: string) {
    setIsSaving(true);
    setMessage("");

    try {
      await deleteJson(`/api/doses?id=${encodeURIComponent(recordId)}`);
      await loadData();
      setMessage("记录已删除");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "删除失败");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <main className="h-dvh overflow-hidden bg-[#f4f7fb] text-slate-950">
      <div className="mx-auto flex h-full w-full max-w-md flex-col overflow-hidden px-4 pb-4 pt-3">
        <header className="z-20 -mx-4 shrink-0 bg-[#f4f7fb]/95 px-4 pb-3 pt-2 backdrop-blur">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.24em] text-cyan-600">TimelyRx</p>
              <h1 className="mt-1 text-2xl font-black">{formatMonth(month)}</h1>
            </div>
            <div className="flex items-center gap-2">
              <Link className="rounded-full bg-white px-3 py-2 text-sm font-black text-slate-700 shadow-sm" href="/trends">
                趋势
              </Link>
              <button
                aria-label="添加"
                className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-950 text-3xl font-light leading-none text-white shadow-lg shadow-slate-300"
                onClick={() => {
                  setShowAddMenu(true);
                  setShowAddMedicine(false);
                  setShowReportSheet(false);
                  setShowAppointmentSheet(false);
                  setShowDoseSheet(false);
                  setMessage("");
                }}
                type="button"
              >
                +
              </button>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between rounded-full bg-white p-1 shadow-sm">
            <button className="h-10 rounded-full px-5 text-xl font-black text-slate-700" onClick={() => changeMonth(-1)} type="button">
              ‹
            </button>
            <input
              className="min-w-0 flex-1 bg-transparent text-center text-sm font-black text-slate-950 outline-none"
              type="month"
              value={month}
              onChange={(event) => {
                const nextMonth = event.target.value;
                setCalendarMonths(buildMonthRange(nextMonth));
                pendingScrollMonth.current = nextMonth;
                setMonth(nextMonth);
                setSelectedDate(`${nextMonth}-01`);
                setShowDoseSheet(false);
              }}
            />
            <button className="h-10 rounded-full px-5 text-xl font-black text-slate-700" onClick={() => changeMonth(1)} type="button">
              ›
            </button>
          </div>
        </header>

        <section className="mt-2 shrink-0 overflow-hidden rounded-[2rem] bg-white shadow-xl shadow-slate-200/70">
          <div className="border-b border-slate-100 px-4 py-4">
            <div className="flex items-end justify-between">
              <div>
                <p className="text-xs font-black text-slate-400">日历首页</p>
                <p className="mt-1 text-lg font-black">{formatMonth(month)}</p>
                <p className="mt-1 text-xs font-bold text-slate-400">在日历内慢慢上下滑动切换月份</p>
              </div>
              <div className="text-right">
                <p className="text-xs font-bold text-slate-400">本月记录</p>
                <p className="text-2xl font-black text-cyan-600">{takenCount}天</p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-7 px-3 pb-2 pt-4 text-center text-xs font-black text-slate-400">
            {weekdays.map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>

          <div className="scroll-area h-[302px] overflow-y-auto px-3 pb-5" onScroll={handleCalendarScroll} ref={calendarScrollerRef}>
            {calendarWeeks.map((week) => (
              <div className="grid h-12 grid-cols-7" key={week[0]?.dateKey}>
                {week.map((cell) => {
                  const date = parseLocalDate(cell.dateKey);
                  const isSelected = selectedDate === cell.dateKey;
                  const isToday = todayKey === cell.dateKey;
                  const records = cell.day?.records ?? [];
                  const hasAppointment = (cell.day?.appointments ?? []).length > 0;
                  const hasAppointmentReminder = (cell.day?.appointmentReminders ?? []).length > 0;

                  return (
                    <button
                      className={`relative mx-auto flex h-10 w-10 flex-col items-center justify-center rounded-full text-sm transition active:scale-95 ${
                        isSelected
                          ? "bg-slate-950 text-white shadow-lg shadow-slate-300"
                          : hasAppointment
                            ? "bg-rose-50 text-rose-700"
                          : isToday
                            ? "bg-cyan-50 text-cyan-700"
                            : cell.inMonth
                              ? "text-slate-800"
                              : "text-slate-300"
                      } ${hasAppointmentReminder && !hasAppointment && !isSelected ? "border border-dashed border-rose-400" : ""}`}
                      key={cell.dateKey}
                      onClick={() => openDoseSheet(cell)}
                      type="button"
                    >
                      <span className="text-base font-black">{date.getDate()}</span>
                      {records.length > 0 ? (
                        <span className="absolute bottom-1 flex gap-0.5">
                          {records.slice(0, 3).map((record) => (
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              key={record.id}
                              style={{ backgroundColor: isSelected ? "#ffffff" : record.medication.color }}
                            />
                          ))}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </section>

        {message ? <p className="mt-3 shrink-0 rounded-2xl bg-white px-4 py-3 text-sm font-bold text-cyan-700 shadow-sm">{message}</p> : null}

        <section className="mt-3 flex min-h-0 flex-1 flex-col overflow-hidden rounded-[1.75rem] bg-white shadow-lg shadow-slate-200/60">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <div>
              <p className="text-xs font-black text-slate-400">服药日志</p>
              <h2 className="text-base font-black">上下滑动查看记录</h2>
            </div>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-black text-slate-500">
              {monthLogs.length}条
            </span>
          </div>
          <div className="scroll-area min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-3">
            {monthLogs.length > 0 ? (
              <div className="grid gap-2">
                {monthLogs.map((record) => (
                  <div className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 px-4 py-3" key={record.id}>
                    <div className="flex items-center gap-3">
                      <span className="h-3 w-3 rounded-full" style={{ backgroundColor: record.medication.color }} />
                      <div>
                        <p className="text-sm font-black text-slate-950">{record.medication.name}</p>
                        <p className="text-xs font-bold text-slate-400">{formatDateLabel(record.date)}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <p className="text-sm font-black text-slate-700">
                          {record.amount}
                          {record.unit}
                        </p>
                        <p className="text-xs font-bold text-slate-400">{formatTime(record.takenAt)}</p>
                      </div>
                      <button
                        className="rounded-full bg-rose-50 px-3 py-1 text-xs font-black text-rose-600 disabled:opacity-50"
                        disabled={isSaving}
                        onClick={() => void deleteDose(record.id)}
                        type="button"
                      >
                        删除
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex h-32 items-center justify-center rounded-2xl bg-slate-50 text-sm font-bold text-slate-400">
                本月还没有服药记录
              </div>
            )}
          </div>
        </section>

        {showAddMenu ? (
          <div className="fixed inset-0 z-40 flex items-end bg-slate-950/35 px-4 pb-4" onClick={() => setShowAddMenu(false)}>
            <section className="w-full rounded-[2rem] bg-white p-5 shadow-2xl" onClick={(event) => event.stopPropagation()}>
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-xl font-black">添加</h2>
                <button className="rounded-full bg-slate-100 px-3 py-1 text-sm font-bold" onClick={() => setShowAddMenu(false)} type="button">
                  关闭
                </button>
              </div>
              <div className="grid gap-3">
                <button
                  className="rounded-2xl bg-slate-950 px-4 py-4 text-left font-black text-white"
                  onClick={() => {
                    setShowAddMenu(false);
                    setShowAddMedicine(true);
                  }}
                  type="button"
                >
                  添加常用药物
                </button>
                <button
                  className="rounded-2xl bg-cyan-50 px-4 py-4 text-left font-black text-cyan-800"
                  onClick={() => {
                    setReportDate(todayKey);
                    setMetricEntries(metrics.length > 0 ? metrics.map((metric) => emptyMetricEntry(metric)) : [emptyMetricEntry()]);
                    setShowAddMenu(false);
                    setShowReportSheet(true);
                  }}
                  type="button"
                >
                  添加检查报告
                </button>
                <button
                  className="rounded-2xl bg-rose-50 px-4 py-4 text-left font-black text-rose-800"
                  onClick={() => {
                    setAppointmentForm({ title: "", visitAt: todayKey, note: "" });
                    setShowAddMenu(false);
                    setShowAppointmentSheet(true);
                  }}
                  type="button"
                >
                  添加就诊时间
                </button>
              </div>
            </section>
          </div>
        ) : null}

        {showAddMedicine ? (
          <div className="fixed inset-0 z-40 flex items-end bg-slate-950/35 px-4 pb-4" onClick={() => setShowAddMedicine(false)}>
            <form
              className="scroll-area max-h-[88dvh] w-full overflow-y-auto rounded-[2rem] bg-white p-5 shadow-2xl"
              onClick={(event) => event.stopPropagation()}
              onSubmit={addMedication}
            >
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-xl font-black">添加常用药物</h2>
                <button className="rounded-full bg-slate-100 px-3 py-1 text-sm font-bold" onClick={() => setShowAddMedicine(false)} type="button">
                  关闭
                </button>
              </div>
              <div className="grid gap-3">
                <input
                  className="rounded-2xl border border-slate-200 px-4 py-3 outline-none"
                  placeholder="药物名称"
                  value={medicineForm.name}
                  onChange={(event) => setMedicineForm({ ...medicineForm, name: event.target.value })}
                />
                <div className="grid grid-cols-2 gap-3">
                  <input
                    className="rounded-2xl border border-slate-200 px-4 py-3 outline-none"
                    placeholder="剂量"
                    step="0.01"
                    type="number"
                    value={medicineForm.defaultDose}
                    onChange={(event) => setMedicineForm({ ...medicineForm, defaultDose: event.target.value })}
                  />
                  <input
                    className="rounded-2xl border border-slate-200 px-4 py-3 outline-none"
                    placeholder="单位"
                    value={medicineForm.unit}
                    onChange={(event) => setMedicineForm({ ...medicineForm, unit: event.target.value })}
                  />
                </div>
                <div>
                  <p className="mb-2 text-sm font-bold text-slate-500">选择颜色</p>
                  <div className="flex gap-3">
                    {colorOptions.map((color) => (
                      <button
                        aria-label={`选择颜色 ${color}`}
                        className={`h-10 w-10 rounded-full border-4 ${medicineForm.color === color ? "border-slate-950" : "border-white"}`}
                        key={color}
                        onClick={() => setMedicineForm({ ...medicineForm, color })}
                        style={{ backgroundColor: color }}
                        type="button"
                      />
                    ))}
                  </div>
                </div>
                <button className="rounded-2xl bg-slate-950 px-4 py-4 font-black text-white disabled:opacity-60" disabled={isSaving} type="submit">
                  保存常用药物
                </button>
              </div>
            </form>
          </div>
        ) : null}

        {showReportSheet ? (
          <div className="fixed inset-0 z-40 flex items-end bg-slate-950/35 px-4 pb-4" onClick={() => setShowReportSheet(false)}>
            <form
              className="scroll-area max-h-[88dvh] w-full overflow-y-auto rounded-[2rem] bg-white p-5 shadow-2xl"
              onClick={(event) => event.stopPropagation()}
              onSubmit={addReport}
            >
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-xl font-black">添加检查报告</h2>
                <button className="rounded-full bg-slate-100 px-3 py-1 text-sm font-bold" onClick={() => setShowReportSheet(false)} type="button">
                  关闭
                </button>
              </div>
              <label className="grid gap-2 text-sm font-bold text-slate-500">
                检查日期
                <input
                  className="rounded-2xl border border-slate-200 px-4 py-3 text-slate-950 outline-none"
                  onChange={(event) => setReportDate(event.target.value)}
                  type="date"
                  value={reportDate}
                />
              </label>
              <div className="mt-4 grid gap-3">
                {metricEntries.map((entry, index) => (
                  <div className="rounded-2xl bg-slate-50 p-3" key={`${entry.metricId}-${index}`}>
                    <div className="grid grid-cols-[1fr_96px] gap-2">
                      {entry.metricId ? (
                        <div className="rounded-xl bg-white px-3 py-3">
                          <p className="text-sm font-black text-slate-950">{entry.name}</p>
                          <p className="text-xs font-bold text-slate-400">{entry.unit}</p>
                        </div>
                      ) : (
                        <div className="grid gap-2">
                          <input
                            className="rounded-xl border border-slate-200 bg-white px-3 py-2 outline-none"
                            onChange={(event) => {
                              const next = [...metricEntries];
                              next[index] = { ...entry, name: event.target.value };
                              setMetricEntries(next);
                            }}
                            placeholder="新指标名"
                            value={entry.name}
                          />
                          <input
                            className="rounded-xl border border-slate-200 bg-white px-3 py-2 outline-none"
                            onChange={(event) => {
                              const next = [...metricEntries];
                              next[index] = { ...entry, unit: event.target.value };
                              setMetricEntries(next);
                            }}
                            placeholder="单位"
                            value={entry.unit}
                          />
                        </div>
                      )}
                      <input
                        className="rounded-xl border border-slate-200 bg-white px-3 py-3 text-right font-black outline-none"
                        onChange={(event) => {
                          const next = [...metricEntries];
                          next[index] = { ...entry, value: event.target.value };
                          setMetricEntries(next);
                        }}
                        placeholder="数值"
                        type="number"
                        value={entry.value}
                      />
                    </div>
                  </div>
                ))}
              </div>
              <button
                className="mt-3 w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm font-black text-slate-700"
                onClick={() => setMetricEntries([...metricEntries, emptyMetricEntry()])}
                type="button"
              >
                添加新指标
              </button>
              <button className="mt-3 w-full rounded-2xl bg-cyan-600 px-4 py-4 font-black text-white disabled:opacity-60" disabled={isSaving} type="submit">
                保存检查报告
              </button>
            </form>
          </div>
        ) : null}

        {showAppointmentSheet ? (
          <div className="fixed inset-0 z-40 flex items-end bg-slate-950/35 px-4 pb-4" onClick={() => setShowAppointmentSheet(false)}>
            <form
              className="scroll-area max-h-[88dvh] w-full overflow-y-auto rounded-[2rem] bg-white p-5 shadow-2xl"
              onClick={(event) => event.stopPropagation()}
              onSubmit={addAppointment}
            >
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-xl font-black">添加就诊时间</h2>
                <button className="rounded-full bg-slate-100 px-3 py-1 text-sm font-bold" onClick={() => setShowAppointmentSheet(false)} type="button">
                  关闭
                </button>
              </div>
              <div className="grid gap-3">
                <input
                  className="rounded-2xl border border-slate-200 px-4 py-3 outline-none"
                  onChange={(event) => setAppointmentForm({ ...appointmentForm, title: event.target.value })}
                  placeholder="就诊事项，例如 复诊 / 抽血"
                  value={appointmentForm.title}
                />
                <input
                  className="rounded-2xl border border-slate-200 px-4 py-3 outline-none"
                  onChange={(event) => setAppointmentForm({ ...appointmentForm, visitAt: event.target.value })}
                  type="date"
                  value={appointmentForm.visitAt}
                />
                <textarea
                  className="rounded-2xl border border-slate-200 px-4 py-3 outline-none"
                  onChange={(event) => setAppointmentForm({ ...appointmentForm, note: event.target.value })}
                  placeholder="备注，可选"
                  value={appointmentForm.note}
                />
                <button className="rounded-2xl bg-rose-600 px-4 py-4 font-black text-white disabled:opacity-60" disabled={isSaving} type="submit">
                  保存就诊时间
                </button>
              </div>
            </form>
          </div>
        ) : null}

        {showDoseSheet ? (
          <div className="fixed inset-0 z-30 flex items-end bg-slate-950/30 px-4 pb-4" onClick={() => setShowDoseSheet(false)}>
            <section
              className="scroll-area max-h-[88dvh] w-full overflow-y-auto rounded-[2rem] bg-white p-5 shadow-2xl"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="mb-4 flex items-start justify-between">
                <div>
                  <p className="text-sm font-bold text-slate-400">记录吃药</p>
                  <h2 className="mt-1 text-2xl font-black">{formatDateLabel(selectedDate)}</h2>
                </div>
                <button className="rounded-full bg-slate-100 px-3 py-1 text-sm font-bold" onClick={() => setShowDoseSheet(false)} type="button">
                  关闭
                </button>
              </div>

              <div className="grid gap-3">
                {medications.length > 0 ? (
                  medications.map((medication) => (
                    <button
                      className="flex items-center justify-between rounded-2xl border border-slate-100 bg-slate-50 px-4 py-4 text-left disabled:opacity-60"
                      disabled={isSaving}
                      key={medication.id}
                      onClick={() => void confirmDose(medication)}
                      type="button"
                    >
                      <span className="flex items-center gap-3">
                        <span className="h-4 w-4 rounded-full" style={{ backgroundColor: medication.color }} />
                        <span className="font-black">{medication.name}</span>
                      </span>
                      <span className="text-sm font-bold text-slate-500">
                        {medication.defaultDose}
                        {medication.unit}
                      </span>
                    </button>
                  ))
                ) : (
                  <button
                    className="rounded-2xl bg-slate-950 px-4 py-4 font-black text-white"
                    onClick={() => {
                      setShowDoseSheet(false);
                      setShowAddMedicine(true);
                    }}
                    type="button"
                  >
                    先添加常用药物
                  </button>
                )}
              </div>

              {(selectedDay?.records ?? []).length > 0 ? (
                <div className="mt-5 border-t border-slate-100 pt-4">
                  <p className="mb-2 text-sm font-bold text-slate-400">当天已记录</p>
                  <div className="grid gap-2">
                    {selectedDay?.records.map((record) => (
                      <div className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 px-4 py-3 text-sm" key={record.id}>
                        <span className="flex items-center gap-2 font-bold">
                          <span className="h-3 w-3 rounded-full" style={{ backgroundColor: record.medication.color }} />
                          {record.medication.name}
                        </span>
                        <span className="flex items-center gap-3">
                          <span className="text-slate-500">{formatTime(record.takenAt)}</span>
                          <button
                            className="rounded-full bg-rose-50 px-3 py-1 text-xs font-black text-rose-600 disabled:opacity-50"
                            disabled={isSaving}
                            onClick={() => void deleteDose(record.id)}
                            type="button"
                          >
                            删除
                          </button>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </section>
          </div>
        ) : null}
      </div>
    </main>
  );
}
