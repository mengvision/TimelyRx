export type OcrLine = {
  text: string;
  confidence?: number | null;
  box?: number[][];
  x?: number;
  y?: number;
};

export type MetricForMatching = {
  id: string;
  name: string;
  unit: string;
};

export type OcrImageSize = {
  width: number;
  height: number;
};

export type MetricOcrCandidate = {
  metricId: string;
  name: string;
  unit: string;
  value: string;
  confidence: number | null;
  rawText: string;
  warnings: string[];
};

const aliasGroups = [
  ["白细胞", "白细胞计数", "WBC"],
  ["红细胞", "红细胞计数", "RBC"],
  ["血红蛋白", "血色素", "HGB", "Hb"],
  ["血小板", "血小板计数", "PLT"],
  ["中性粒细胞", "中性粒细胞绝对值", "NEUT"],
  ["淋巴细胞", "淋巴细胞绝对值", "LYMPH"],
  ["谷丙转氨酶", "丙氨酸氨基转移酶", "ALT"],
  ["谷草转氨酶", "天门冬氨酸氨基转移酶", "AST"],
  ["总胆红素", "TBIL"],
  ["直接胆红素", "DBIL"],
  ["间接胆红素", "IBIL"],
  ["肌酐", "CREA", "Cr"],
  ["尿素", "尿素氮", "BUN"],
  ["尿酸", "UA"],
  ["空腹血糖", "葡萄糖", "GLU"],
  ["糖化血红蛋白", "HbA1c"],
  ["总胆固醇", "TC"],
  ["甘油三酯", "TG"],
  ["高密度脂蛋白胆固醇", "HDL-C", "HDL"],
  ["低密度脂蛋白胆固醇", "LDL-C", "LDL"],
  ["C反应蛋白", "CRP"],
  ["促甲状腺激素", "TSH"],
  ["游离甲状腺素", "FT4"],
  ["游离三碘甲状腺原氨酸", "FT3"],
];

const noiseWords = ["报告", "检验", "检查", "医院", "姓名", "性别", "年龄", "日期", "科室", "医生", "审核", "标本", "水印"];
const unitPattern =
  /(10\^?\d+\s*\/\s*[A-Za-z]+|[xX×]\s*10\^?\d+\s*\/\s*[A-Za-z]+|mmol\/L|umol\/L|μmol\/L|µmol\/L|mg\/L|mg\/dL|g\/L|ng\/mL|pg\/mL|mIU\/L|IU\/L|U\/L|fL|pg|%|mmHg|次\/分|bpm)/i;
const valuePattern = /[<>]?\s*[+-]?(?:\d+\.\d+|\d+)(?![\d/-])/g;
const hasValuePattern = /[<>]?\s*[+-]?(?:\d+\.\d+|\d+)(?![\d/-])/;

function normalizeToken(value: string) {
  return value
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/[（）()【】\[\]{}:：,，.。·\-_/]/g, "");
}

function normalizeLine(value: string) {
  return value
    .replace(/[|｜]/g, " ")
    .replace(/[：:]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function buildAliasMap(metrics: MetricForMatching[]) {
  const aliasToMetric = new Map<string, MetricForMatching>();

  for (const metric of metrics) {
    aliasToMetric.set(normalizeToken(metric.name), metric);
  }

  for (const group of aliasGroups) {
    const matchedMetric = group.map(normalizeToken).map((alias) => aliasToMetric.get(alias)).find(Boolean);
    if (!matchedMetric) {
      continue;
    }

    for (const alias of group) {
      aliasToMetric.set(normalizeToken(alias), matchedMetric);
    }
  }

  return aliasToMetric;
}

function findKnownMetric(name: string, metrics: MetricForMatching[], aliasToMetric: Map<string, MetricForMatching>) {
  const normalizedName = normalizeToken(name);
  const exactMatch = aliasToMetric.get(normalizedName);
  if (exactMatch) {
    return exactMatch;
  }

  return metrics.find((metric) => {
    const metricName = normalizeToken(metric.name);
    return normalizedName.includes(metricName) || metricName.includes(normalizedName);
  });
}

function cleanMetricName(rawName: string) {
  return rawName
    .replace(/[↑↓*★▲▼]/g, "")
    .replace(/^\d+\s*/, "")
    .replace(/\b(结果|项目|名称|单位|参考范围|提示|英文名|检验项目)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function extractValue(line: string) {
  const matches = Array.from(line.matchAll(valuePattern));

  for (const match of matches) {
    const value = match[0].replace(/\s+/g, "");
    const start = match.index ?? 0;
    const prefix = line.slice(0, start).trim();
    const suffix = line.slice(start + match[0].length);

    if (!/[A-Za-z\u4e00-\u9fa5]/.test(prefix)) {
      continue;
    }

    if (/\d{2,4}\s*[-/年]\s*\d{1,2}/.test(`${value}${suffix.slice(0, 8)}`)) {
      continue;
    }

    return { value, start, end: start + match[0].length };
  }

  return null;
}

function extractUnit(line: string, valueEnd: number, fallback?: string) {
  const afterValue = line.slice(valueEnd, valueEnd + 40);
  const unitMatch = afterValue.match(unitPattern) ?? line.match(unitPattern);
  return unitMatch?.[0].replace(/\s+/g, "") ?? fallback ?? "";
}

function averageConfidence(lines: OcrLine[]) {
  const scores = lines.map((line) => line.confidence).filter((score): score is number => typeof score === "number" && Number.isFinite(score));
  if (scores.length === 0) {
    return null;
  }

  return Number((scores.reduce((sum, score) => sum + score, 0) / scores.length).toFixed(3));
}

function mergeBoxes(lines: OcrLine[]) {
  const points = lines.flatMap((line) => line.box ?? []);
  if (points.length === 0) {
    return undefined;
  }

  const xValues = points.map((point) => point[0]);
  const yValues = points.map((point) => point[1]);
  const left = Math.min(...xValues);
  const right = Math.max(...xValues);
  const top = Math.min(...yValues);
  const bottom = Math.max(...yValues);

  return [
    [left, top],
    [right, top],
    [right, bottom],
    [left, bottom],
  ];
}

function lineBoxSize(line: OcrLine) {
  const points = line.box ?? [];
  if (points.length === 0) {
    return { width: 0, height: 0 };
  }

  const xValues = points.map((point) => point[0]);
  const yValues = points.map((point) => point[1]);
  return {
    width: Math.max(0, Math.max(...xValues) - Math.min(...xValues)),
    height: Math.max(0, Math.max(...yValues) - Math.min(...yValues)),
  };
}

export function filterUsefulOcrLines(lines: OcrLine[], imageSize?: OcrImageSize | null) {
  return lines.filter((line) => {
    const text = normalizeLine(line.text);
    if (!text) {
      return false;
    }

    const effectiveText = text.replace(/[^\p{Script=Han}A-Za-z0-9.<>+-]/gu, "");
    if (!effectiveText) {
      return false;
    }

    const { width, height } = lineBoxSize(line);
    const confidence = line.confidence ?? 1;
    if (!imageSize || width <= 0 || height <= 0) {
      return confidence >= 0.55 || effectiveText.length >= 2;
    }

    const expectedWidth = effectiveText.length * height * 0.55;
    const coverage = expectedWidth / width;
    const isWideSparseLine = width > imageSize.width * 0.5 && coverage < 0.25 && confidence < 0.85;

    return !isWideSparseLine;
  });
}

export function groupMetricOcrLines(lines: OcrLine[]) {
  return lines
    .map((line) => ({ ...line, text: normalizeLine(line.text) }))
    .filter((line) => line.text)
    .sort((a, b) => (a.y ?? 0) - (b.y ?? 0) || (a.x ?? 0) - (b.x ?? 0))
    .reduce<OcrLine[]>((rows, line) => {
      const previous = rows[rows.length - 1];
      if (previous && typeof previous.y === "number" && typeof line.y === "number" && Math.abs(previous.y - line.y) <= 12) {
        const mergedBox = mergeBoxes([previous, line]);
        previous.text = `${previous.text} ${line.text}`;
        previous.confidence = averageConfidence([previous, line]);
        previous.box = mergedBox;
        previous.x = mergedBox?.[0]?.[0] ?? previous.x;
        previous.y = mergedBox?.[0]?.[1] ?? previous.y;
        return rows;
      }

      rows.push(line);
      return rows;
    }, []);
}

export function parseMetricOcrLines(lines: OcrLine[], metrics: MetricForMatching[]) {
  const aliasToMetric = buildAliasMap(metrics);
  const candidates: MetricOcrCandidate[] = [];
  const seen = new Set<string>();

  for (const line of groupMetricOcrLines(lines)) {
    const text = normalizeLine(line.text);
    if (!text || (noiseWords.some((word) => text.includes(word)) && !hasValuePattern.test(text))) {
      continue;
    }

    valuePattern.lastIndex = 0;
    const valueMatch = extractValue(text);
    if (!valueMatch) {
      continue;
    }

    const rawName = cleanMetricName(text.slice(0, valueMatch.start));
    if (!rawName || rawName.length < 2) {
      continue;
    }

    const matchedMetric = findKnownMetric(rawName, metrics, aliasToMetric);
    const unit = extractUnit(text, valueMatch.end, matchedMetric?.unit);
    const warnings: string[] = [];
    const confidence = typeof line.confidence === "number" ? Number(line.confidence.toFixed(3)) : null;

    if (confidence !== null && confidence < 0.78) {
      warnings.push("识别置信度偏低，请核对");
    }
    if (!unit) {
      warnings.push("未识别到单位");
    }
    if (!matchedMetric) {
      warnings.push("未匹配到已有指标，将作为新指标");
    }
    if (/[~-]|至/.test(text.slice(valueMatch.end))) {
      warnings.push("同一行含参考范围，请确认数值");
    }

    const candidate: MetricOcrCandidate = {
      metricId: matchedMetric?.id ?? "",
      name: matchedMetric?.name ?? rawName,
      unit,
      value: valueMatch.value.replace(/^</, "").replace(/^>/, ""),
      confidence,
      rawText: text,
      warnings,
    };
    const key = `${candidate.metricId || normalizeToken(candidate.name)}:${candidate.value}`;
    if (!seen.has(key)) {
      seen.add(key);
      candidates.push(candidate);
    }
  }

  return candidates;
}
