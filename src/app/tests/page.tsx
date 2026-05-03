"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { apiGet } from "@/lib/api";

type ProductRef = { id: string; name: string; type: string };

type TestListItem = {
  id: string;
  productId: string;
  analystName: string;
  standardSignal: number;
  createdAt: string;
  updatedAt: string;
  product: ProductRef;
};

function formatDate(iso: string) {
  try {
    return new Date(iso).toLocaleString("fr-FR");
  } catch {
    return iso;
  }
}

export default function TestsHistoryPage() {
  const [tests, setTests] = useState<TestListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiGet<TestListItem[]>("/api/tests")
      .then((data) => {
        if (!cancelled) setTests(data);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const groups = useMemo(() => {
    const byProduct: Record<string, TestListItem[]> = {};
    for (const t of tests ?? []) {
      (byProduct[t.productId] ??= []).push(t);
    }
    return byProduct;
  }, [tests]);

  return (
    <div className="max-w-5xl">
      <h1 className="text-xl font-semibold tracking-tight">Historique</h1>
      <p className="mt-1 text-sm text-zinc-600">
        Tous les tests, triés par date (le plus récent en premier).
      </p>

      {error ? (
        <div className="mt-6 rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
      ) : null}

      {tests === null && !error ? (
        <div className="mt-6 text-sm text-zinc-600">Chargement…</div>
      ) : null}

      {tests && tests.length === 0 ? (
        <div className="mt-6 rounded-md border border-zinc-200 p-4 text-sm text-zinc-600">
          Aucun test enregistré.
        </div>
      ) : null}

      {tests && tests.length > 0 ? (
        <div className="mt-6 overflow-x-auto rounded-md border border-zinc-200">
          <table className="min-w-225 w-full text-sm">
            <thead className="bg-zinc-50 text-left text-zinc-600">
              <tr>
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium">Produit</th>
                <th className="px-4 py-3 font-medium">Analyste</th>
                <th className="px-4 py-3 font-medium">Standard Signal</th>
                <th className="px-4 py-3 font-medium"></th>
              </tr>
            </thead>
            <tbody>
              {tests.map((t) => (
                <tr key={t.id} className="border-t border-zinc-200">
                  <td className="px-4 py-3 text-zinc-700">{formatDate(t.createdAt)}</td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-zinc-900">{t.product.name}</div>
                    <div className="mt-1 text-xs text-zinc-500">{t.product.type}</div>
                  </td>
                  <td className="px-4 py-3 text-zinc-700">{t.analystName}</td>
                  <td className="px-4 py-3 text-zinc-700">{t.standardSignal}</td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/tests/${t.id}`}
                      className="inline-flex items-center rounded-md border border-zinc-200 px-3 py-1.5 text-xs text-zinc-900 hover:bg-zinc-50"
                    >
                      Détail
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {tests && tests.length > 0 ? (
        <div className="mt-8">
          <div className="text-sm font-medium">Accès rapide par produit</div>
          <div className="mt-2 flex flex-wrap gap-2">
            {Object.values(groups)
              .sort((a, b) => a[0].product.name.localeCompare(b[0].product.name))
              .map((arr) => (
                <Link
                  key={arr[0].productId}
                  href={`/products/${arr[0].productId}/tests`}
                  className="rounded-full border border-zinc-200 px-3 py-1 text-xs text-zinc-900 hover:bg-zinc-50"
                >
                  {arr[0].product.name}
                </Link>
              ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
