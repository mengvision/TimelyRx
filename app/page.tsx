"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { OcrLine } from "@/lib/metric-ocr";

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

type MetricEntry = {
  metricId: string;
  name: string;
  unit: string;
  value: string;
  referenceRange?: string;
  confidence?: number | null;
  rawText?: string;
  warnings?: string[];
};

type MetricOcrCandidate = MetricEntry & {
  confidence: number | null;
  rawText: string;
  warnings: string[];
};

type MetricOcrResponse = {
  imageSize: {
    width: number;
    height: number;
  } | null;
  rawLineCount: number;
  rawLines: OcrLine[];
  candidates: MetricOcrCandidate[];
  error?: string;
};

type OcrSelectionRole = "name" | "value" | "reference";

type OcrPairSelection = {
  pairNumber: number;
  nameLine?: OcrLine;
  nameLineKey?: string;
  valueLine?: OcrLine;
  valueLineKey?: string;
  referenceLine?: OcrLine;
  referenceLineKey?: string;
};

type OcrBoxStyle = {
  left: string;
  top: string;
  width: string;
  height: string;
};

type OcrBoxBounds = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

type OcrBoxEditMode = "move" | "nw" | "ne" | "sw" | "se";

type OcrBoxEdit = {
  lineIndex: number;
  mode: OcrBoxEditMode;
  startX: number;
  startY: number;
  originalBounds: OcrBoxBounds;
  previousLine: OcrLine;
  previousKey: string;
};

type OcrPairingProfile = {
  nameX: number;
  valueX: number;
  referenceX: number;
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
const ocrPairingProfileKey = "timelyrx:ocr-pairing-profile";
const ocrValuePattern = /[<>]?\s*[+-]?(?:\d+\.\d+|\d+)(?![\d/-])/;
const ocrUnitPattern =
  /(10\^?\d+\s*\/\s*[A-Za-z]+|[xX×]\s*10\^?\d+\s*\/\s*[A-Za-z]+|mmol\/L|umol\/L|μmol\/L|µmol\/L|mg\/L|mg\/dL|g\/L|ng\/mL|pg\/mL|mIU\/L|IU\/L|U\/L|fL|pg|%|mmHg|次\/分|bpm)/i;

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

function emptyMetricEntry(metric?: HealthMetric): MetricEntry {
  return {
    metricId: metric?.id ?? "",
    name: metric?.name ?? "",
    unit: metric?.unit ?? "",
    value: "",
    referenceRange: "",
  };
}

function normalizeMetricName(value: string) {
  return value
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/[（）()【】\[\]{}:：,，.。·\-_/]/g, "");
}

function cleanOcrName(value: string) {
  return value
    .replace(/[↑↓*★▲▼]/g, "")
    .replace(/^\d+\s*/, "")
    .replace(/\b(结果|项目|名称|单位|参考范围|提示|英文名|检验项目)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function extractOcrValueAndReferenceRange(text: string, fallbackUnit = "") {
  const valueMatch = text.match(ocrValuePattern);
  const unitMatch = text.match(ocrUnitPattern);
  const value = valueMatch?.[0].replace(/\s+/g, "").replace(/^</, "").replace(/^>/, "") ?? "";

  return {
    value,
    referenceRange: valueMatch ? text.slice((valueMatch.index ?? 0) + valueMatch[0].length).trim() : text.trim(),
    unit: unitMatch?.[0].replace(/\s+/g, "") ?? fallbackUnit,
  };
}

function matchMetricByName(name: string, metrics: HealthMetric[]) {
  const normalizedName = normalizeMetricName(name);
  return metrics.find((metric) => {
    const metricName = normalizeMetricName(metric.name);
    return normalizedName === metricName || normalizedName.includes(metricName) || metricName.includes(normalizedName);
  });
}

function loadOcrPairingProfile() {
  try {
    const value = window.localStorage.getItem(ocrPairingProfileKey);
    return value ? (JSON.parse(value) as OcrPairingProfile) : null;
  } catch {
    return null;
  }
}

function saveOcrPairingProfile(profile: OcrPairingProfile) {
  window.localStorage.setItem(ocrPairingProfileKey, JSON.stringify(profile));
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
  const [successNotice, setSuccessNotice] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isRecognizingReport, setIsRecognizingReport] = useState(false);
  const [ocrSummary, setOcrSummary] = useState("");
  const [ocrError, setOcrError] = useState("");
  const [reportImageFile, setReportImageFile] = useState<File | null>(null);
  const [reportImageUrl, setReportImageUrl] = useState("");
  const [reportOcrLines, setReportOcrLines] = useState<OcrLine[]>([]);
  const [reportOcrImageSize, setReportOcrImageSize] = useState<{ width: number; height: number } | null>(null);
  const [ocrSelectionRole, setOcrSelectionRole] = useState<OcrSelectionRole>("name");
  const [currentOcrPairNumber, setCurrentOcrPairNumber] = useState(1);
  const [ocrPairSelections, setOcrPairSelections] = useState<OcrPairSelection[]>([]);
  const [activeOcrLineKey, setActiveOcrLineKey] = useState("");
  const [ocrBoxEdit, setOcrBoxEdit] = useState<OcrBoxEdit | null>(null);
  const [isAdjustingOcrBox, setIsAdjustingOcrBox] = useState(false);
  const calendarScrollerRef = useRef<HTMLDivElement | null>(null);
  const reportImageFrameRef = useRef<HTMLDivElement | null>(null);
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

  useEffect(() => {
    if (!reportImageUrl) {
      return;
    }

    return () => URL.revokeObjectURL(reportImageUrl);
  }, [reportImageUrl]);

  useEffect(() => {
    if (!successNotice) {
      return;
    }

    const timer = window.setTimeout(() => setSuccessNotice(""), 3200);
    return () => window.clearTimeout(timer);
  }, [successNotice]);

  const dashboard = dashboards[month];
  const monthDays = dashboard?.days ?? [];
  const takenCount = monthDays.filter((day) => day.date.startsWith(month) && day.hasDose).length;

  const dayByDate = new Map<string, DashboardDay>();
  for (const visibleDashboard of Object.values(dashboards)) {
    for (const day of visibleDashboard.days) {
      dayByDate.set(day.date, day);
    }
  }
  const selectedDay = dayByDate.get(selectedDate);
  const hasDrawableOcrBoxes = reportOcrLines.some((line) => lineBoxStyle(line));
  const activeOcrLine = reportOcrLines
    .map((line, index) => ({ line, index, key: lineKey(line, index) }))
    .find((entry) => entry.key === activeOcrLineKey);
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
          const metricUnit = entry.unit || extractOcrValueAndReferenceRange(entry.referenceRange ?? "").unit || "未识别单位";
          if (!entry.name) {
            throw new Error("新增指标需要填写名称");
          }

          const response = await fetch("/api/metrics", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: entry.name, unit: metricUnit }),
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
          note: entry.referenceRange,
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
      setSuccessNotice(`落库成功，已保存 ${savedCount} 项指标记录`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "保存失败");
    } finally {
      setIsSaving(false);
    }
  }

  async function importReportImage(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    setIsRecognizingReport(true);
    setOcrSummary("");
    setOcrError("");
    setReportImageFile(file);
    setReportOcrLines([]);
    setReportOcrImageSize(null);
    setOcrPairSelections([]);
    setCurrentOcrPairNumber(1);
    setOcrSelectionRole("name");
    setActiveOcrLineKey("");
    setReportImageUrl(URL.createObjectURL(file));
    setMessage("");

    try {
      const formData = new FormData();
      formData.append("image", file);

      const response = await fetch("/api/metric-ocr", {
        method: "POST",
        body: formData,
      });
      const data = (await response.json()) as MetricOcrResponse;

      if (!response.ok) {
        throw new Error(data.error ?? "OCR 识别失败");
      }

      if (data.rawLines.length === 0) {
        throw new Error("没有识别到文本，请换一张更完整的截图");
      }

      setReportOcrLines(data.rawLines);
      setReportOcrImageSize(data.imageSize);
      const learnedPairs = buildPairsFromProfile(data.rawLines, data.imageSize, loadOcrPairingProfile());
      setOcrPairSelections(learnedPairs);
      syncEntriesFromPairs(learnedPairs);
      setCurrentOcrPairNumber(learnedPairs.length + 1);
      setOcrSummary(
        learnedPairs.length > 0
          ? `已按上次配对习惯自动匹配 ${learnedPairs.length} 组，请核对后保存`
          : `已识别 ${data.rawLineCount} 行文本，请在原图上点选指标行`,
      );
    } catch (error) {
      setOcrError(error instanceof Error ? error.message : "OCR 识别失败");
    } finally {
      setIsRecognizingReport(false);
      event.target.value = "";
    }
  }

  function lineKey(line: OcrLine, index: number) {
    return `${index}:${line.text}`;
  }

  function lineBounds(line: OcrLine): OcrBoxBounds | null {
    if (!line.box || line.box.length === 0) {
      return null;
    }

    const xValues = line.box.map((point) => point[0]);
    const yValues = line.box.map((point) => point[1]);
    return {
      left: Math.min(...xValues),
      top: Math.min(...yValues),
      right: Math.max(...xValues),
      bottom: Math.max(...yValues),
    };
  }

  function lineCenter(line: OcrLine) {
    const bounds = lineBounds(line);
    if (!bounds) {
      return null;
    }

    return {
      x: (bounds.left + bounds.right) / 2,
      y: (bounds.top + bounds.bottom) / 2,
      height: bounds.bottom - bounds.top,
    };
  }

  function rememberOcrPairingProfile(pairs: OcrPairSelection[]) {
    if (!reportOcrImageSize) {
      return;
    }

    const completePairs = pairs
      .map((pair) => ({
        name: pair.nameLine ? lineCenter(pair.nameLine) : null,
        value: pair.valueLine ? lineCenter(pair.valueLine) : null,
        reference: pair.referenceLine ? lineCenter(pair.referenceLine) : null,
      }))
      .filter((pair): pair is { name: { x: number; y: number; height: number }; value: { x: number; y: number; height: number }; reference: { x: number; y: number; height: number } } =>
        Boolean(pair.name && pair.value && pair.reference),
      );

    if (completePairs.length === 0) {
      return;
    }

    saveOcrPairingProfile({
      nameX: completePairs.reduce((sum, pair) => sum + pair.name.x / reportOcrImageSize.width, 0) / completePairs.length,
      valueX: completePairs.reduce((sum, pair) => sum + pair.value.x / reportOcrImageSize.width, 0) / completePairs.length,
      referenceX: completePairs.reduce((sum, pair) => sum + pair.reference.x / reportOcrImageSize.width, 0) / completePairs.length,
    });
  }

  function buildPairsFromProfile(lines: OcrLine[], imageSize: { width: number; height: number } | null, profile: OcrPairingProfile | null) {
    if (!imageSize || !profile) {
      return [];
    }

    const rows: Array<Array<{ line: OcrLine; index: number; center: { x: number; y: number; height: number } }>> = [];
    for (const [index, line] of lines.entries()) {
      const center = lineCenter(line);
      if (!center) {
        continue;
      }

      const row = rows.find((candidate) => Math.abs(candidate[0].center.y - center.y) <= Math.max(candidate[0].center.height, center.height) * 1.5);
      if (row) {
        row.push({ line, index, center });
      } else {
        rows.push([{ line, index, center }]);
      }
    }

    const targets = {
      name: profile.nameX * imageSize.width,
      value: profile.valueX * imageSize.width,
      reference: profile.referenceX * imageSize.width,
    };

    const pairs: OcrPairSelection[] = [];
    for (const [rowIndex, row] of rows.entries()) {
      const unused = [...row];
      const takeNearest = (targetX: number) => {
        if (unused.length === 0) {
          return undefined;
        }

        const nearest = unused.sort((a, b) => Math.abs(a.center.x - targetX) - Math.abs(b.center.x - targetX))[0];
        unused.splice(unused.indexOf(nearest), 1);
        return nearest;
      };
      const name = takeNearest(targets.name);
      const value = takeNearest(targets.value);
      const reference = takeNearest(targets.reference);

      if (name && value && reference) {
        pairs.push({
          pairNumber: rowIndex + 1,
          nameLine: name.line,
          nameLineKey: lineKey(name.line, name.index),
          valueLine: value.line,
          valueLineKey: lineKey(value.line, value.index),
          referenceLine: reference.line,
          referenceLineKey: lineKey(reference.line, reference.index),
        });
      }
    }

    return pairs;
  }

  function lineBoxStyle(line: OcrLine): OcrBoxStyle | null {
    if (!reportOcrImageSize) {
      return null;
    }

    const bounds = lineBounds(line);
    if (!bounds) {
      return null;
    }

    const left = Math.max(0, bounds.left);
    const top = Math.max(0, bounds.top);
    const right = Math.min(reportOcrImageSize.width, bounds.right);
    const bottom = Math.min(reportOcrImageSize.height, bounds.bottom);

    return {
      left: `${(left / reportOcrImageSize.width) * 100}%`,
      top: `${(top / reportOcrImageSize.height) * 100}%`,
      width: `${Math.max(((right - left) / reportOcrImageSize.width) * 100, 2)}%`,
      height: `${Math.max(((bottom - top) / reportOcrImageSize.height) * 100, 2)}%`,
    };
  }

  function lineFromBounds(line: OcrLine, bounds: OcrBoxBounds): OcrLine {
    return {
      ...line,
      box: [
        [bounds.left, bounds.top],
        [bounds.right, bounds.top],
        [bounds.right, bounds.bottom],
        [bounds.left, bounds.bottom],
      ],
      x: bounds.left,
      y: bounds.top,
    };
  }

  function clampBounds(bounds: OcrBoxBounds) {
    if (!reportOcrImageSize) {
      return bounds;
    }

    const left = Math.max(0, Math.min(bounds.left, reportOcrImageSize.width - 4));
    const top = Math.max(0, Math.min(bounds.top, reportOcrImageSize.height - 4));
    const right = Math.min(reportOcrImageSize.width, Math.max(bounds.right, left + 4));
    const bottom = Math.min(reportOcrImageSize.height, Math.max(bounds.bottom, top + 4));

    return { left, top, right, bottom };
  }

  function pointerToImagePoint(event: React.PointerEvent) {
    const frame = reportImageFrameRef.current;
    if (!frame || !reportOcrImageSize) {
      return null;
    }

    const rect = frame.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * reportOcrImageSize.width,
      y: ((event.clientY - rect.top) / rect.height) * reportOcrImageSize.height,
    };
  }

  function boundsIou(a: OcrBoxBounds, b: OcrBoxBounds) {
    const intersectionLeft = Math.max(a.left, b.left);
    const intersectionTop = Math.max(a.top, b.top);
    const intersectionRight = Math.min(a.right, b.right);
    const intersectionBottom = Math.min(a.bottom, b.bottom);
    const intersection = Math.max(0, intersectionRight - intersectionLeft) * Math.max(0, intersectionBottom - intersectionTop);
    const areaA = Math.max(0, a.right - a.left) * Math.max(0, a.bottom - a.top);
    const areaB = Math.max(0, b.right - b.left) * Math.max(0, b.bottom - b.top);
    const union = areaA + areaB - intersection;

    return union > 0 ? intersection / union : 1;
  }

  async function cropLineImage(line: OcrLine) {
    if (!reportImageFile || !reportOcrImageSize || !line.box || line.box.length === 0) {
      return null;
    }

    const image = new Image();
    const objectUrl = URL.createObjectURL(reportImageFile);
    try {
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error("读取原图失败"));
        image.src = objectUrl;
      });

      const xValues = line.box.map((point) => point[0]);
      const yValues = line.box.map((point) => point[1]);
      const scaleX = image.naturalWidth / reportOcrImageSize.width;
      const scaleY = image.naturalHeight / reportOcrImageSize.height;
      const cropX = Math.max(0, Math.min(...xValues) * scaleX);
      const cropY = Math.max(0, Math.min(...yValues) * scaleY);
      const cropWidth = Math.min(image.naturalWidth - cropX, (Math.max(...xValues) - Math.min(...xValues)) * scaleX);
      const cropHeight = Math.min(image.naturalHeight - cropY, (Math.max(...yValues) - Math.min(...yValues)) * scaleY);

      if (cropWidth <= 0 || cropHeight <= 0) {
        return null;
      }

      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(cropWidth);
      canvas.height = Math.ceil(cropHeight);
      const context = canvas.getContext("2d");
      if (!context) {
        return null;
      }

      context.drawImage(image, cropX, cropY, cropWidth, cropHeight, 0, 0, canvas.width, canvas.height);
      return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  function buildEntryFromPair(pair: OcrPairSelection): MetricEntry | null {
    if (!pair.nameLine && !pair.valueLine && !pair.referenceLine) {
      return null;
    }

    const rawName = cleanOcrName(pair.nameLine?.text ?? "");
    const matchedMetric = rawName ? matchMetricByName(rawName, metrics) : undefined;
    const valueText = extractOcrValueAndReferenceRange(pair.valueLine?.text ?? "");
    const referenceText = pair.referenceLine?.text.trim() ?? "";
    const referenceData = extractOcrValueAndReferenceRange(referenceText, matchedMetric?.unit ?? "");
    const warnings: string[] = [];

    if (!pair.nameLine) {
      warnings.push("缺少指标名称，请继续点选名称");
    }
    if (!pair.valueLine) {
      warnings.push("缺少数值，请继续点选数值");
    }
    if (!pair.referenceLine) {
      warnings.push("缺少参考范围，请继续点选参考范围");
    }
    if (pair.valueLine && !valueText.value) {
      warnings.push("未能从数值框中识别数值，请手动填写");
    }
    if (pair.referenceLine && !referenceText) {
      warnings.push("未识别到参考范围，请手动填写");
    }
    if (pair.nameLine && !matchedMetric) {
      warnings.push("未匹配到已有指标，保存后将创建新指标");
    }

    return {
      metricId: matchedMetric?.id ?? "",
      name: matchedMetric?.name ?? rawName,
      unit: referenceData.unit || matchedMetric?.unit || "",
      value: valueText.value,
      referenceRange: referenceText,
      confidence: pair.valueLine?.confidence ?? pair.referenceLine?.confidence ?? pair.nameLine?.confidence ?? null,
      rawText: [pair.nameLine?.text, pair.valueLine?.text, pair.referenceLine?.text].filter(Boolean).join(" | "),
      warnings,
    };
  }

  function syncEntriesFromPairs(pairs: OcrPairSelection[]) {
    const entries = pairs
      .slice()
      .sort((a, b) => a.pairNumber - b.pairNumber)
      .map((pair) => buildEntryFromPair(pair))
      .filter((entry): entry is MetricEntry => Boolean(entry));
    setMetricEntries(entries);
  }

  function selectOcrLine(line: OcrLine, index: number) {
    const key = lineKey(line, index);
    const nextPairs = [...ocrPairSelections];
    const pairIndex = nextPairs.findIndex((pair) => pair.pairNumber === currentOcrPairNumber);
    const pair = pairIndex >= 0 ? { ...nextPairs[pairIndex] } : { pairNumber: currentOcrPairNumber };

    if (ocrSelectionRole === "name") {
      pair.nameLine = line;
      pair.nameLineKey = key;
      setOcrSelectionRole("value");
    } else if (ocrSelectionRole === "value") {
      pair.valueLine = line;
      pair.valueLineKey = key;
      setOcrSelectionRole("reference");
    } else {
      pair.referenceLine = line;
      pair.referenceLineKey = key;
    }

    if (pairIndex >= 0) {
      nextPairs[pairIndex] = pair;
    } else {
      nextPairs.push(pair);
    }

    setOcrPairSelections(nextPairs);
    syncEntriesFromPairs(nextPairs);
    rememberOcrPairingProfile(nextPairs);

    if (pair.nameLine && pair.valueLine && pair.referenceLine) {
      setOcrSummary(`第 ${pair.pairNumber} 组已配对，可切换到第 ${pair.pairNumber + 1} 组继续点选`);
    } else {
      const roleLabel = ocrSelectionRole === "name" ? "指标名称" : ocrSelectionRole === "value" ? "数值" : "参考范围";
      setOcrSummary(`已为第 ${pair.pairNumber} 组选中${roleLabel}，请继续点选剩余项`);
    }
  }

  function addNextOcrPair() {
    const nextNumber = Math.max(currentOcrPairNumber + 1, ...ocrPairSelections.map((pair) => pair.pairNumber + 1), 1);
    setCurrentOcrPairNumber(nextNumber);
    setOcrSelectionRole("name");
    setOcrSummary(`正在点选第 ${nextNumber} 组，请先选择指标名称`);
  }

  function getLineSelection(key: string) {
    for (const pair of ocrPairSelections) {
      if (pair.nameLineKey === key) {
        return { pairNumber: pair.pairNumber, role: "name" as const };
      }
      if (pair.valueLineKey === key) {
        return { pairNumber: pair.pairNumber, role: "value" as const };
      }
      if (pair.referenceLineKey === key) {
        return { pairNumber: pair.pairNumber, role: "reference" as const };
      }
    }

    return null;
  }

  function replaceLineInPairs(lineKeyToReplace: string, nextLine: OcrLine, nextKey: string) {
    const nextPairs = ocrPairSelections.map((pair) => ({
      ...pair,
      nameLine: pair.nameLineKey === lineKeyToReplace ? nextLine : pair.nameLine,
      nameLineKey: pair.nameLineKey === lineKeyToReplace ? nextKey : pair.nameLineKey,
      valueLine: pair.valueLineKey === lineKeyToReplace ? nextLine : pair.valueLine,
      valueLineKey: pair.valueLineKey === lineKeyToReplace ? nextKey : pair.valueLineKey,
      referenceLine: pair.referenceLineKey === lineKeyToReplace ? nextLine : pair.referenceLine,
      referenceLineKey: pair.referenceLineKey === lineKeyToReplace ? nextKey : pair.referenceLineKey,
    }));
    setOcrPairSelections(nextPairs);
    syncEntriesFromPairs(nextPairs);
    rememberOcrPairingProfile(nextPairs);
  }

  async function recognizeAdjustedLine(lineIndex: number, nextLine: OcrLine, previousKey: string) {
    const croppedImage = await cropLineImage(nextLine);
    if (!croppedImage) {
      return nextLine;
    }

    const formData = new FormData();
    formData.append("image", croppedImage, "ocr-crop.png");
    const response = await fetch("/api/metric-ocr", {
      method: "POST",
      body: formData,
    });
    const data = (await response.json()) as MetricOcrResponse;

    if (!response.ok) {
      throw new Error(data.error ?? "重新识别失败");
    }

    const recognizedText = data.rawLines.map((line) => line.text).join(" ").trim();
    const confidenceScores = data.rawLines
      .map((line) => line.confidence)
      .filter((score): score is number => typeof score === "number" && Number.isFinite(score));
    const recognizedLine = {
      ...nextLine,
      text: recognizedText || nextLine.text,
      confidence:
        confidenceScores.length > 0 ? confidenceScores.reduce((sum, score) => sum + score, 0) / confidenceScores.length : nextLine.confidence,
    };

    const nextKey = lineKey(recognizedLine, lineIndex);
    setReportOcrLines((current) => current.map((line, index) => (index === lineIndex ? recognizedLine : line)));
    replaceLineInPairs(previousKey, recognizedLine, nextKey);
    setActiveOcrLineKey(nextKey);
    return recognizedLine;
  }

  function startOcrBoxEdit(event: React.PointerEvent, line: OcrLine, index: number, mode: OcrBoxEditMode) {
    const bounds = lineBounds(line);
    const point = pointerToImagePoint(event);
    if (!bounds || !point) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    reportImageFrameRef.current?.setPointerCapture(event.pointerId);
    const key = lineKey(line, index);
    setActiveOcrLineKey(key);
    setOcrBoxEdit({
      lineIndex: index,
      mode,
      startX: point.x,
      startY: point.y,
      originalBounds: bounds,
      previousLine: line,
      previousKey: key,
    });
  }

  function updateOcrBoxEdit(event: React.PointerEvent) {
    if (!ocrBoxEdit) {
      return;
    }

    const point = pointerToImagePoint(event);
    if (!point) {
      return;
    }

    event.preventDefault();
    const deltaX = point.x - ocrBoxEdit.startX;
    const deltaY = point.y - ocrBoxEdit.startY;
    const original = ocrBoxEdit.originalBounds;
    let nextBounds: OcrBoxBounds;

    if (ocrBoxEdit.mode === "move") {
      nextBounds = {
        left: original.left + deltaX,
        top: original.top + deltaY,
        right: original.right + deltaX,
        bottom: original.bottom + deltaY,
      };
    } else {
      nextBounds = {
        left: ocrBoxEdit.mode.includes("w") ? original.left + deltaX : original.left,
        top: ocrBoxEdit.mode.includes("n") ? original.top + deltaY : original.top,
        right: ocrBoxEdit.mode.includes("e") ? original.right + deltaX : original.right,
        bottom: ocrBoxEdit.mode.includes("s") ? original.bottom + deltaY : original.bottom,
      };
    }

    const nextLine = lineFromBounds(ocrBoxEdit.previousLine, clampBounds(nextBounds));
    setReportOcrLines((current) => current.map((line, index) => (index === ocrBoxEdit.lineIndex ? nextLine : line)));
  }

  async function finishOcrBoxEdit() {
    if (!ocrBoxEdit) {
      return;
    }

    const currentLine = reportOcrLines[ocrBoxEdit.lineIndex];
    const currentBounds = currentLine ? lineBounds(currentLine) : null;
    setOcrBoxEdit(null);
    if (!currentLine || !currentBounds) {
      return;
    }

    const nextKey = lineKey(currentLine, ocrBoxEdit.lineIndex);
    replaceLineInPairs(ocrBoxEdit.previousKey, currentLine, nextKey);
    setActiveOcrLineKey(nextKey);

    const iou = boundsIou(ocrBoxEdit.originalBounds, currentBounds);
    if (iou >= 0.5) {
      setOcrSummary(`候选框已调整，IOU ${iou.toFixed(2)}，未触发重新识别`);
      return;
    }

    setIsAdjustingOcrBox(true);
    setOcrSummary(`候选框 IOU ${iou.toFixed(2)}，正在重新识别该区域...`);
    try {
      await recognizeAdjustedLine(ocrBoxEdit.lineIndex, currentLine, ocrBoxEdit.previousKey);
      setOcrSummary("已根据调整后的候选框重新识别，请继续点选或核对表单");
    } catch (error) {
      setOcrError(error instanceof Error ? error.message : "重新识别失败");
    } finally {
      setIsAdjustingOcrBox(false);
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
      {successNotice ? (
        <div className="fixed left-1/2 top-4 z-50 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 rounded-2xl bg-emerald-600 px-4 py-3 text-sm font-black text-white shadow-2xl shadow-emerald-200">
          {successNotice}
        </div>
      ) : null}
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
                    setOcrSummary("");
                    setOcrError("");
                    setReportImageFile(null);
                    setReportImageUrl("");
                    setReportOcrLines([]);
                    setReportOcrImageSize(null);
                    setOcrPairSelections([]);
                    setCurrentOcrPairNumber(1);
                    setOcrSelectionRole("name");
                    setActiveOcrLineKey("");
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
              <div className="mt-4 rounded-2xl border border-dashed border-cyan-200 bg-cyan-50/60 p-3">
                <label className="block cursor-pointer rounded-xl bg-white px-4 py-3 text-center text-sm font-black text-cyan-700 shadow-sm">
                  {isRecognizingReport ? "正在识别截图..." : "OCR 识别药单/检查单截图"}
                  <input
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    disabled={isRecognizingReport || isSaving}
                    onChange={(event) => void importReportImage(event)}
                    type="file"
                  />
                </label>
                <p className="mt-2 text-xs font-bold leading-5 text-cyan-700">
                  识别后会在原图上标出文本行，点选指标行后再核对保存。首次识别需要加载 OCR 模型，可能会稍慢。
                </p>
                {ocrSummary ? <p className="mt-2 text-xs font-black text-slate-700">{ocrSummary}</p> : null}
                {ocrError ? <p className="mt-2 rounded-xl bg-rose-50 px-3 py-2 text-xs font-black leading-5 text-rose-700">{ocrError}</p> : null}
              </div>
              {reportOcrLines.length > 0 ? (
                <div className="mt-4 rounded-2xl bg-white p-3 shadow-sm">
                  <p className="text-xs font-black text-slate-400">点选设置</p>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    <button
                      className={`rounded-xl px-3 py-2 text-sm font-black ${
                        ocrSelectionRole === "name" ? "bg-cyan-600 text-white" : "bg-cyan-50 text-cyan-800"
                      }`}
                      onClick={() => setOcrSelectionRole("name")}
                      type="button"
                    >
                      指标名称
                    </button>
                    <button
                      className={`rounded-xl px-3 py-2 text-sm font-black ${
                        ocrSelectionRole === "value" ? "bg-orange-500 text-white" : "bg-orange-50 text-orange-800"
                      }`}
                      onClick={() => setOcrSelectionRole("value")}
                      type="button"
                    >
                      数值
                    </button>
                    <button
                      className={`rounded-xl px-3 py-2 text-sm font-black ${
                        ocrSelectionRole === "reference" ? "bg-violet-600 text-white" : "bg-violet-50 text-violet-800"
                      }`}
                      onClick={() => setOcrSelectionRole("reference")}
                      type="button"
                    >
                      参考范围
                    </button>
                  </div>
                  <div className="mt-3 flex items-center gap-2 overflow-x-auto pb-1">
                    {Array.from({ length: Math.max(currentOcrPairNumber, ocrPairSelections.length + 1) }, (_, index) => index + 1).map((pairNumber) => (
                      <button
                        className={`h-9 min-w-9 rounded-full text-sm font-black ${
                          currentOcrPairNumber === pairNumber ? "bg-slate-950 text-white" : "bg-slate-100 text-slate-700"
                        }`}
                        key={pairNumber}
                        onClick={() => setCurrentOcrPairNumber(pairNumber)}
                        type="button"
                      >
                        {pairNumber}
                      </button>
                    ))}
                    <button className="rounded-full bg-slate-100 px-3 py-2 text-sm font-black text-slate-700" onClick={addNextOcrPair} type="button">
                      新增组
                    </button>
                  </div>
                  <p className="mt-2 text-xs font-bold leading-5 text-slate-500">
                    当前第 {currentOcrPairNumber} 组，点选为{ocrSelectionRole === "name" ? "指标名称" : ocrSelectionRole === "value" ? "数值" : "参考范围"}。
                  </p>
                </div>
              ) : null}
              {reportImageUrl ? (
                <div className="mt-4 rounded-2xl bg-slate-950 p-2">
                  <div
                    className="relative overflow-hidden rounded-xl bg-white touch-none"
                    onPointerMove={updateOcrBoxEdit}
                    onPointerUp={() => void finishOcrBoxEdit()}
                    onPointerCancel={() => void finishOcrBoxEdit()}
                    ref={reportImageFrameRef}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- object URL preview keeps OCR overlay aligned with the uploaded file. */}
                    <img alt="OCR 原图预览" className="block w-full select-none" src={reportImageUrl} />
                    {reportOcrLines.map((line, index) => {
                      const style = lineBoxStyle(line);
                      const key = lineKey(line, index);
                      const selection = getLineSelection(key);

                      if (!style) {
                        return null;
                      }

                      const isActive = activeOcrLineKey === key;

                      return (
                        <div
                          className={`absolute rounded border-2 text-left text-[10px] font-black leading-none transition ${
                            selection?.role === "name"
                              ? "border-cyan-500 bg-cyan-400/35 text-cyan-950"
                              : selection?.role === "value"
                                ? "border-orange-500 bg-orange-400/35 text-orange-950"
                              : selection?.role === "reference"
                                ? "border-violet-500 bg-violet-400/35 text-violet-950"
                                : ocrSelectionRole === "name"
                                  ? "border-cyan-400 bg-cyan-300/20 text-cyan-950 active:bg-cyan-300/40"
                                : ocrSelectionRole === "value"
                                  ? "border-orange-400 bg-orange-300/20 text-orange-950 active:bg-orange-300/40"
                                  : "border-violet-400 bg-violet-300/20 text-violet-950 active:bg-violet-300/40"
                          } ${isActive ? "ring-2 ring-white" : ""}`}
                          key={key}
                          onClick={() => {
                            setActiveOcrLineKey(key);
                            selectOcrLine(line, index);
                          }}
                          role="button"
                          style={style}
                          tabIndex={0}
                          title={line.text}
                        >
                          {selection ? (
                            <span className="absolute -left-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full bg-slate-950 text-[10px] text-white">
                              {selection.pairNumber}
                            </span>
                          ) : null}
                          {isActive ? (
                            <>
                              <span
                                className="absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 cursor-move rounded-full bg-slate-950/80 px-2 py-1 text-[10px] text-white"
                                onPointerDown={(event) => startOcrBoxEdit(event, line, index, "move")}
                              >
                                移动
                              </span>
                              {(["nw", "ne", "sw", "se"] as const).map((mode) => (
                                <span
                                  className={`absolute z-20 h-4 w-4 rounded-full border-2 border-white bg-slate-950 ${
                                    mode === "nw"
                                      ? "-left-2 -top-2 cursor-nwse-resize"
                                      : mode === "ne"
                                        ? "-right-2 -top-2 cursor-nesw-resize"
                                      : mode === "sw"
                                        ? "-bottom-2 -left-2 cursor-nesw-resize"
                                        : "-bottom-2 -right-2 cursor-nwse-resize"
                                  }`}
                                  key={mode}
                                  onPointerDown={(event) => startOcrBoxEdit(event, line, index, mode)}
                                />
                              ))}
                            </>
                          ) : null}
                          <span className="sr-only">{line.text}</span>
                        </div>
                      );
                    })}
                  </div>
                  <p className="mt-2 px-1 text-xs font-bold leading-5 text-white/80">蓝色是指标名称，橙色是数值，紫色是参考范围，同一个数字表示一组。</p>
                  {activeOcrLine ? (
                    <div className="mt-2 rounded-xl bg-white p-2">
                      <p className="text-xs font-bold text-slate-500">正在编辑候选框：{activeOcrLine.line.text}</p>
                      <p className="mt-2 text-xs font-bold leading-5 text-slate-400">
                        拖动框内“移动”可调整位置，拖动四个角点可改大小；松手后若新旧框 IOU 低于 0.5，会裁剪该区域重新 OCR。
                      </p>
                      {isAdjustingOcrBox ? <p className="mt-2 text-xs font-black text-cyan-700">正在重新识别局部区域...</p> : null}
                    </div>
                  ) : null}
                  {!hasDrawableOcrBoxes && reportOcrLines.length > 0 ? (
                    <div className="mt-2 grid gap-2">
                      {reportOcrLines.map((line, index) => {
                        const key = lineKey(line, index);
                        const selection = getLineSelection(key);

                        return (
                          <button
                            className={`rounded-xl px-3 py-2 text-left text-xs font-bold ${
                              selection?.role === "name"
                                ? "bg-cyan-100 text-cyan-800"
                                : selection?.role === "value"
                                  ? "bg-orange-100 text-orange-800"
                                : selection?.role === "reference"
                                  ? "bg-violet-100 text-violet-800"
                                  : "bg-white text-slate-700"
                            }`}
                            key={key}
                            onClick={() => {
                              setActiveOcrLineKey(key);
                              selectOcrLine(line, index);
                            }}
                            type="button"
                          >
                            {selection ? `${selection.pairNumber}. ` : ""}
                            {line.text}
                          </button>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              ) : null}
              <div className="mt-4 grid gap-3">
                {metricEntries.map((entry, index) => (
                  <div className="rounded-2xl bg-slate-50 p-3" key={`${entry.metricId}-${entry.name}-${index}`}>
                    <div className="grid grid-cols-[1fr_96px] gap-2">
                      {entry.metricId ? (
                        <div className="rounded-xl bg-white px-3 py-3">
                          <p className="text-sm font-black text-slate-950">{entry.name}</p>
                          <p className="text-xs font-bold text-slate-400">单位：{entry.unit}</p>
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
                        step="any"
                        type="number"
                        value={entry.value}
                      />
                    </div>
                    <input
                      className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold outline-none"
                      onChange={(event) => {
                        const next = [...metricEntries];
                        const parsedUnit = extractOcrValueAndReferenceRange(event.target.value, entry.unit).unit;
                        next[index] = { ...entry, referenceRange: event.target.value, unit: parsedUnit };
                        setMetricEntries(next);
                      }}
                      placeholder="参考范围（例如 4.0-10.0 10^9/L）"
                      value={entry.referenceRange ?? ""}
                    />
                    {entry.rawText || (entry.warnings?.length ?? 0) > 0 ? (
                      <div className="mt-2 rounded-xl bg-white px-3 py-2 text-xs font-bold leading-5">
                        {entry.rawText ? <p className="text-slate-400">原文：{entry.rawText}</p> : null}
                        {entry.warnings?.map((warning) => (
                          <p className="text-amber-600" key={warning}>
                            {warning}
                          </p>
                        ))}
                      </div>
                    ) : null}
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
                        <span className="flex min-w-0 items-center gap-2 font-bold">
                          <span className="h-3 w-3 rounded-full" style={{ backgroundColor: record.medication.color }} />
                          <span className="truncate">{record.medication.name}</span>
                          <span className="shrink-0 text-slate-500">
                            {record.amount}
                            {record.unit}
                          </span>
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
