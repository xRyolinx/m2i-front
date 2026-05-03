"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { apiGet, apiSend } from "@/lib/api";

type EntryType = "PA" | "PLACEBO_SPIKED" | "ACCURACY_CAS_B";

type ProductRef = { id: string; name: string; type: string };

type TestEntry = {
  id: string;
  testId: string;
  type: EntryType;
  levelPercentage: number;
  repetitionIndex: number;
  peWeight: number | null;
  signalYi: number;
};

type TestLevelConcentration = {
  id: string;
  testId: string;
  type: EntryType;
  levelPercentage: number;
  realConcentration: number;
};

type TestDetail = {
  id: string;
  productId: string;
  analystName: string;
  standardSignal: number | null;
  standardConc: number | null;
  purityPercent: number | null;
  volumetricFlaskVolume: number | null;
  additionalDilutionFactor: number | null;
  labTemperature: number | null;
  labHumidity: number | null;
  createdAt: string;
  updatedAt: string;
  product: ProductRef;
  entries: TestEntry[];
  levelConcentrations: TestLevelConcentration[];
};

type PaRow = TestEntry & {
  realConcentration: number;
  yiMean: number;
  yiHatPA: number;
  xiPrime: number;
  bj: number;
};

type PcRow = TestEntry & {
  realConcentration: number;
  yiMean: number;
  yiHatPC: number;
  yiPA: number;
  bi: number;
};

type AccuracyRow = TestEntry & {
  pe: number;
  concCalculated: number;
  xiIntroduced: number;
  recovery: number;
  yPrimeGlobal: number;
  siGlobal: number;
  rsdGlobal: number;
  yiLevelMean?: number;
};

type Point = { x: number; y: number };

type Regression = {
  a: number;
  b: number;
  r: number;
  r2: number;
  points: Point[]; // aggregated points used for regression
};

type RowWithLevel = { levelPercentage: number };

function groupRowsByLevelForRowSpan<T extends RowWithLevel>(rows: T[]) {
  const out: Array<{ row: T; isLevelStart: boolean; levelRowSpan: number }> = [];
  for (let i = 0; i < rows.length; ) {
    const level = rows[i].levelPercentage;
    let j = i + 1;
    while (j < rows.length && rows[j].levelPercentage === level) j++;
    const span = j - i;
    for (let k = i; k < j; k++) {
      out.push({ row: rows[k], isLevelStart: k === i, levelRowSpan: span });
    }
    i = j;
  }
  return out;
}

function mean(values: number[]) {
  if (values.length === 0) return NaN;
  return values.reduce((s, v) => s + v, 0) / values.length;
}

function stdevSample(values: number[]) {
  if (values.length < 2) return NaN;
  const m = mean(values);
  let sumSq = 0;
  for (const v of values) sumSq += (v - m) * (v - m);
  return Math.sqrt(sumSq / (values.length - 1));
}

function rsdPercent(values: number[]) {
  const m = mean(values);
  const sd = stdevSample(values);
  if (!Number.isFinite(m) || !Number.isFinite(sd) || m === 0) return NaN;
  return (sd / m) * 100;
}

function pearsonR(points: Point[]) {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const xBar = mean(xs);
  const yBar = mean(ys);

  let num = 0;
  let denX = 0;
  let denY = 0;
  for (const p of points) {
    const dx = p.x - xBar;
    const dy = p.y - yBar;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }

  const den = Math.sqrt(denX * denY);
  if (!Number.isFinite(den) || den === 0) return NaN;
  return num / den;
}

function regressionLeastSquares(points: Point[]): Regression {
  // y = a*x + b
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const xBar = mean(xs);
  const yBar = mean(ys);

  let sxx = 0;
  let sxy = 0;
  for (const p of points) {
    const dx = p.x - xBar;
    sxx += dx * dx;
    sxy += dx * (p.y - yBar);
  }

  const a = sxx === 0 ? NaN : sxy / sxx;
  const b = Number.isFinite(a) ? yBar - a * xBar : NaN;
  const r = pearsonR(points);
  const r2 = Number.isFinite(r) ? r * r : NaN;

  return { a, b, r, r2, points };
}

function groupMeanByLevel(entries: TestEntry[], levelConcs: TestLevelConcentration[]) {
  const concMap = new Map<string, number>();
  for (const lc of levelConcs) {
    concMap.set(`${lc.type}|${lc.levelPercentage}`, lc.realConcentration);
  }

  const groups = new Map<number, { xs: number[]; ys: number[] }>();
  for (const e of entries) {
    const g = groups.get(e.levelPercentage) ?? { xs: [], ys: [] };
    const xi = concMap.get(`${e.type}|${e.levelPercentage}`) ?? 0;
    g.xs.push(xi);
    g.ys.push(e.signalYi);
    groups.set(e.levelPercentage, g);
  }

  const points: Point[] = [];
  for (const [level, g] of Array.from(groups.entries()).sort((a, b) => a[0] - b[0])) {
    points.push({ x: mean(g.xs), y: mean(g.ys) });
  }

  return points;
}

function groupMeanSignalByLevel(entries: TestEntry[]) {
  const groups = new Map<number, number[]>();
  for (const e of entries) {
    const arr = groups.get(e.levelPercentage) ?? [];
    arr.push(e.signalYi);
    groups.set(e.levelPercentage, arr);
  }

  const meanMap = new Map<number, number>();
  for (const [level, arr] of groups.entries()) {
    meanMap.set(level, mean(arr));
  }
  return meanMap;
}

function groupRsdByLevel(entries: TestEntry[]) {
  const groups = new Map<number, number[]>();
  for (const e of entries) {
    const arr = groups.get(e.levelPercentage) ?? [];
    arr.push(e.signalYi);
    groups.set(e.levelPercentage, arr);
  }

  const rsdMap = new Map<number, number>();
  for (const [level, arr] of groups.entries()) {
    rsdMap.set(level, rsdPercent(arr));
  }
  return rsdMap;
}

function groupMeanValueByLevel<T>(rows: Array<{ levelPercentage: number } & T>, pick: (row: T) => number) {
  const groups = new Map<number, number[]>();
  for (const r of rows) {
    const arr = groups.get(r.levelPercentage) ?? [];
    arr.push(pick(r));
    groups.set(r.levelPercentage, arr);
  }

  const meanMap = new Map<number, number>();
  for (const [level, arr] of groups.entries()) {
    meanMap.set(level, mean(arr));
  }
  return meanMap;
}

function formatDate(iso: string) {
  try {
    return new Date(iso).toLocaleString("fr-FR");
  } catch {
    return iso;
  }
}

function fmt(n: number, digits = 4) {
  if (!Number.isFinite(n)) return "—";
  return n.toLocaleString("fr-FR", {
    maximumFractionDigits: digits,
  });
}

function SvgChart({
  width,
  height,
  pointsA,
  pointsB,
  lineA,
  lineB,
}: {
  width: number;
  height: number;
  pointsA: Point[];
  pointsB: Point[];
  lineA: { a: number; b: number };
  lineB: { a: number; b: number };
}) {
  const allPts = [...pointsA, ...pointsB];
  if (allPts.length === 0) {
    return (
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto">
        <rect x={0} y={0} width={width} height={height} fill="white" />
        <text x={width / 2} y={height / 2} textAnchor="middle" fill="#71717a" fontSize={14}>
          Pas de données
        </text>
      </svg>
    );
  }
  const xs = allPts.map((p) => p.x);
  const ys = allPts.map((p) => p.y);
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);
  const yMin = Math.min(...ys);
  const yMax = Math.max(...ys);

  const padLeft = 56;
  const padRight = 24;
  const padTop = 24;
  const padBottom = 46;
  const w = width;
  const h = height;

  function sx(x: number) {
    const span = xMax - xMin || 1;
    return padLeft + ((x - xMin) / span) * (w - padLeft - padRight);
  }
  function sy(y: number) {
    const span = yMax - yMin || 1;
    return h - padBottom - ((y - yMin) / span) * (h - padTop - padBottom);
  }

  const x0 = xMin;
  const x1 = xMax;
  const yA0 = lineA.a * x0 + lineA.b;
  const yA1 = lineA.a * x1 + lineA.b;
  const yB0 = lineB.a * x0 + lineB.b;
  const yB1 = lineB.a * x1 + lineB.b;

  const tickCount = 5;
  const xTicks = Array.from({ length: tickCount }, (_, i) => xMin + (i * (xMax - xMin)) / (tickCount - 1));
  const yTicks = Array.from({ length: tickCount }, (_, i) => yMin + (i * (yMax - yMin)) / (tickCount - 1));

  const axisColor = "#a1a1aa";
  const gridColor = "#f4f4f5";

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto">
      <rect x={0} y={0} width={w} height={h} fill="white" />
      <rect
        x={padLeft}
        y={padTop}
        width={w - padLeft - padRight}
        height={h - padTop - padBottom}
        fill="none"
        stroke="#e4e4e7"
      />

      {/* grid + ticks */}
      {xTicks.map((xt, i) => (
        <g key={`xt-${i}`}>
          <line
            x1={sx(xt)}
            y1={padTop}
            x2={sx(xt)}
            y2={h - padBottom}
            stroke={gridColor}
            strokeWidth={1}
          />
          <line x1={sx(xt)} y1={h - padBottom} x2={sx(xt)} y2={h - padBottom + 6} stroke={axisColor} />
          <text x={sx(xt)} y={h - 18} textAnchor="middle" fill="#71717a" fontSize={11}>
            {fmt(xt, 3)}
          </text>
        </g>
      ))}
      {yTicks.map((yt, i) => (
        <g key={`yt-${i}`}>
          <line
            x1={padLeft}
            y1={sy(yt)}
            x2={w - padRight}
            y2={sy(yt)}
            stroke={gridColor}
            strokeWidth={1}
          />
          <line x1={padLeft - 6} y1={sy(yt)} x2={padLeft} y2={sy(yt)} stroke={axisColor} />
          <text x={padLeft - 10} y={sy(yt) + 4} textAnchor="end" fill="#71717a" fontSize={11}>
            {fmt(yt, 1)}
          </text>
        </g>
      ))}

      {/* axes labels */}
      <text x={(padLeft + (w - padRight)) / 2} y={h - 6} textAnchor="middle" fill="#52525b" fontSize={12}>
        Concentration réelle (Xi réel) %
      </text>
      <text
        x={14}
        y={(padTop + (h - padBottom)) / 2}
        textAnchor="middle"
        fill="#52525b"
        fontSize={12}
        transform={`rotate(-90 14 ${(padTop + (h - padBottom)) / 2})`}
      >
        Signal (Yi)
      </text>

      {/* lines */}
      {Number.isFinite(lineA.a) && Number.isFinite(lineA.b) ? (
        <line
          x1={sx(x0)}
          y1={sy(yA0)}
          x2={sx(x1)}
          y2={sy(yA1)}
          stroke="#18181b"
          strokeWidth={2}
        />
      ) : null}
      {Number.isFinite(lineB.a) && Number.isFinite(lineB.b) ? (
        <line
          x1={sx(x0)}
          y1={sy(yB0)}
          x2={sx(x1)}
          y2={sy(yB1)}
          stroke="#0ea5e9"
          strokeWidth={2}
        />
      ) : null}

      {/* points */}
      {pointsA.map((p, idx) => (
        <circle key={`a-${idx}`} cx={sx(p.x)} cy={sy(p.y)} r={4} fill="#18181b" />
      ))}
      {pointsB.map((p, idx) => (
        <circle key={`b-${idx}`} cx={sx(p.x)} cy={sy(p.y)} r={4} fill="#0ea5e9" />
      ))}
    </svg>
  );
}

function SvgResidualsChart({
  width,
  height,
  pointsA,
  pointsB,
}: {
  width: number;
  height: number;
  pointsA: Point[];
  pointsB: Point[];
}) {
  const allPts = [...pointsA, ...pointsB];
  if (allPts.length === 0) {
    return (
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto">
        <rect x={0} y={0} width={width} height={height} fill="white" />
        <text x={width / 2} y={height / 2} textAnchor="middle" fill="#71717a" fontSize={14}>
          Pas de données
        </text>
      </svg>
    );
  }

  const xs = allPts.map((p) => p.x);
  const ys = allPts.map((p) => p.y);
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);
  const yMin = Math.min(...ys);
  const yMax = Math.max(...ys);

  const padLeft = 56;
  const padRight = 24;
  const padTop = 24;
  const padBottom = 46;
  const w = width;
  const h = height;

  function sx(x: number) {
    const span = xMax - xMin || 1;
    return padLeft + ((x - xMin) / span) * (w - padLeft - padRight);
  }
  function sy(y: number) {
    const span = yMax - yMin || 1;
    return h - padBottom - ((y - yMin) / span) * (h - padTop - padBottom);
  }

  const tickCount = 5;
  const xTicks = Array.from({ length: tickCount }, (_, i) => xMin + (i * (xMax - xMin)) / (tickCount - 1));
  const yTicks = Array.from({ length: tickCount }, (_, i) => yMin + (i * (yMax - yMin)) / (tickCount - 1));

  const axisColor = "#a1a1aa";
  const gridColor = "#f4f4f5";
  const y0 = 0;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto">
      <rect x={0} y={0} width={w} height={h} fill="white" />
      <rect
        x={padLeft}
        y={padTop}
        width={w - padLeft - padRight}
        height={h - padTop - padBottom}
        fill="none"
        stroke="#e4e4e7"
      />

      {/* grid + ticks */}
      {xTicks.map((xt, i) => (
        <g key={`xt-r-${i}`}>
          <line x1={sx(xt)} y1={padTop} x2={sx(xt)} y2={h - padBottom} stroke={gridColor} strokeWidth={1} />
          <line x1={sx(xt)} y1={h - padBottom} x2={sx(xt)} y2={h - padBottom + 6} stroke={axisColor} />
          <text x={sx(xt)} y={h - 18} textAnchor="middle" fill="#71717a" fontSize={11}>
            {fmt(xt, 3)}
          </text>
        </g>
      ))}
      {yTicks.map((yt, i) => (
        <g key={`yt-r-${i}`}>
          <line x1={padLeft} y1={sy(yt)} x2={w - padRight} y2={sy(yt)} stroke={gridColor} strokeWidth={1} />
          <line x1={padLeft - 6} y1={sy(yt)} x2={padLeft} y2={sy(yt)} stroke={axisColor} />
          <text x={padLeft - 10} y={sy(yt) + 4} textAnchor="end" fill="#71717a" fontSize={11}>
            {fmt(yt, 2)}
          </text>
        </g>
      ))}

      {/* axes labels */}
      <text x={(padLeft + (w - padRight)) / 2} y={h - 6} textAnchor="middle" fill="#52525b" fontSize={12}>
        Concentration réelle (Xi réel) %
      </text>
      <text
        x={14}
        y={(padTop + (h - padBottom)) / 2}
        textAnchor="middle"
        fill="#52525b"
        fontSize={12}
        transform={`rotate(-90 14 ${(padTop + (h - padBottom)) / 2})`}
      >
        Résidu (Yi - Ŷi)
      </text>

      {/* zero line */}
      {Number.isFinite(y0) ? (
        <line x1={sx(xMin)} y1={sy(y0)} x2={sx(xMax)} y2={sy(y0)} stroke="#18181b" strokeWidth={1} />
      ) : null}

      {/* points */}
      {pointsA.map((p, idx) => (
        <circle key={`ra-${idx}`} cx={sx(p.x)} cy={sy(p.y)} r={3} fill="#18181b" />
      ))}
      {pointsB.map((p, idx) => (
        <circle key={`rb-${idx}`} cx={sx(p.x)} cy={sy(p.y)} r={3} fill="#0ea5e9" />
      ))}
    </svg>
  );
}

export default function TestDetailPage() {
  const params = useParams<{ testId: string }>();
  const testId = params.testId;

  const [test, setTest] = useState<TestDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  type AssistantCommand = { action: string; target: string; content: string };
  type AssistantResponse = { commands: AssistantCommand[]; end: boolean };

  const [assistantOpen, setAssistantOpen] = useState(false);
  const [assistantLoading, setAssistantLoading] = useState(false);
  const [assistantError, setAssistantError] = useState<string | null>(null);
  const [assistantResponse, setAssistantResponse] = useState<AssistantResponse | null>(null);
  const [assistantAutoTriggeredForTest, setAssistantAutoTriggeredForTest] = useState<string | null>(null);
  const [accuracyAssistantLoading, setAccuracyAssistantLoading] = useState(false);
  const [accuracyAssistantError, setAccuracyAssistantError] = useState<string | null>(null);
  const [accuracyAssistantResponse, setAccuracyAssistantResponse] = useState<AssistantResponse | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiGet<TestDetail>(`/api/tests/${testId}`)
      .then((data) => {
        if (!cancelled) setTest(data);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      });

    return () => {
      cancelled = true;
    };
  }, [testId]);

  const { pa, pc } = useMemo(() => {
    const entries = test?.entries ?? [];
    const levelConcs = test?.levelConcentrations ?? [];

    const concMap = new Map<string, number>();
    for (const lc of levelConcs) {
      concMap.set(`${lc.type}|${lc.levelPercentage}`, lc.realConcentration);
    }

    const paEntries = entries.filter((e) => e.type === "PA");
    const pcEntries = entries.filter((e) => e.type === "PLACEBO_SPIKED");

    const paPoints = groupMeanByLevel(paEntries, levelConcs);
    const pcPoints = groupMeanByLevel(pcEntries, levelConcs);

    const paReg = regressionLeastSquares(paPoints);
    const pcReg = regressionLeastSquares(pcPoints);

    const paMeanYByLevel = groupMeanSignalByLevel(paEntries);
    const pcMeanYByLevel = groupMeanSignalByLevel(pcEntries);

    const paRsdByLevel = groupRsdByLevel(paEntries);
    const pcRsdByLevel = groupRsdByLevel(pcEntries);

    const paPerInjection: PaRow[] = paEntries.map((e) => {
      const xi = concMap.get(`PA|${e.levelPercentage}`) ?? 0;
      const yMean = paMeanYByLevel.get(e.levelPercentage) ?? NaN;
      const yHatPA = paReg.a * xi + paReg.b;
      const xip = (e.signalYi - paReg.b) / paReg.a;
      const bj = (xip / xi) * 100;
      return {
        ...e,
        realConcentration: xi,
        yiMean: yMean,
        yiHatPA: yHatPA,
        xiPrime: xip,
        bj,
      };
    });

    const pcPerInjection: PcRow[] = pcEntries.map((e) => {
      const xi = concMap.get(`PLACEBO_SPIKED|${e.levelPercentage}`) ?? 0;
      const yMean = pcMeanYByLevel.get(e.levelPercentage) ?? NaN;
      const y_pc = pcReg.a * xi + pcReg.b;
      const y_pa = paReg.a * xi + paReg.b;
      const bi = (e.signalYi / y_pa) * 100;
      return {
        ...e,
        realConcentration: xi,
        yiMean: yMean,
        yiHatPC: y_pc,
        yiPA: y_pa,
        bi,
      };
    });

    return {
      pa: {
        entries: paEntries,
        points: paPoints,
        reg: paReg,
        perInjection: paPerInjection,
        biasMean: mean(paPerInjection.map((x) => x.bj)),
        rsdByLevel: paRsdByLevel,
      },
      pc: {
        entries: pcEntries,
        points: pcPoints,
        reg: pcReg,
        perInjection: pcPerInjection,
        biasMean: mean(pcPerInjection.map((x) => x.bi)),
        rsdByLevel: pcRsdByLevel,
      },
    };
  }, [test]);

  const residuals = useMemo(() => {
    const paPts: Point[] = pa.perInjection.map((e) => {
      const yHat = pa.reg.a * e.realConcentration + pa.reg.b;
      return { x: e.realConcentration, y: e.signalYi - yHat };
    });

    const pcPts: Point[] = pc.perInjection.map((e) => {
      const yHat = pc.reg.a * e.realConcentration + pc.reg.b;
      return { x: e.realConcentration, y: e.signalYi - yHat };
    });

    return { pa: paPts, pc: pcPts };
  }, [pa.perInjection, pa.reg.a, pa.reg.b, pc.perInjection, pc.reg.a, pc.reg.b]);

  const statsReady = useMemo(() => {
    return (
      Number.isFinite(pa.reg.r2) &&
      Number.isFinite(pc.biasMean) &&
      Number.isFinite(pa.reg.a) &&
      Number.isFinite(pc.reg.a) &&
      pa.perInjection.length > 0 &&
      pc.perInjection.length > 0
    );
  }, [pa.reg.r2, pa.reg.a, pc.reg.a, pc.biasMean, pa.perInjection.length, pc.perInjection.length]);

  const compliance = useMemo(() => {
    const linearity = Number.isFinite(pa.reg.r2) && pa.reg.r2 >= 0.999;
    const bias = Number.isFinite(pc.biasMean) && pc.biasMean >= 98 && pc.biasMean <= 102;

    const rsds = [...pa.rsdByLevel.values(), ...pc.rsdByLevel.values()].filter((v) => Number.isFinite(v));
    const worstRsd = rsds.length ? Math.max(...rsds) : NaN;
    const reproducibility = Number.isFinite(worstRsd) && worstRsd <= 2;

    return { linearity, bias, reproducibility, worstRsd };
  }, [pa.reg.r2, pa.rsdByLevel, pc.biasMean, pc.rsdByLevel]);

  const assistantInsight = useMemo(() => {
    const cmds = assistantResponse?.commands ?? [];
    const text = cmds
      .map((c) => c.content)
      .filter((c) => Boolean(c && c.trim()))
      .join("\n\n");
    return text.length ? text : null;
  }, [assistantResponse]);

  const runAssistantAnalysis = useCallback(async () => {
    if (!test) return;
    setAssistantLoading(true);
    setAssistantError(null);
    try {
      const payload = {
        productType: test.product.type,
        paR2: pa.reg.r2,
        pcBiasMean: pc.biasMean,
        paSlope: pa.reg.a,
        pcSlope: pc.reg.a,
      };

      const res = await apiSend<AssistantResponse>(`/api/llm/analyze`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setAssistantResponse(res);
    } catch (e: unknown) {
      setAssistantError(e instanceof Error ? e.message : String(e));
    } finally {
      setAssistantLoading(false);
    }
  }, [test, pa.reg.r2, pc.biasMean, pa.reg.a, pc.reg.a]);

  // Auto-generate insight as soon as stats are ready.
  useEffect(() => {
    if (!test || !statsReady) return;
    if (assistantAutoTriggeredForTest === test.id) return;
    setAssistantAutoTriggeredForTest(test.id);
    void runAssistantAnalysis();
  }, [test, statsReady, assistantAutoTriggeredForTest, runAssistantAnalysis]);

  const paRows = useMemo(() => {
    const sorted = [...pa.perInjection].sort(
      (a, b) => a.levelPercentage - b.levelPercentage || a.repetitionIndex - b.repetitionIndex,
    );
    return groupRowsByLevelForRowSpan(sorted);
  }, [pa.perInjection]);

  const pcRows = useMemo(() => {
    const sorted = [...pc.perInjection].sort(
      (a, b) => a.levelPercentage - b.levelPercentage || a.repetitionIndex - b.repetitionIndex,
    );
    return groupRowsByLevelForRowSpan(sorted);
  }, [pc.perInjection]);

  const accuracy = useMemo(() => {
    const entries = test?.entries ?? [];
    const accuracyEntries = entries.filter((e) => e.type === "ACCURACY_CAS_B");
    const hasAccuracyEntries = accuracyEntries.length > 0;

    if (!hasAccuracyEntries) {
      return {
        hasAccuracyEntries: false,
        rows: [] as AccuracyRow[],
      };
    }

    const ss = Number(test?.standardSignal);
    const cstd = Number(test?.standardConc);
    const purity = Number(test?.purityPercent);
    const flaskVolume = Number(test?.volumetricFlaskVolume);
    const dilution = Number(test?.additionalDilutionFactor);

    const rowsBase = accuracyEntries.map((e) => {
      const pe = Number(e.peWeight);
      const xi =
        Number.isFinite(pe) &&
        pe > 0 &&
        Number.isFinite(purity) &&
        purity > 0 &&
        Number.isFinite(flaskVolume) &&
        flaskVolume > 0 &&
        Number.isFinite(dilution) &&
        dilution > 0
          ? (pe * (purity / 100)) / flaskVolume * dilution
          : NaN;
      const calcConc = Number.isFinite(ss) && ss > 0 && Number.isFinite(cstd) && cstd > 0 ? (e.signalYi / ss) * cstd : NaN;
      const recovery = Number.isFinite(calcConc) && Number.isFinite(xi) && xi > 0 ? (calcConc / xi) * 100 : NaN;
      return {
        e,
        pe,
        xi,
        calcConc,
        recovery,
      };
    });

    // Compute per-level and global recovery aggregates
    const allRecoveries = rowsBase.map((r) => r.recovery).filter((v) => Number.isFinite(v));

    const perLevelRecoveries = new Map<number, number[]>();
    for (const r of rowsBase) {
      const lvl = r.e.levelPercentage;
      const arr = perLevelRecoveries.get(lvl) ?? [];
      if (Number.isFinite(r.recovery)) arr.push(r.recovery);
      perLevelRecoveries.set(lvl, arr);
    }

    const perLevelMean = new Map<number, number>();
    for (const [lvl, arr] of perLevelRecoveries.entries()) {
      perLevelMean.set(lvl, mean(arr));
    }

    const globalMeanRecovery = mean(allRecoveries);
    const globalSd = stdevSample(allRecoveries);
    const globalRsd = (globalSd / globalMeanRecovery) * 100;

    const rows: AccuracyRow[] = rowsBase
      .map((r) => ({
        ...r.e,
        pe: r.pe,
        concCalculated: r.calcConc,
        xiIntroduced: r.xi,
        recovery: r.recovery,
        yiLevelMean: perLevelMean.get(r.e.levelPercentage) ?? NaN,
        yPrimeGlobal: globalMeanRecovery,
        siGlobal: globalSd,
        rsdGlobal: globalRsd,
      }))
      .sort((a, b) => a.levelPercentage - b.levelPercentage || a.repetitionIndex - b.repetitionIndex);

    return {
      hasAccuracyEntries: true,
      rows,
    };
  }, [test]);

  const accuracyRows = accuracy.rows;
  const accuracyRowsByLevel = useMemo(() => {
    const sorted = [...accuracyRows].sort(
      (a, b) => a.levelPercentage - b.levelPercentage || a.repetitionIndex - b.repetitionIndex,
    );
    return groupRowsByLevelForRowSpan(sorted);
  }, [accuracyRows]);

  const accuracyInsight = useMemo(() => {
    const cmds = accuracyAssistantResponse?.commands ?? [];
    const text = cmds
      .map((c) => c.content)
      .filter((c) => Boolean(c && c.trim()))
      .join("\n\n");
    return text.length ? text : null;
  }, [accuracyAssistantResponse]);

  const accuracyAnalysisSummary = useMemo(() => {
    if (!accuracy.hasAccuracyEntries || accuracyRows.length === 0) return "Aucune ligne d'exactitude disponible.";

    const perLevel = new Map<number, number[]>();
    const allRecoveries = accuracyRows
      .map((row) => row.recovery)
      .filter((value) => Number.isFinite(value));

    for (const row of accuracyRows) {
      const arr = perLevel.get(row.levelPercentage) ?? [];
      if (Number.isFinite(row.recovery)) arr.push(row.recovery);
      perLevel.set(row.levelPercentage, arr);
    }

    const globalMean = mean(allRecoveries);
    const globalSd = stdevSample(allRecoveries);
    const globalRsd = (globalSd / globalMean) * 100;

    const levelLines = Array.from(perLevel.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([level, values]) => {
        const meanRecovery = mean(values);
        return `Niveau ${level}%: Yi=${fmt(meanRecovery, 3)}%, n=${values.length}`;
      });

    return [
      `Y' = ${fmt(globalMean, 3)}% | SI = ${fmt(globalSd, 3)} | RSD = ${fmt(globalRsd, 3)}%`,
      ...levelLines,
    ].join("\n");
  }, [accuracy.hasAccuracyEntries, accuracyRows]);

  const runAccuracyAssistantAnalysis = useCallback(async () => {
    if (!test || !accuracy.hasAccuracyEntries) return;
    setAccuracyAssistantLoading(true);
    setAccuracyAssistantError(null);
    try {
      const payload = {
        productType: test.product.type,
        paR2: pa.reg.r2,
        pcBiasMean: pc.biasMean,
        paSlope: pa.reg.a,
        pcSlope: pc.reg.a,
        analysisScope: "accuracy",
        accuracySummary: accuracyAnalysisSummary,
      };

      const res = await apiSend<AssistantResponse>(`/api/llm/analyze`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setAccuracyAssistantResponse(res);
    } catch (e: unknown) {
      setAccuracyAssistantError(e instanceof Error ? e.message : String(e));
    } finally {
      setAccuracyAssistantLoading(false);
    }
  }, [test, accuracy.hasAccuracyEntries, pa.reg.r2, pc.biasMean, pa.reg.a, pc.reg.a, accuracyAnalysisSummary]);

  if (error) {
    return (
      <div className="max-w-5xl">
        <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
        <div className="mt-4">
          <Link href="/tests" className="text-sm text-zinc-600 hover:text-zinc-900">
            Retour historique
          </Link>
        </div>
      </div>
    );
  }

  if (!test) {
    return <div className="text-sm text-zinc-600">Chargement…</div>;
  }

  return (
    <div className="max-w-6xl">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Détail de test</h1>
          <p className="mt-1 text-sm text-zinc-600">
            {test.product.name} — {formatDate(test.createdAt)}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setAssistantOpen(true)}
            className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm font-medium text-zinc-900 hover:bg-zinc-50"
          >
            Analyser avec ValidAI Assistant
          </button>
          <Link
            href={`/products/${test.productId}/tests`}
            className="text-sm text-zinc-600 hover:text-zinc-900"
          >
            Historique produit
          </Link>
          <Link href="/tests" className="text-sm text-zinc-600 hover:text-zinc-900">
            Historique global
          </Link>
        </div>
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        <div className="rounded-md border border-zinc-200 p-4">
          <div className="text-xs text-zinc-500">Analyste</div>
          <div className="mt-1 text-sm font-medium text-zinc-900">{test.analystName}</div>
        </div>
        <div className="rounded-md border border-zinc-200 p-4">
          <div className="text-xs text-zinc-500">Standard (Cas B)</div>
          <div className="mt-1 text-sm font-medium text-zinc-900">
            Ystd: {test.standardSignal ?? "—"} | Cstd: {test.standardConc ?? "—"}
          </div>
          <div className="mt-2 text-xs text-zinc-600">
            Pureté: {test.purityPercent ?? "—"}% | Fiole: {test.volumetricFlaskVolume ?? "—"} | Dilution: {test.additionalDilutionFactor ?? "—"}
          </div>
        </div>
        <div className="rounded-md border border-zinc-200 p-4">
          <div className="text-xs text-zinc-500">Métadonnées</div>
          <div className="mt-1 text-sm text-zinc-700">
            T°: {test.labTemperature ?? "—"} | H: {test.labHumidity ?? "—"}
          </div>
        </div>
      </div>

      {/* Status Bar conformité (ICH) */}
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <div
          className={`px-3 py-1 rounded-full text-xs font-medium ${
            compliance.linearity ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"
          }`}
        >
          Linéarité: R²={fmt(pa.reg.r2, 6)} | Flag: {compliance.linearity ? "Conforme" : "Non conforme"}
        </div>
        <div
          className={`px-3 py-1 rounded-full text-xs font-medium ${
            compliance.bias ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"
          }`}
        >
          Effet matrice: Biais={fmt(pc.biasMean, 3)}% | Flag: {compliance.bias ? "Négligeable" : "Significatif"}
        </div>
        <div
          className={`px-3 py-1 rounded-full text-xs font-medium ${
            compliance.reproducibility ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"
          }`}
        >
          Précision: RSDmax={fmt(compliance.worstRsd, 3)}% | Flag: {compliance.reproducibility ? "Bonne" : "À optimiser"}
        </div>
        <div className="text-xs text-zinc-500">Critères: R² ≥ 0.999 ; Biais 98–102% ; RSD ≤ 2%</div>
      </div>

      <div className="mt-8 rounded-md border border-zinc-200 p-4">
        <div className="text-sm font-semibold">Droites de régression (PA vs Placebo chargé)</div>
        <div className="mt-1 text-xs text-zinc-600">
          Points = moyennes par niveau. Ligne noire = PA, ligne bleue = Placebo chargé.
        </div>
        <div className="mt-4">
          <SvgChart
            width={820}
            height={360}
            pointsA={pa.points}
            pointsB={pc.points}
            lineA={{ a: pa.reg.a, b: pa.reg.b }}
            lineB={{ a: pc.reg.a, b: pc.reg.b }}
          />
        </div>
      </div>

      <div className="mt-6 rounded-md border border-zinc-200 p-4">
        <div className="text-sm font-semibold">Analyse des résidus (Yi - Ŷi)</div>
        <div className="mt-1 text-xs text-zinc-600">
          Les points doivent être distribués aléatoirement autour de 0 pour confirmer que la linéarité n’est pas forcée.
        </div>
        <div className="mt-4">
          <SvgResidualsChart width={820} height={260} pointsA={residuals.pa} pointsB={residuals.pc} />
        </div>
        <div className="mt-2 text-xs text-zinc-500">Noir = PA, Bleu = Placebo chargé.</div>
      </div>

      <div className="mt-6 rounded-md border border-zinc-200 bg-zinc-50 p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="text-sm font-semibold">AI Insight</div>
          <button
            type="button"
            onClick={runAssistantAnalysis}
            disabled={assistantLoading}
            className="rounded-md border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-900 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:bg-zinc-100"
          >
            {assistantLoading ? "Génération…" : "Régénérer"}
          </button>
        </div>
        {assistantError ? (
          <div className="mt-3 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{assistantError}</div>
        ) : null}
        <div className="mt-2 whitespace-pre-wrap text-sm text-zinc-800">
          {assistantInsight ? assistantInsight : assistantLoading ? "Génération automatique en cours…" : "Génération automatique en attente…"}
        </div>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <div className="rounded-md border border-zinc-200 p-4">
          <div className="text-sm font-semibold">Test PA</div>

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="rounded-md border border-zinc-200 p-3">
              <div className="text-xs text-zinc-500">a</div>
              <div className="mt-1 text-sm font-medium">{fmt(pa.reg.a, 6)}</div>
            </div>
            <div className="rounded-md border border-zinc-200 p-3">
              <div className="text-xs text-zinc-500">b</div>
              <div className="mt-1 text-sm font-medium">{fmt(pa.reg.b, 6)}</div>
            </div>
            <div className="rounded-md border border-zinc-200 p-3">
              <div className="text-xs text-zinc-500">R</div>
              <div className="mt-1 text-sm font-medium">{fmt(pa.reg.r, 6)}</div>
            </div>
            <div className="rounded-md border border-zinc-200 p-3">
              <div className="text-xs text-zinc-500">R²</div>
              <div className="mt-1 text-sm font-medium">{fmt(pa.reg.r2, 6)}</div>
            </div>
          </div>

          <div className="mt-4 rounded-md border border-zinc-200 p-3">
            <div className="text-xs text-zinc-500">Biais moyen Bj (%)</div>
            <div className="mt-1 text-sm font-medium">{fmt(pa.biasMean, 4)}</div>
            <div className="mt-1 text-xs text-zinc-600">
              Bj (%) = (Xi′ / Xi réel) × 100 ; Xi′ = (Yi - b) / a
            </div>
          </div>

          <div className="mt-4 overflow-x-auto rounded-md border border-zinc-200">
            <table className="min-w-225 w-full text-sm">
              <thead className="bg-zinc-50 text-left text-zinc-600">
                <tr>
                  <th className="px-3 py-2 font-medium">Level</th>
                  <th className="px-3 py-2 font-medium">Concentration réelle (Xi réel) %</th>
                  <th className="px-3 py-2 font-medium">Signal (Yi)</th>
                  <th className="px-3 py-2 font-medium">Moyenne des Yi</th>
                  <th className="px-3 py-2 font-medium">RSD (%)</th>
                  <th className="px-3 py-2 font-medium">Xi′</th>
                  <th className="px-3 py-2 font-medium">Bj (%)</th>
                  <th className="px-3 py-2 font-medium">Biais moyen (%)</th>
                </tr>
              </thead>
              <tbody>
                {paRows.map(({ row: e, isLevelStart, levelRowSpan }, idx) => (
                  <tr key={e.id} className="border-t border-zinc-200">
                    {isLevelStart ? (
                      <td rowSpan={levelRowSpan} className="px-3 py-2 text-zinc-700 align-middle text-center font-medium">
                        {e.levelPercentage}
                      </td>
                    ) : null}
                    <td className="px-3 py-2 text-zinc-700">{fmt(e.realConcentration, 6)}</td>
                    <td className="px-3 py-2 text-zinc-700">{fmt(e.signalYi, 2)}</td>
                    {isLevelStart ? (
                      <td rowSpan={levelRowSpan} className="px-3 py-2 text-zinc-700 align-middle text-center">
                        {fmt(e.yiMean, 2)}
                      </td>
                    ) : null}
                    {isLevelStart ? (
                      <td rowSpan={levelRowSpan} className="px-3 py-2 text-zinc-700 align-middle text-center">
                        {fmt(pa.rsdByLevel.get(e.levelPercentage) ?? NaN, 3)}
                      </td>
                    ) : null}
                    <td className="px-3 py-2 text-zinc-700">{fmt(e.xiPrime, 6)}</td>
                    <td className="px-3 py-2 text-zinc-700">{fmt(e.bj, 3)}</td>
                    {idx === 0 ? (
                      <td rowSpan={paRows.length || 1} className="px-3 py-2 text-zinc-700 align-middle text-center font-medium">
                        {fmt(pa.biasMean, 3)}
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-md border border-zinc-200 p-4">
          <div className="text-sm font-semibold">Placebo chargé</div>

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="rounded-md border border-zinc-200 p-3">
              <div className="text-xs text-zinc-500">a′</div>
              <div className="mt-1 text-sm font-medium">{fmt(pc.reg.a, 6)}</div>
            </div>
            <div className="rounded-md border border-zinc-200 p-3">
              <div className="text-xs text-zinc-500">b′</div>
              <div className="mt-1 text-sm font-medium">{fmt(pc.reg.b, 6)}</div>
            </div>
            <div className="rounded-md border border-zinc-200 p-3">
              <div className="text-xs text-zinc-500">R</div>
              <div className="mt-1 text-sm font-medium">{fmt(pc.reg.r, 6)}</div>
            </div>
            <div className="rounded-md border border-zinc-200 p-3">
              <div className="text-xs text-zinc-500">R²</div>
              <div className="mt-1 text-sm font-medium">{fmt(pc.reg.r2, 6)}</div>
            </div>
          </div>

          <div className="mt-4 rounded-md border border-zinc-200 p-3">
            <div className="text-xs text-zinc-500">Biais moyen Bi (%)</div>
            <div className="mt-1 text-sm font-medium">{fmt(pc.biasMean, 4)}</div>
            <div className="mt-1 text-xs text-zinc-600">
              Bi (%) = (Yi mesuré / Yi_PA) × 100 ; Yi_PA = a × Xi réel + b
            </div>
          </div>

          <div className="mt-4 overflow-x-auto rounded-md border border-zinc-200">
            <table className="min-w-275 w-full text-sm">
              <thead className="bg-zinc-50 text-left text-zinc-600">
                <tr>
                  <th className="px-3 py-2 font-medium">Level</th>
                  <th className="px-3 py-2 font-medium">Concentration réelle (Xi réel) %</th>
                  <th className="px-3 py-2 font-medium">Signal (Yi)</th>
                  <th className="px-3 py-2 font-medium">Moyenne des Yi</th>
                  <th className="px-3 py-2 font-medium">RSD (%)</th>
                  <th className="px-3 py-2 font-medium">Yi (droite Placebo chargé)</th>
                  <th className="px-3 py-2 font-medium">Yi (droite Principe actif)</th>
                  <th className="px-3 py-2 font-medium">Bi (%)</th>
                  <th className="px-3 py-2 font-medium">Biais moyen (%)</th>
                </tr>
              </thead>
              <tbody>
                {pcRows.map(({ row: e, isLevelStart, levelRowSpan }, idx) => (
                  <tr key={e.id} className="border-t border-zinc-200">
                    {isLevelStart ? (
                      <td rowSpan={levelRowSpan} className="px-3 py-2 text-zinc-700 align-middle text-center font-medium">
                        {e.levelPercentage}
                      </td>
                    ) : null}
                    <td className="px-3 py-2 text-zinc-700">{fmt(e.realConcentration, 6)}</td>
                    <td className="px-3 py-2 text-zinc-700">{fmt(e.signalYi, 2)}</td>
                    {isLevelStart ? (
                      <td rowSpan={levelRowSpan} className="px-3 py-2 text-zinc-700 align-middle text-center">
                        {fmt(e.yiMean, 2)}
                      </td>
                    ) : null}
                    {isLevelStart ? (
                      <td rowSpan={levelRowSpan} className="px-3 py-2 text-zinc-700 align-middle text-center">
                        {fmt(pc.rsdByLevel.get(e.levelPercentage) ?? NaN, 3)}
                      </td>
                    ) : null}
                    <td className="px-3 py-2 text-zinc-700">{fmt(e.yiHatPC, 2)}</td>
                    <td className="px-3 py-2 text-zinc-700">{fmt(e.yiPA, 2)}</td>
                    <td className="px-3 py-2 text-zinc-700">{fmt(e.bi, 3)}</td>
                    {idx === 0 ? (
                      <td rowSpan={pcRows.length || 1} className="px-3 py-2 text-zinc-700 align-middle text-center font-medium">
                        {fmt(pc.biasMean, 3)}
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="mt-6 text-xs text-zinc-500">
        Régression: moindres carrés sur les points (Xi réel moyen, Yi moyen) par niveau.
      </div>

      <div className="mt-8 rounded-md border border-zinc-200 p-4">
        <div className="text-sm font-semibold">Exactitude</div>

        {!accuracy.hasAccuracyEntries ? (
          <div className="mt-3 rounded-md border border-zinc-200 bg-zinc-50 p-3 text-sm text-zinc-700">
            <div className="font-medium text-zinc-900">Cas A (sans test dédié Cas B)</div>
            <div className="mt-2">
              Biais moyen Placebo chargé = {fmt(pc.biasMean, 3)}%.
            </div>
            <div className="mt-1">
              Conclusion: {pc.biasMean >= 98 && pc.biasMean <= 102 ? "exactitude établie par linéarité (biais dans 98–102%)." : "exactitude non démontrée par Cas A (biais hors 98–102%)."}
            </div>
          </div>
        ) : (
          <>
            <div className="mt-1 text-xs text-zinc-600">
              Cas B détecté. Calculs utilisés: Xi = (Pe × Pureté/100) / Vfiole × Fdilution ; Ccalc = (Yi / Ystd) × Cstd ; Recouvrement = (Ccalc / Xi) × 100 ; Y' = moyenne globale des recouvrements ; SI = écart-type des recouvrements du niveau ; RSD = (SI / moyenne des recouvrements du niveau) × 100.
            </div>
            {!(Number.isFinite(Number(test.standardSignal)) && Number(test.standardSignal) > 0 && Number.isFinite(Number(test.standardConc)) && Number(test.standardConc) > 0) ? (
              <div className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                Standard Signal / Standard Conc manquants: calculs Y', recouvrement, SI et RSD indisponibles.
              </div>
            ) : null}
            <div className="mt-4 overflow-x-auto rounded-md border border-zinc-200">
              <table className="min-w-300 w-full text-sm">
                <thead className="bg-zinc-50 text-left text-zinc-600">
                  <tr>
                    <th className="px-3 py-2 font-medium">Level</th>
                    <th className="px-3 py-2 font-medium">Pe placebo chargé (mg)</th>
                    <th className="px-3 py-2 font-medium">Concentration calculée placebo chargé (mg/ml)</th>
                    <th className="px-3 py-2 font-medium">Concentration introduite (mg/ml)</th>
                    <th className="px-3 py-2 font-medium">Facteur de recouvrement (%)</th>
                    <th className="px-3 py-2 font-medium">Yi</th>
                    <th className="px-3 py-2 font-medium">Y'</th>
                    <th className="px-3 py-2 font-medium">SI (%)</th>
                    <th className="px-3 py-2 font-medium">RSD (%)</th>
                  </tr>
                </thead>
                <tbody>
                  {accuracyRowsByLevel.map(({ row: e, isLevelStart, levelRowSpan }, idx) => (
                    <tr key={e.id} className="border-t border-zinc-200">
                      {isLevelStart ? (
                        <td rowSpan={levelRowSpan} className="px-3 py-2 text-zinc-700 align-middle text-center font-medium">
                          {e.levelPercentage}
                        </td>
                      ) : null}
                      <td className="px-3 py-2 text-zinc-700">{fmt(e.pe, 6)}</td>
                      <td className="px-3 py-2 text-zinc-700">{fmt(e.concCalculated, 6)}</td>
                      <td className="px-3 py-2 text-zinc-700">{fmt(e.xiIntroduced, 6)}</td>
                      <td className="px-3 py-2 text-zinc-700">{fmt(e.recovery, 3)}</td>
                      {isLevelStart ? (
                        <td rowSpan={levelRowSpan} className="px-3 py-2 text-zinc-700 align-middle text-center">
                          {fmt(e.yiLevelMean ?? NaN, 3)}
                        </td>
                      ) : null}
                      {idx === 0 ? (
                        <td rowSpan={accuracyRowsByLevel.length || 1} className="px-3 py-2 text-zinc-700 align-middle text-center">
                          {fmt(e.yPrimeGlobal, 3)}
                        </td>
                      ) : null}
                      {idx === 0 ? (
                        <td rowSpan={accuracyRowsByLevel.length || 1} className="px-3 py-2 text-zinc-700 align-middle text-center">
                          {fmt(e.siGlobal, 3)}
                        </td>
                      ) : null}
                      {idx === 0 ? (
                        <td rowSpan={accuracyRowsByLevel.length || 1} className="px-3 py-2 text-zinc-700 align-middle text-center">
                          {fmt(e.rsdGlobal, 3)}
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 rounded-md border border-zinc-200 bg-zinc-50 p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold">Analyse AI de l'exactitude</div>
                  <div className="mt-1 text-xs text-zinc-600">
                    Synthèse dédiée aux recouvrements, aux moyennes par niveau et à la dispersion globale.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={runAccuracyAssistantAnalysis}
                  disabled={accuracyAssistantLoading}
                  className="rounded-md border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-900 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:bg-zinc-100"
                >
                  {accuracyAssistantLoading ? "Génération…" : "Analyser l'exactitude"}
                </button>
              </div>

              {accuracyAssistantError ? (
                <div className="mt-3 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                  {accuracyAssistantError}
                </div>
              ) : null}

              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div className="rounded-md border border-zinc-200 bg-white p-3 text-xs text-zinc-700">
                  <div className="font-medium text-zinc-900">Données envoyées</div>
                  <div className="mt-2 whitespace-pre-wrap">{accuracyAnalysisSummary}</div>
                </div>
                <div className="rounded-md border border-zinc-200 bg-white p-3 text-sm text-zinc-800">
                  {accuracyInsight ? (
                    <div className="whitespace-pre-wrap">{accuracyInsight}</div>
                  ) : (
                    <div className="text-zinc-500">
                      {accuracyAssistantLoading ? "Analyse en cours…" : "Aucune analyse d'exactitude pour l'instant."}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      <div className="mt-10 flex items-center justify-end">
        {statsReady ? (
          <Link
            href={`/optimization`}
            className="inline-flex items-center rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800"
          >
            Suivant : Évaluation du risque & optimisation
          </Link>
        ) : (
          <div className="inline-flex cursor-not-allowed items-center rounded-md bg-zinc-200 px-4 py-2 text-sm font-medium text-zinc-500">
            Suivant : Évaluation du risque & optimisation
          </div>
        )}
      </div>

      {/* Panneau latéral ValidAI Assistant */}
      {assistantOpen ? (
        <>
          <button
            type="button"
            className="fixed inset-0 z-40 bg-black/20"
            aria-label="Fermer l'assistant"
            onClick={() => setAssistantOpen(false)}
          />
          <aside className="fixed inset-y-0 right-0 z-50 w-full max-w-md overflow-y-auto border-l border-zinc-200 bg-white p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-sm font-semibold">ValidAI Assistant</div>
                <div className="mt-1 text-xs text-zinc-600">Interprétation automatique (Mistral).</div>
              </div>
              <button
                type="button"
                className="rounded-md border border-zinc-200 bg-white px-2 py-1 text-sm text-zinc-700 hover:bg-zinc-50"
                onClick={() => setAssistantOpen(false)}
              >
                Fermer
              </button>
            </div>

            <div className="mt-4 rounded-md border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-700">
              <div className="font-medium text-zinc-900">Contexte envoyé</div>
              <div className="mt-2">Type produit: {test.product.type}</div>
              <div>R² PA: {fmt(pa.reg.r2, 6)}</div>
              <div>Biais moyen PC: {fmt(pc.biasMean, 3)}%</div>
              <div>Pente PA (a): {fmt(pa.reg.a, 6)}</div>
              <div>Pente PC (a′): {fmt(pc.reg.a, 6)}</div>
            </div>

            {assistantError ? (
              <div className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                {assistantError}
              </div>
            ) : null}

            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                onClick={runAssistantAnalysis}
                disabled={assistantLoading}
                className="rounded-md bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:cursor-not-allowed disabled:bg-zinc-400"
              >
                {assistantLoading ? "Analyse…" : "Lancer l'analyse"}
              </button>
              <button
                type="button"
                onClick={() => setAssistantResponse(null)}
                className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm font-medium text-zinc-900 hover:bg-zinc-50"
              >
                Effacer
              </button>
            </div>

            <div className="mt-4">
              <div className="text-xs font-medium text-zinc-600">Réponse</div>
              <div className="mt-2 rounded-md border border-zinc-200 p-3 text-sm text-zinc-800">
                {assistantInsight ? (
                  <div className="whitespace-pre-wrap">{assistantInsight}</div>
                ) : (
                  <div className="text-zinc-500">Aucune analyse pour l’instant.</div>
                )}
              </div>
            </div>
          </aside>
        </>
      ) : null}
    </div>
  );
}
