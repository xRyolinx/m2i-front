"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { apiGet, apiSend } from "@/lib/api";

type TemplateLevel = { percentage: string; reps: string };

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

function parseSettings(raw: unknown): Array<{ percentage: number; reps: number }> {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((l) => ({
      percentage: Number((l as any).percentage),
      reps: Number((l as any).reps),
    }))
    .filter((l) => Number.isFinite(l.percentage) && l.percentage > 0 && Number.isInteger(l.reps) && l.reps > 0);
}

export default function EditTemplatePage() {
  const params = useParams<{ productId: string }>();
  const productId = params.productId;
  const router = useRouter();

  const [product, setProduct] = useState<Product | null>(null);
  const [template, setTemplate] = useState<Template | null>(null);

  const [linearityLevels, setLinearityLevels] = useState<TemplateLevel[]>([]);
  const [accuracyLevels, setAccuracyLevels] = useState<TemplateLevel[]>([]);

  const [allowAccuracyByLinearity, setAllowAccuracyByLinearity] = useState(true);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function run() {
      setLoading(true);
      setError(null);
      try {
        const p = await apiGet<Product>(`/api/products/${productId}`);
        if (cancelled) return;
        setProduct(p);

        let t: Template | null = null;
        try {
          t = await apiGet<Template>(`/api/templates/by-product/${productId}`);
        } catch {
          t = null;
        }
        if (cancelled) return;
        setTemplate(t);

        const lin = parseSettings(t?.linearitySettings);
        const acc = parseSettings(t?.accuracySettings);

        setLinearityLevels(
          lin.length
            ? lin.map((l) => ({ percentage: String(l.percentage), reps: String(l.reps) }))
            : [
                { percentage: "70", reps: "3" },
                { percentage: "100", reps: "3" },
              ],
        );
        setAccuracyLevels(
          acc.length
            ? acc.map((l) => ({ percentage: String(l.percentage), reps: String(l.reps) }))
            : [
                { percentage: "70", reps: "3" },
                { percentage: "100", reps: "3" },
              ],
        );

        const pm = t?.preferredMethod ?? "CAS_A";
        setAllowAccuracyByLinearity(pm === "CAS_A");
      } catch (e: unknown) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    run();
    return () => {
      cancelled = true;
    };
  }, [productId]);

  const parsedLinearity = useMemo(() => {
    return linearityLevels
      .map((l) => ({ percentage: Number(l.percentage), reps: Number(l.reps) }))
      .filter((l) => Number.isFinite(l.percentage) && l.percentage > 0 && Number.isInteger(l.reps) && l.reps > 0);
  }, [linearityLevels]);

  const parsedAccuracy = useMemo(() => {
    return accuracyLevels
      .map((l) => ({ percentage: Number(l.percentage), reps: Number(l.reps) }))
      .filter((l) => Number.isFinite(l.percentage) && l.percentage > 0 && Number.isInteger(l.reps) && l.reps > 0);
  }, [accuracyLevels]);

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (parsedLinearity.length === 0) {
      setError("Ajoutez au moins un niveau valide pour la linéarité.");
      return;
    }
    if (parsedAccuracy.length === 0) {
      setError("Ajoutez au moins un niveau valide pour l’exactitude (Cas B).");
      return;
    }

    setSaving(true);
    try {
      const preferredMethod: PreferredMethod = allowAccuracyByLinearity ? "CAS_A" : "CAS_B";

      if (template) {
        const updated = await apiSend<Template>(`/api/templates/${template.id}`, {
          method: "PUT",
          body: JSON.stringify({
            linearitySettings: parsedLinearity,
            accuracySettings: parsedAccuracy,
            preferredMethod,
          }),
        });
        setTemplate(updated);
      } else {
        const created = await apiSend<Template>(`/api/templates/by-product/${productId}`, {
          method: "POST",
          body: JSON.stringify({
            linearitySettings: parsedLinearity,
            accuracySettings: parsedAccuracy,
            preferredMethod,
          }),
        });
        setTemplate(created);
      }

      router.push("/products");
      router.refresh();
    } catch (e2: unknown) {
      setError(e2 instanceof Error ? e2.message : String(e2));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-4xl">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Template méthode</h1>
          <p className="mt-1 text-sm text-zinc-600">
            {product ? (
              <>
                Produit: <span className="font-medium text-zinc-900">{product.name}</span>
              </>
            ) : (
              "Chargement…"
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href={`/products/${productId}/edit`}
            className="inline-flex items-center rounded-md border border-zinc-200 px-3 py-1.5 text-xs text-zinc-900 hover:bg-zinc-50"
          >
            Modifier produit
          </Link>
          <Link href="/products" className="text-sm text-zinc-600 hover:text-zinc-900">
            Retour
          </Link>
        </div>
      </div>

      {error ? (
        <div className="mt-6 rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div>
      ) : null}

      {loading && !error ? <div className="mt-6 text-sm text-zinc-600">Chargement…</div> : null}

      {!loading ? (
        <form onSubmit={onSave} className="mt-6 space-y-6">
          <div className="rounded-md border border-zinc-200 p-4">
            <label className="flex items-start gap-3">
              <input
                type="checkbox"
                checked={allowAccuracyByLinearity}
                onChange={(e) => setAllowAccuracyByLinearity(e.target.checked)}
                className="mt-1"
              />
              <div>
                <div className="text-sm font-medium">Conclusion d’exactitude par linéarité (Cas A)</div>
                <div className="mt-1 text-xs text-zinc-600">
                  Si activé, l’exactitude peut être établie via le biais moyen (98–102%) sur la série placebo chargé,
                  sans déclencher systématiquement un test d’exactitude dédié (Cas B).
                </div>
              </div>
            </label>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-medium">Linéarité — niveaux & répétitions</div>
                <div className="mt-1 text-xs text-zinc-600">Définit les lignes pour PA et Placebo chargé.</div>
              </div>
              <button
                type="button"
                onClick={() => setLinearityLevels((prev) => [...prev, { percentage: "", reps: "" }])}
                className="rounded-md border border-zinc-200 px-3 py-1.5 text-xs hover:bg-zinc-50"
              >
                + Ajouter un niveau
              </button>
            </div>

            <div className="mt-3 overflow-hidden rounded-md border border-zinc-200">
              <table className="w-full text-sm">
                <thead className="bg-zinc-50 text-left text-zinc-600">
                  <tr>
                    <th className="px-4 py-3 font-medium">Pourcentage</th>
                    <th className="px-4 py-3 font-medium">Répétitions</th>
                    <th className="px-4 py-3 font-medium"></th>
                  </tr>
                </thead>
                <tbody>
                  {linearityLevels.map((l, idx) => (
                    <tr key={idx} className="border-t border-zinc-200">
                      <td className="px-4 py-2">
                        <div className="flex items-center gap-2">
                          <input
                            value={l.percentage}
                            onChange={(e) => {
                              const v = e.target.value;
                              setLinearityLevels((prev) => prev.map((p, i) => (i === idx ? { ...p, percentage: v } : p)));
                            }}
                            inputMode="decimal"
                            className="w-32 rounded-md border border-zinc-200 px-3 py-2 text-sm"
                            placeholder="70"
                          />
                          <span className="text-zinc-600">%</span>
                        </div>
                      </td>
                      <td className="px-4 py-2">
                        <input
                          value={l.reps}
                          onChange={(e) => {
                            const v = e.target.value;
                            setLinearityLevels((prev) => prev.map((p, i) => (i === idx ? { ...p, reps: v } : p)));
                          }}
                          inputMode="numeric"
                          className="w-32 rounded-md border border-zinc-200 px-3 py-2 text-sm"
                          placeholder="3"
                        />
                      </td>
                      <td className="px-4 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => setLinearityLevels((prev) => prev.filter((_, i) => i !== idx))}
                          className="rounded-md px-2 py-1 text-xs text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900"
                        >
                          Supprimer
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-medium">Exactitude (Cas B) — niveaux & répétitions</div>
                <div className="mt-1 text-xs text-zinc-600">Définit les lignes pour `ACCURACY_CAS_B`.</div>
              </div>
              <button
                type="button"
                onClick={() => setAccuracyLevels((prev) => [...prev, { percentage: "", reps: "" }])}
                className="rounded-md border border-zinc-200 px-3 py-1.5 text-xs hover:bg-zinc-50"
              >
                + Ajouter un niveau
              </button>
            </div>

            <div className="mt-3 overflow-hidden rounded-md border border-zinc-200">
              <table className="w-full text-sm">
                <thead className="bg-zinc-50 text-left text-zinc-600">
                  <tr>
                    <th className="px-4 py-3 font-medium">Pourcentage</th>
                    <th className="px-4 py-3 font-medium">Répétitions</th>
                    <th className="px-4 py-3 font-medium"></th>
                  </tr>
                </thead>
                <tbody>
                  {accuracyLevels.map((l, idx) => (
                    <tr key={idx} className="border-t border-zinc-200">
                      <td className="px-4 py-2">
                        <div className="flex items-center gap-2">
                          <input
                            value={l.percentage}
                            onChange={(e) => {
                              const v = e.target.value;
                              setAccuracyLevels((prev) => prev.map((p, i) => (i === idx ? { ...p, percentage: v } : p)));
                            }}
                            inputMode="decimal"
                            className="w-32 rounded-md border border-zinc-200 px-3 py-2 text-sm"
                            placeholder="70"
                          />
                          <span className="text-zinc-600">%</span>
                        </div>
                      </td>
                      <td className="px-4 py-2">
                        <input
                          value={l.reps}
                          onChange={(e) => {
                            const v = e.target.value;
                            setAccuracyLevels((prev) => prev.map((p, i) => (i === idx ? { ...p, reps: v } : p)));
                          }}
                          inputMode="numeric"
                          className="w-32 rounded-md border border-zinc-200 px-3 py-2 text-sm"
                          placeholder="3"
                        />
                      </td>
                      <td className="px-4 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => setAccuracyLevels((prev) => prev.filter((_, i) => i !== idx))}
                          className="rounded-md px-2 py-1 text-xs text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900"
                        >
                          Supprimer
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center rounded-md bg-zinc-900 px-4 py-2 text-sm text-white hover:bg-zinc-800 disabled:opacity-60"
            >
              {saving ? "Enregistrement…" : "Enregistrer"}
            </button>
            <Link href="/products" className="text-sm text-zinc-600 hover:text-zinc-900">
              Annuler
            </Link>
          </div>
        </form>
      ) : null}
    </div>
  );
}
