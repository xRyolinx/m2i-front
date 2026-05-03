"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { apiGet, apiSend } from "@/lib/api";

type Product = {
  id: string;
  name: string;
  description?: string | null;
  type: string;
};

export default function EditProductPage() {
  const params = useParams<{ productId: string }>();
  const productId = params.productId;
  const router = useRouter();

  const [product, setProduct] = useState<Product | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [type, setType] = useState<string>("Comprimé");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    apiGet<Product>(`/api/products/${productId}`)
      .then((p) => {
        if (cancelled) return;
        setProduct(p);
        setName(p.name ?? "");
        setDescription(p.description ?? "");
        setType(p.type ?? "");
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [productId]);

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError("Le nom du produit est requis.");
      return;
    }
    if (!type.trim()) {
      setError("Le type du produit est requis.");
      return;
    }

    setSaving(true);
    try {
      await apiSend<Product>(`/api/products/${productId}`, {
        method: "PUT",
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim() ? description.trim() : null,
          type: type.trim(),
        }),
      });
      router.push("/products");
      router.refresh();
    } catch (e2: unknown) {
      setError(e2 instanceof Error ? e2.message : String(e2));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-3xl">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Modifier le produit</h1>
          <p className="mt-1 text-sm text-zinc-600">{product ? product.name : "Chargement…"}</p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href={`/products/${productId}/template`}
            className="inline-flex items-center rounded-md border border-zinc-200 px-3 py-1.5 text-xs text-zinc-900 hover:bg-zinc-50"
          >
            Template méthode
          </Link>
          <Link href="/products" className="text-sm text-zinc-600 hover:text-zinc-900">
            Retour
          </Link>
        </div>
      </div>

      {error ? (
        <div className="mt-6 rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div>
      ) : null}

      <form onSubmit={onSave} className="mt-6 space-y-6">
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
            <input
              value={type}
              onChange={(e) => setType(e.target.value)}
              className="rounded-md border border-zinc-200 px-3 py-2 text-sm"
              placeholder="Ex: Comprimé"
            />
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
    </div>
  );
}
