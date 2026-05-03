"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { apiSend } from "@/lib/api";

type Product = {
  id: string;
  name: string;
  description?: string | null;
  type: string;
};

type Level = {
  percentage: string;
  reps: string;
};

export default function NewProductPage() {
  const router = useRouter();

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [type, setType] = useState<"Comprimé" | "Crème">("Comprimé");
  const [linearityLevels, setLinearityLevels] = useState<Level[]>([
    { percentage: "70", reps: "3" },
    { percentage: "100", reps: "3" },
  ]);
  const [accuracyLevels, setAccuracyLevels] = useState<Level[]>([
    { percentage: "70", reps: "3" },
    { percentage: "100", reps: "3" },
  ]);

  const [allowAccuracyByLinearity, setAllowAccuracyByLinearity] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsedLinearity = useMemo(() => {
    return linearityLevels
      .map((l) => ({
        percentage: Number(l.percentage),
        reps: Number(l.reps),
      }))
      .filter(
        (l) =>
          Number.isFinite(l.percentage) &&
          l.percentage > 0 &&
          Number.isInteger(l.reps) &&
          l.reps > 0,
      );
  }, [linearityLevels]);

  const parsedAccuracy = useMemo(() => {
    return accuracyLevels
      .map((l) => ({
        percentage: Number(l.percentage),
        reps: Number(l.reps),
      }))
      .filter(
        (l) =>
          Number.isFinite(l.percentage) &&
          l.percentage > 0 &&
          Number.isInteger(l.reps) &&
          l.reps > 0,
      );
  }, [accuracyLevels]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError("Le nom du produit est requis.");
      return;
    }
    if (parsedLinearity.length === 0) {
      setError("Ajoutez au moins un niveau valide pour la linéarité (pourcentage > 0, répétitions > 0). ");
      return;
    }
    if (parsedAccuracy.length === 0) {
      setError("Ajoutez au moins un niveau valide pour l’exactitude (pourcentage > 0, répétitions > 0). ");
      return;
    }

    setSubmitting(true);
    try {
      const product = await apiSend<Product>("/api/products", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim() ? description.trim() : undefined,
          type,
        }),
      });

      await apiSend(`/api/templates/by-product/${product.id}`, {
        method: "POST",
        body: JSON.stringify({
          linearitySettings: parsedLinearity,
          accuracySettings: parsedAccuracy,
          preferredMethod: allowAccuracyByLinearity ? "CAS_A" : "CAS_B",
        }),
      });

      router.push("/products");
      router.refresh();
    } catch (e2: unknown) {
      setError(e2 instanceof Error ? e2.message : String(e2));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-3xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Créer un produit</h1>
          <p className="mt-1 text-sm text-zinc-600">
            Définissez les niveaux (%X) et répétitions (N).
          </p>
        </div>
        <Link
          href="/products"
          className="text-sm text-zinc-600 hover:text-zinc-900"
        >
          Retour
        </Link>
      </div>

      {error ? (
        <div className="mt-6 rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
      ) : null}

      <form onSubmit={onSubmit} className="mt-6 space-y-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Nom</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="rounded-md border border-zinc-200 px-3 py-2 text-sm"
              placeholder="Ex: Produit A"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Type</span>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as any)}
              className="rounded-md border border-zinc-200 px-3 py-2 text-sm"
            >
              <option value="Comprimé">Comprimé</option>
              <option value="Crème">Crème</option>
            </select>
          </label>
        </div>

        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Description (optionnel)</span>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="min-h-24 rounded-md border border-zinc-200 px-3 py-2 text-sm"
          />
        </label>

        <div>
          <div className="flex items-center justify-between">
            <div>
              <div className="text-sm font-medium">Template — Linéarité</div>
              <div className="mt-1 text-xs text-zinc-600">Exemple: 70% × 3 répétitions générera 3 lignes.</div>
            </div>
            <button
              type="button"
              onClick={() =>
                setLinearityLevels((prev) => [...prev, { percentage: "", reps: "" }])
              }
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
                            setLinearityLevels((prev) =>
                              prev.map((p, i) => (i === idx ? { ...p, percentage: v } : p)),
                            );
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
                          setLinearityLevels((prev) =>
                            prev.map((p, i) => (i === idx ? { ...p, reps: v } : p)),
                          );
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
              <div className="text-sm font-medium">Template — Exactitude (Cas B)</div>
              <div className="mt-1 text-xs text-zinc-600">Définit les niveaux et répétitions pour `ACCURACY_CAS_B`.</div>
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
                            setAccuracyLevels((prev) =>
                              prev.map((p, i) => (i === idx ? { ...p, percentage: v } : p)),
                            );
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
                          setAccuracyLevels((prev) =>
                            prev.map((p, i) => (i === idx ? { ...p, reps: v } : p)),
                          );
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

        <div className="rounded-md border border-zinc-200 p-4">
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              checked={allowAccuracyByLinearity}
              onChange={(e) => setAllowAccuracyByLinearity(e.target.checked)}
              className="mt-1"
            />
            <div>
              <div className="text-sm font-medium">Validation de l’exactitude via la linéarité (Cas A)</div>
              <div className="mt-1 text-xs text-zinc-600">
                Si activé, l’application pourra conclure sur l’exactitude à partir du biais moyen (98–102%) sur le placebo,
                sans déclencher systématiquement un test dédié (Cas B).
              </div>
            </div>
          </label>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center rounded-md bg-zinc-900 px-4 py-2 text-sm text-white hover:bg-zinc-800 disabled:opacity-60"
          >
            {submitting ? "Création…" : "Créer"}
          </button>
          <Link
            href="/products"
            className="text-sm text-zinc-600 hover:text-zinc-900"
          >
            Annuler
          </Link>
        </div>
      </form>
    </div>
  );
}
