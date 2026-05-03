"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { apiGet, apiSend } from "@/lib/api";

type TemplateLevel = { percentage: number; reps: number };
type PreferredMethod = "CAS_A" | "CAS_B";

type Template = {
  id: string;
  productId: string;
  linearitySettings: unknown;
  accuracySettings: unknown;
  preferredMethod: PreferredMethod;
};

type Product = {
  id: string;
  name: string;
  type: string;
};

type LastMetadata = {
  id: string;
  analystName: string;
  labTemperature: number | null;
  labHumidity: number | null;
  createdAt: string;
} | null;

type EntryType = "PA" | "PLACEBO_SPIKED" | "ACCURACY_CAS_B";

type LevelConcentrationDraft = {
  realConcentration: string;
};

type EntryDraft = {
  peWeight?: string;
  signalYi: string;
};

type DraftState = {
  step: 1 | 2 | 3 | "success";
  analystName: string;
  showMore: boolean;
  labTemperature: string;
  labHumidity: string;

  // Cas B
  standardSignal: string;
  standardConc: string;
  purityPercent: string;
  volumetricFlaskVolume: string;
  additionalDilutionFactor: string;

  levelConcentrations: Record<string, LevelConcentrationDraft>;
  entries: Record<string, EntryDraft>;
  verification: null | { paR2: number; biasMean: number; paA: number; paB: number };
};

type Point = { x: number; y: number };

function parseSettings(raw: unknown): TemplateLevel[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((l) => ({
      percentage: Number((l as any).percentage),
      reps: Number((l as any).reps),
    }))
    .filter(
      (l) =>
        Number.isFinite(l.percentage) &&
        l.percentage > 0 &&
        Number.isInteger(l.reps) &&
        l.reps > 0,
    );
}

function levelConcKey(type: EntryType, levelPercentage: number) {
  return `${type}|${levelPercentage}`;
}

function entryKey(type: EntryType, levelPercentage: number, repetitionIndex: number) {
  return `${type}|${levelPercentage}|${repetitionIndex}`;
}

function ensureLevelConcentrations(
  prev: Record<string, LevelConcentrationDraft>,
  levels: TemplateLevel[],
  types: EntryType[],
) {
  const next: Record<string, LevelConcentrationDraft> = { ...prev };
  for (const type of types) {
    for (const l of levels) {
      const key = levelConcKey(type, l.percentage);
      if (!next[key]) next[key] = { realConcentration: "" };
    }
  }
  return next;
}

function ensureEntries(prev: Record<string, EntryDraft>, levels: TemplateLevel[], types: EntryType[]) {
  const next: Record<string, EntryDraft> = { ...prev };
  for (const type of types) {
    for (const l of levels) {
      for (let i = 1; i <= l.reps; i++) {
        const key = entryKey(type, l.percentage, i);
        if (!next[key]) next[key] = { signalYi: "" };
        if (type === "ACCURACY_CAS_B" && next[key].peWeight === undefined) {
          next[key] = { ...next[key], peWeight: "" };
        }
      }
    }
  }
  return next;
}

function focusNextGridInput(current: HTMLElement) {
  const container = document.getElementById("wizard-grid");
  if (!container) return;

  const inputs = Array.from(container.querySelectorAll<HTMLInputElement>("input[data-nav='grid']"));
  const idx = inputs.indexOf(current as HTMLInputElement);
  const next = inputs[idx + 1];
  if (next) next.focus();
}

function mean(values: number[]) {
  if (values.length === 0) return NaN;
  return values.reduce((s, v) => s + v, 0) / values.length;
}

function regressionLeastSquares(points: Point[]) {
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
  const r = !Number.isFinite(den) || den === 0 ? NaN : num / den;
  const r2 = Number.isFinite(r) ? r * r : NaN;

  return { a, b, r2 };
}

export default function NewTestWizardPage() {
  const params = useParams<{ productId: string }>();
  const productId = params.productId;
  const router = useRouter();
  const storageKey = `validai:test-draft:${productId}`;

  const [product, setProduct] = useState<Product | null>(null);
  const [template, setTemplate] = useState<Template | null>(null);
  const [linearityLevels, setLinearityLevels] = useState<TemplateLevel[]>([]);
  const [accuracyLevels, setAccuracyLevels] = useState<TemplateLevel[]>([]);

  const [state, setState] = useState<DraftState>({
    step: 1,
    analystName: "",
    showMore: false,
    labTemperature: "",
    labHumidity: "",
    standardSignal: "",
    standardConc: "",
    purityPercent: "",
    volumetricFlaskVolume: "",
    additionalDilutionFactor: "",
    levelConcentrations: {},
    entries: {},
    verification: null,
  });

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load draft
  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<DraftState>;
      setState((prev) => ({
        ...prev,
        ...parsed,
        step:
          parsed.step === 2 || parsed.step === 3 || parsed.step === "success" ? parsed.step : 1,
        levelConcentrations:
          typeof parsed.levelConcentrations === "object" && parsed.levelConcentrations
            ? (parsed.levelConcentrations as any)
            : {},
        entries:
          typeof parsed.entries === "object" && parsed.entries
            ? (parsed.entries as any)
            : {},
        verification: parsed.verification ?? null,
      }));
    } catch {
      // ignore
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  // Persist draft
  useEffect(() => {
    const id = window.setTimeout(() => {
      try {
        localStorage.setItem(storageKey, JSON.stringify(state));
      } catch {
        // ignore
      }
    }, 150);
    return () => window.clearTimeout(id);
  }, [state, storageKey]);

  // Load product + template + prefill metadata
  useEffect(() => {
    let cancelled = false;
    async function run() {
      setLoading(true);
      setError(null);
      try {
        const [p, t, last] = await Promise.all([
          apiGet<Product>(`/api/products/${productId}`),
          apiGet<Template>(`/api/templates/by-product/${productId}`),
          apiGet<LastMetadata>(`/api/tests/products/${productId}/last-metadata`),
        ]);
        if (cancelled) return;

        setProduct(p);
        setTemplate(t);

        const lin = parseSettings(t.linearitySettings);
        const acc = parseSettings(t.accuracySettings);
        setLinearityLevels(lin);
        setAccuracyLevels(acc);

        setState((prev) => ({
          ...prev,
          levelConcentrations: ensureLevelConcentrations(
            ensureLevelConcentrations(prev.levelConcentrations, lin, ["PA", "PLACEBO_SPIKED"]),
            acc,
            ["ACCURACY_CAS_B"],
          ),
          entries: ensureEntries(
            ensureEntries(prev.entries, lin, ["PA", "PLACEBO_SPIKED"]),
            acc,
            ["ACCURACY_CAS_B"],
          ),
        }));

        if (last) {
          setState((prev) => ({
            ...prev,
            analystName: prev.analystName ? prev.analystName : last.analystName,
            labTemperature:
              prev.labTemperature || last.labTemperature == null ? prev.labTemperature : String(last.labTemperature),
            labHumidity:
              prev.labHumidity || last.labHumidity == null ? prev.labHumidity : String(last.labHumidity),
          }));
        }
      } catch (e: unknown) {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    run();
    return () => {
      cancelled = true;
    };
  }, [productId]);

  const groupedLinearityRows = useMemo(() => {
    return linearityLevels.map((l) => ({
      levelPercentage: l.percentage,
      reps: l.reps,
      repetitions: Array.from({ length: l.reps }, (_v, idx) => idx + 1),
    }));
  }, [linearityLevels]);

  const groupedAccuracyRows = useMemo(() => {
    return accuracyLevels.map((l) => ({
      levelPercentage: l.percentage,
      reps: l.reps,
      repetitions: Array.from({ length: l.reps }, (_v, idx) => idx + 1),
    }));
  }, [accuracyLevels]);

  function updateEntry(type: EntryType, levelPercentage: number, repetitionIndex: number, patch: Partial<EntryDraft>) {
    const key = entryKey(type, levelPercentage, repetitionIndex);
    setState((prev) => ({
      ...prev,
      entries: { ...prev.entries, [key]: { ...prev.entries[key], ...patch } },
    }));
  }

  function updateLevelConcentration(type: EntryType, levelPercentage: number, patch: Partial<LevelConcentrationDraft>) {
    const key = levelConcKey(type, levelPercentage);
    setState((prev) => ({
      ...prev,
      levelConcentrations: {
        ...prev.levelConcentrations,
        [key]: { ...prev.levelConcentrations[key], ...patch },
      },
    }));
  }

  function validateStep1(): string | null {
    if (!state.analystName.trim()) return "Nom de l’analyste requis.";

    if (state.showMore) {
      if (state.labTemperature) {
        const t = Number(state.labTemperature);
        if (!Number.isFinite(t) || t <= 0) return "Température doit être un nombre positif.";
      }
      if (state.labHumidity) {
        const h = Number(state.labHumidity);
        if (!Number.isFinite(h) || h <= 0) return "Humidité doit être un nombre positif.";
      }
    }
    return null;
  }

  function validateLinearity(): string | null {
    if (linearityLevels.length === 0) return "Template de linéarité vide ou invalide.";

    for (const type of ["PA", "PLACEBO_SPIKED"] as const) {
      for (const l of linearityLevels) {
        const k = levelConcKey(type, l.percentage);
        const xi = Number(state.levelConcentrations[k]?.realConcentration);
        if (!Number.isFinite(xi) || xi <= 0) return `Xi manquant/invalide (${type} - ${l.percentage}%).`;

        for (let i = 1; i <= l.reps; i++) {
          const ek = entryKey(type, l.percentage, i);
          const yi = Number(state.entries[ek]?.signalYi);
          if (!Number.isFinite(yi) || yi <= 0) return `Yi manquant/invalide (${type} - ${l.percentage}% - rép ${i}).`;
        }
      }
    }

    return null;
  }

  function validateAccuracy(): string | null {
    if (accuracyLevels.length === 0) return "Template d’exactitude vide ou invalide.";

    const ss = Number(state.standardSignal);
    if (!Number.isFinite(ss) || ss <= 0) return "Standard Signal (Cas B) doit être un nombre positif.";
    const sc = Number(state.standardConc);
    if (!Number.isFinite(sc) || sc <= 0) return "Standard Conc (Cas B) doit être un nombre positif.";
    const purity = Number(state.purityPercent);
    if (!Number.isFinite(purity) || purity <= 0) return "Pureté de la matière première doit être un nombre positif.";
    const flaskVolume = Number(state.volumetricFlaskVolume);
    if (!Number.isFinite(flaskVolume) || flaskVolume <= 0) return "Volume de fiole doit être un nombre positif.";
    const dilution = Number(state.additionalDilutionFactor);
    if (!Number.isFinite(dilution) || dilution <= 0) return "Facteur de dilution supplémentaire doit être un nombre positif.";

    for (const l of accuracyLevels) {
      for (let i = 1; i <= l.reps; i++) {
        const ek = entryKey("ACCURACY_CAS_B", l.percentage, i);
        const pe = Number(state.entries[ek]?.peWeight);
        if (!Number.isFinite(pe) || pe <= 0) return `Pe manquant/invalide (Cas B - ${l.percentage}% - rép ${i}).`;
        const yi = Number(state.entries[ek]?.signalYi);
        if (!Number.isFinite(yi) || yi <= 0) return `Signal manquant/invalide (Cas B - ${l.percentage}% - rép ${i}).`;
      }
    }

    return null;
  }

  function computeVerification() {
    const concMap = new Map<string, number>();
    for (const l of linearityLevels) {
      for (const type of ["PA", "PLACEBO_SPIKED"] as const) {
        concMap.set(levelConcKey(type, l.percentage), Number(state.levelConcentrations[levelConcKey(type, l.percentage)]?.realConcentration));
      }
    }

    const paPoints: Point[] = linearityLevels.map((l) => {
      const xi = concMap.get(levelConcKey("PA", l.percentage)) ?? 0;
      const ys: number[] = [];
      for (let i = 1; i <= l.reps; i++) {
        ys.push(Number(state.entries[entryKey("PA", l.percentage, i)]?.signalYi));
      }
      return { x: xi, y: mean(ys) };
    });

    const reg = regressionLeastSquares(paPoints);

    const bis: number[] = [];
    for (const l of linearityLevels) {
      const xi = concMap.get(levelConcKey("PLACEBO_SPIKED", l.percentage)) ?? 0;
      const yiPa = reg.a * xi + reg.b;
      for (let i = 1; i <= l.reps; i++) {
        const yi = Number(state.entries[entryKey("PLACEBO_SPIKED", l.percentage, i)]?.signalYi);
        bis.push((yi / yiPa) * 100);
      }
    }

    return { reg, biasMean: mean(bis) };
  }

  function goToStep(step: DraftState["step"]) {
    setError(null);
    setState((prev) => ({ ...prev, step }));
  }

  async function onVerify() {
    setError(null);

    const msg1 = validateStep1();
    if (msg1) {
      setError(msg1);
      goToStep(1);
      return;
    }
    const msg2 = validateLinearity();
    if (msg2) {
      setError(msg2);
      goToStep(2);
      return;
    }
    if (!template) {
      setError("Template introuvable.");
      return;
    }

    const { reg, biasMean } = computeVerification();
    if (!Number.isFinite(reg.r2) || !Number.isFinite(reg.a) || !Number.isFinite(reg.b) || !Number.isFinite(biasMean)) {
      setError("Calcul impossible (données insuffisantes ou non valides).");
      return;
    }

    const verification = { paR2: reg.r2, biasMean, paA: reg.a, paB: reg.b };
    setState((prev) => ({ ...prev, verification }));

    const biasOk = biasMean >= 98 && biasMean <= 102;
    if (template.preferredMethod === "CAS_A" && biasOk) {
      goToStep("success");
      return;
    }
    goToStep(3);
  }

  async function createTest({ includeAccuracy }: { includeAccuracy: boolean }) {
    setError(null);

    const msg1 = validateStep1();
    if (msg1) {
      setError(msg1);
      goToStep(1);
      return;
    }
    const msg2 = validateLinearity();
    if (msg2) {
      setError(msg2);
      goToStep(2);
      return;
    }
    if (includeAccuracy) {
      const msg3 = validateAccuracy();
      if (msg3) {
        setError(msg3);
        goToStep(3);
        return;
      }
    }

    setSubmitting(true);
    try {
      const payload: any = {
        productId,
        analystName: state.analystName.trim(),
        labTemperature: state.labTemperature ? Number(state.labTemperature) : undefined,
        labHumidity: state.labHumidity ? Number(state.labHumidity) : undefined,
        levelConcentrations: [] as Array<{ type: EntryType; levelPercentage: number; realConcentration: number }>,
        entries: [] as Array<{ type: EntryType; levelPercentage: number; repetitionIndex: number; signalYi: number }>,
      };

      for (const type of ["PA", "PLACEBO_SPIKED"] as const) {
        for (const l of linearityLevels) {
          payload.levelConcentrations.push({
            type,
            levelPercentage: l.percentage,
            realConcentration: Number(state.levelConcentrations[levelConcKey(type, l.percentage)].realConcentration),
          });
          for (let i = 1; i <= l.reps; i++) {
            payload.entries.push({
              type,
              levelPercentage: l.percentage,
              repetitionIndex: i,
              signalYi: Number(state.entries[entryKey(type, l.percentage, i)].signalYi),
            });
          }
        }
      }

      if (includeAccuracy) {
        payload.standardSignal = Number(state.standardSignal);
        payload.standardConc = Number(state.standardConc);
        payload.purityPercent = Number(state.purityPercent);
        payload.volumetricFlaskVolume = Number(state.volumetricFlaskVolume);
        payload.additionalDilutionFactor = Number(state.additionalDilutionFactor);
        for (const l of accuracyLevels) {
          payload.levelConcentrations.push({
            type: "ACCURACY_CAS_B",
            levelPercentage: l.percentage,
            realConcentration: Number(
              state.levelConcentrations[levelConcKey("ACCURACY_CAS_B", l.percentage)].realConcentration,
            ),
          });
          for (let i = 1; i <= l.reps; i++) {
            payload.entries.push({
              type: "ACCURACY_CAS_B",
              levelPercentage: l.percentage,
              repetitionIndex: i,
              peWeight: Number(state.entries[entryKey("ACCURACY_CAS_B", l.percentage, i)].peWeight),
              signalYi: Number(state.entries[entryKey("ACCURACY_CAS_B", l.percentage, i)].signalYi),
            });
          }
        }
      }

      const created = await apiSend<{ id: string }>("/api/tests", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      try {
        localStorage.removeItem(storageKey);
      } catch {
        // ignore
      }

      router.push(`/tests/${created.id}`);
      router.refresh();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <div className="text-sm text-zinc-600">Chargement…</div>;

  if (error && !product) {
    return (
      <div className="max-w-3xl">
        <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div>
        <div className="mt-4">
          <Link href="/products" className="text-sm text-zinc-600 hover:text-zinc-900">
            Retour produits
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl" id="wizard-grid">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Nouveau test</h1>
          <p className="mt-1 text-sm text-zinc-600">
            Produit: <span className="font-medium text-zinc-900">{product?.name}</span> — {product?.type}
          </p>
        </div>
        <Link href={`/products/${productId}/tests`} className="text-sm text-zinc-600 hover:text-zinc-900">
          Retour historique
        </Link>
      </div>

      {error ? (
        <div className="mt-6 rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div>
      ) : null}

      {!template ? (
        <div className="mt-6 rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Aucun template trouvé pour ce produit.
        </div>
      ) : null}

      <div className="mt-6 rounded-md border border-zinc-200 p-4">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-sm font-semibold">Étape {state.step === "success" ? 2 : state.step} / 3</div>
            <div className="mt-1 text-xs text-zinc-600">
              {state.step === 1
                ? "Métadonnées"
                : state.step === 2
                  ? "Saisie linéarité (PA & Placebo)"
                  : state.step === 3
                    ? "Exactitude (Cas B)"
                    : "Vérification"}
            </div>
          </div>

          {state.step !== 1 ? (
            <button
              type="button"
              onClick={() => goToStep(state.step === "success" ? 2 : state.step === 3 ? 2 : 1)}
              className="rounded-md border border-zinc-200 px-3 py-1.5 text-xs hover:bg-zinc-50"
            >
              ← Retour
            </button>
          ) : null}
        </div>
      </div>

      {state.step === 1 ? (
        <div className="mt-6 rounded-md border border-zinc-200 p-4">
          <div className="text-sm font-semibold">Étape 1 — Métadonnées</div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1">
              <span className="text-sm font-medium">Nom de l'analyste</span>
              <input
                value={state.analystName}
                onChange={(e) => setState((prev) => ({ ...prev, analystName: e.target.value }))}
                className="rounded-md border border-zinc-200 px-3 py-2 text-sm"
                placeholder="Ex: Alice"
              />
            </label>
          </div>

          <div className="mt-4">
            <button
              type="button"
              onClick={() => setState((prev) => ({ ...prev, showMore: !prev.showMore }))}
              className="text-sm text-zinc-600 hover:text-zinc-900"
            >
              {state.showMore ? "Masquer les détails" : "+ de détails"}
            </button>
          </div>

          {state.showMore ? (
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="flex flex-col gap-1">
                <span className="text-sm font-medium">Température (optionnel)</span>
                <input
                  value={state.labTemperature}
                  onChange={(e) => setState((prev) => ({ ...prev, labTemperature: e.target.value }))}
                  inputMode="decimal"
                  className="rounded-md border border-zinc-200 px-3 py-2 text-sm"
                  placeholder="Ex: 22"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-sm font-medium">Humidité (optionnel)</span>
                <input
                  value={state.labHumidity}
                  onChange={(e) => setState((prev) => ({ ...prev, labHumidity: e.target.value }))}
                  inputMode="decimal"
                  className="rounded-md border border-zinc-200 px-3 py-2 text-sm"
                  placeholder="Ex: 45"
                />
              </label>
            </div>
          ) : null}

          <div className="mt-6">
            <button
              type="button"
              onClick={() => {
                setError(null);
                const msg = validateStep1();
                if (msg) {
                  setError(msg);
                  return;
                }
                goToStep(2);
              }}
              className="inline-flex items-center rounded-md bg-zinc-900 px-4 py-2 text-sm text-white hover:bg-zinc-800"
            >
              Suivant
            </button>
          </div>
        </div>
      ) : null}

      {state.step === 2 ? (
        <div className="mt-6 rounded-md border border-zinc-200 p-4">
          <div className="text-sm font-semibold">Étape 2 — Saisie linéarité</div>

          <div className="mt-4 overflow-x-auto rounded-md border border-zinc-200">
            <table className="w-full text-sm">
              <thead className="bg-zinc-50 text-left text-zinc-600">
                <tr>
                  <th className="px-4 py-3 font-medium">Level</th>
                  <th className="px-4 py-3 font-medium">Xi PA</th>
                  <th className="px-4 py-3 font-medium">Xi Placebo</th>
                  <th className="px-4 py-3 font-medium">Rép</th>
                  <th className="px-4 py-3 font-medium">Yi PA</th>
                  <th className="px-4 py-3 font-medium">Yi Placebo</th>
                </tr>
              </thead>
              <tbody>
                {groupedLinearityRows.map((g) => (
                  <>
                    {g.repetitions.map((rep, repIdx) => (
                      <tr key={`lin-${g.levelPercentage}-${rep}`} className="border-t border-zinc-200">
                        {repIdx === 0 ? (
                          <td rowSpan={g.reps} className="px-4 py-2 align-middle text-center font-medium text-zinc-700">
                            {g.levelPercentage}
                          </td>
                        ) : null}

                        {repIdx === 0 ? (
                          <td rowSpan={g.reps} className="px-4 py-2 align-middle">
                            <input
                              data-nav="grid"
                              value={state.levelConcentrations[levelConcKey("PA", g.levelPercentage)]?.realConcentration ?? ""}
                              onChange={(e) =>
                                updateLevelConcentration("PA", g.levelPercentage, { realConcentration: e.target.value })
                              }
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  focusNextGridInput(e.currentTarget);
                                }
                              }}
                              inputMode="decimal"
                              className="w-32 rounded-md border border-zinc-200 px-3 py-2 text-sm"
                              placeholder="Xi"
                            />
                          </td>
                        ) : null}

                        {repIdx === 0 ? (
                          <td rowSpan={g.reps} className="px-4 py-2 align-middle">
                            <input
                              data-nav="grid"
                              value={
                                state.levelConcentrations[levelConcKey("PLACEBO_SPIKED", g.levelPercentage)]?.realConcentration ??
                                ""
                              }
                              onChange={(e) =>
                                updateLevelConcentration("PLACEBO_SPIKED", g.levelPercentage, {
                                  realConcentration: e.target.value,
                                })
                              }
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  focusNextGridInput(e.currentTarget);
                                }
                              }}
                              inputMode="decimal"
                              className="w-32 rounded-md border border-zinc-200 px-3 py-2 text-sm"
                              placeholder="Xi"
                            />
                          </td>
                        ) : null}

                        <td className="px-4 py-2 text-zinc-700">{rep}</td>

                        <td className="px-4 py-2">
                          <input
                            data-nav="grid"
                            value={state.entries[entryKey("PA", g.levelPercentage, rep)]?.signalYi ?? ""}
                            onChange={(e) => updateEntry("PA", g.levelPercentage, rep, { signalYi: e.target.value })}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                focusNextGridInput(e.currentTarget);
                              }
                            }}
                            inputMode="decimal"
                            className="w-32 rounded-md border border-zinc-200 px-3 py-2 text-sm"
                            placeholder="Yi"
                          />
                        </td>

                        <td className="px-4 py-2">
                          <input
                            data-nav="grid"
                            value={state.entries[entryKey("PLACEBO_SPIKED", g.levelPercentage, rep)]?.signalYi ?? ""}
                            onChange={(e) =>
                              updateEntry("PLACEBO_SPIKED", g.levelPercentage, rep, { signalYi: e.target.value })
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                focusNextGridInput(e.currentTarget);
                              }
                            }}
                            inputMode="decimal"
                            className="w-32 rounded-md border border-zinc-200 px-3 py-2 text-sm"
                            placeholder="Yi"
                          />
                        </td>
                      </tr>
                    ))}
                  </>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-6 flex items-center gap-3">
            <button
              type="button"
              onClick={onVerify}
              disabled={submitting || !template}
              className="cursor-pointer inline-flex items-center rounded-md bg-zinc-900 px-4 py-2 text-sm text-white hover:bg-zinc-800 disabled:opacity-60"
            >
              Calculer & Vérifier
            </button>
          </div>

          {state.verification ? (
            <div className="mt-4 rounded-md border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-700">
              <div className="font-medium text-zinc-900">Résultats (pré-check)</div>
              <div className="mt-2">R² (PA): {state.verification.paR2.toFixed(6)}</div>
              <div>Biais moyen (Placebo): {state.verification.biasMean.toFixed(2)}%</div>
            </div>
          ) : null}
        </div>
      ) : null}

      {state.step === "success" ? (
        <div className="mt-6 rounded-md border border-emerald-200 bg-emerald-50 p-4">
          <div className="text-sm font-semibold text-emerald-900">Exactitude validée par linéarité</div>
          <div className="mt-1 text-sm text-emerald-800">
            Biais = {state.verification ? `${state.verification.biasMean.toFixed(2)}%` : "—"}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => createTest({ includeAccuracy: false })}
              disabled={submitting}
              className="inline-flex items-center rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-60"
            >
              {submitting ? "Création…" : "Terminer et voir le rapport"}
            </button>
            <button
              type="button"
              onClick={() => goToStep(3)}
              className="inline-flex items-center rounded-md border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-900 hover:bg-zinc-50"
            >
              Effectuer quand même un test d'exactitude dédié (Cas B)
            </button>
          </div>
        </div>
      ) : null}

      {state.step === 3 ? (
        <div className="mt-6 rounded-md border border-zinc-200 p-4">
          <div className="text-sm font-semibold">Étape 3 — Exactitude (Cas B)</div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1">
              <span className="text-sm font-medium">Standard Signal</span>
              <input
                value={state.standardSignal}
                onChange={(e) => setState((prev) => ({ ...prev, standardSignal: e.target.value }))}
                inputMode="decimal"
                className="rounded-md border border-zinc-200 px-3 py-2 text-sm"
                placeholder="Ex: 123.45"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-sm font-medium">Standard Conc</span>
              <input
                value={state.standardConc}
                onChange={(e) => setState((prev) => ({ ...prev, standardConc: e.target.value }))}
                inputMode="decimal"
                className="rounded-md border border-zinc-200 px-3 py-2 text-sm"
                placeholder="Ex: 1.0"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-sm font-medium">Pureté de la matière première (%)</span>
              <input
                value={state.purityPercent}
                onChange={(e) => setState((prev) => ({ ...prev, purityPercent: e.target.value }))}
                inputMode="decimal"
                className="rounded-md border border-zinc-200 px-3 py-2 text-sm"
                placeholder="Ex: 99.5"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-sm font-medium">Volume de fiole</span>
              <input
                value={state.volumetricFlaskVolume}
                onChange={(e) => setState((prev) => ({ ...prev, volumetricFlaskVolume: e.target.value }))}
                inputMode="decimal"
                className="rounded-md border border-zinc-200 px-3 py-2 text-sm"
                placeholder="Ex: 10"
              />
            </label>
            <label className="flex flex-col gap-1 sm:col-span-2">
              <span className="text-sm font-medium">Facteur de dilution supplémentaire</span>
              <input
                value={state.additionalDilutionFactor}
                onChange={(e) => setState((prev) => ({ ...prev, additionalDilutionFactor: e.target.value }))}
                inputMode="decimal"
                className="rounded-md border border-zinc-200 px-3 py-2 text-sm"
                placeholder="Ex: 1"
              />
            </label>
          </div>

          <div className="mt-4 overflow-x-auto rounded-md border border-zinc-200">
            <table className="w-full text-sm">
              <thead className="bg-zinc-50 text-left text-zinc-600">
                <tr>
                  <th className="px-4 py-3 font-medium">Level</th>
                  <th className="px-4 py-3 font-medium">Rép</th>
                  <th className="px-4 py-3 font-medium">Pe (pesée)</th>
                  <th className="px-4 py-3 font-medium">Signal (Yi)</th>
                </tr>
              </thead>
              <tbody>
                {groupedAccuracyRows.map((g) => (
                  <>
                    {g.repetitions.map((rep, repIdx) => (
                      <tr key={`acc-${g.levelPercentage}-${rep}`} className="border-t border-zinc-200">
                        <td className="px-4 py-2 text-zinc-700 text-center font-medium">{g.levelPercentage}</td>
                        <td className="px-4 py-2 text-zinc-700">{rep}</td>
                        <td className="px-4 py-2">
                          <input
                            data-nav="grid"
                            value={state.entries[entryKey("ACCURACY_CAS_B", g.levelPercentage, rep)]?.peWeight ?? ""}
                            onChange={(e) => updateEntry("ACCURACY_CAS_B", g.levelPercentage, rep, { peWeight: e.target.value })}
                            inputMode="decimal"
                            className="w-32 rounded-md border border-zinc-200 px-3 py-2 text-sm"
                            placeholder="Pe"
                          />
                        </td>
                        <td className="px-4 py-2">
                          <input
                            data-nav="grid"
                            value={state.entries[entryKey("ACCURACY_CAS_B", g.levelPercentage, rep)]?.signalYi ?? ""}
                            onChange={(e) =>
                              updateEntry("ACCURACY_CAS_B", g.levelPercentage, rep, { signalYi: e.target.value })
                            }
                            inputMode="decimal"
                            className="w-32 rounded-md border border-zinc-200 px-3 py-2 text-sm"
                            placeholder="Yi"
                          />
                        </td>
                      </tr>
                    ))}
                  </>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-6 flex items-center gap-3">
            <button
              type="button"
              onClick={() => createTest({ includeAccuracy: true })}
              disabled={submitting || !template}
              className="inline-flex items-center rounded-md bg-zinc-900 px-4 py-2 text-sm text-white hover:bg-zinc-800 disabled:opacity-60"
            >
              {submitting ? "Finalisation…" : "Finaliser le test"}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
