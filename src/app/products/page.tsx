"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { apiGet } from "@/lib/api";

type Template = {
  id: string;
  productId: string;
  levels: unknown;
};

type Product = {
  id: string;
  name: string;
  description?: string | null;
  type: string;
  template?: Template | null;
};

export default function ProductsPage() {
  const [products, setProducts] = useState<Product[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiGet<Product[]>("/api/products")
      .then((data) => {
        if (!cancelled) setProducts(data);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="max-w-4xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Produits</h1>
          <p className="mt-1 text-sm text-zinc-600">
            Définissez les templates, puis lancez des tests.
          </p>
        </div>
        <Link
          href="/products/new"
          className="inline-flex items-center rounded-md bg-zinc-900 px-4 py-2 text-sm text-white hover:bg-zinc-800"
        >
          Créer un produit
        </Link>
      </div>

      {error ? (
        <div className="mt-6 rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
      ) : null}

      {products === null && !error ? (
        <div className="mt-6 text-sm text-zinc-600">Chargement…</div>
      ) : null}

      {products && products.length === 0 ? (
        <div className="mt-6 rounded-md border border-zinc-200 p-4 text-sm text-zinc-600">
          Aucun produit pour l’instant.
        </div>
      ) : null}

      {products && products.length > 0 ? (
        <div className="mt-6 overflow-hidden rounded-md border border-zinc-200">
          <table className="w-full text-sm">
            <thead className="bg-zinc-50 text-left text-zinc-600">
              <tr>
                <th className="px-4 py-3 font-medium">Nom</th>
                <th className="px-4 py-3 font-medium">Type</th>
                <th className="px-4 py-3 font-medium">Template</th>
                <th className="px-4 py-3 font-medium"></th>
              </tr>
            </thead>
            <tbody>
              {products.map((p) => (
                <tr key={p.id} className="border-t border-zinc-200">
                  <td className="px-4 py-3">
                    <div className="font-medium text-zinc-900">{p.name}</div>
                    {p.description ? (
                      <div className="mt-1 text-xs text-zinc-500">
                        {p.description}
                      </div>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 text-zinc-700">{p.type}</td>
                  <td className="px-4 py-3">
                    {p.template ? (
                      <span className="inline-flex rounded-full bg-zinc-100 px-2 py-1 text-xs text-zinc-700">
                        Défini
                      </span>
                    ) : (
                      <span className="inline-flex rounded-full bg-amber-50 px-2 py-1 text-xs text-amber-800">
                        Manquant
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-2">
                      <Link
                        href={`/products/${p.id}/edit`}
                        className="inline-flex items-center rounded-md border border-zinc-200 px-3 py-1.5 text-xs text-zinc-900 hover:bg-zinc-50"
                      >
                        Modifier
                      </Link>
                      <Link
                        href={`/products/${p.id}/template`}
                        className="inline-flex items-center rounded-md border border-zinc-200 px-3 py-1.5 text-xs text-zinc-900 hover:bg-zinc-50"
                      >
                        Template méthode
                      </Link>
                      <Link
                        href={`/products/${p.id}/tests/new`}
                        className="inline-flex items-center rounded-md border border-zinc-200 px-3 py-1.5 text-xs text-zinc-900 hover:bg-zinc-50"
                      >
                        Nouveau test
                      </Link>
                      <Link
                        href={`/products/${p.id}/tests`}
                        className="inline-flex items-center rounded-md border border-zinc-200 px-3 py-1.5 text-xs text-zinc-900 hover:bg-zinc-50"
                      >
                        Historique
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
