"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { apiGet } from "@/lib/api";

type ProductRef = { id: string; name: string; type: string };

type TestDetail = {
  id: string;
  productId: string;
  analystName: string;
  createdAt: string;
  product: ProductRef;
};

function formatDate(iso: string) {
  try {
    return new Date(iso).toLocaleString("fr-FR");
  } catch {
    return iso;
  }
}

export default function OptimizationPage() {
  const params = useParams<{ testId: string }>();
  const testId = params.testId;

  const [test, setTest] = useState<TestDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  return (
    <div className="max-w-4xl">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Évaluation du risque & optimisation</h1>
          {test ? (
            <p className="mt-1 text-sm text-zinc-600">
              {test.product.name} — {formatDate(test.createdAt)}
            </p>
          ) : null}
        </div>
        <Link
          href={`/tests/${testId}`}
          className="text-sm font-medium text-zinc-600 hover:text-zinc-900"
        >
          Retour aux statistiques
        </Link>
      </div>

      {error ? (
        <div className="mt-6 rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div>
      ) : null}

      <div className="mt-6 rounded-md border border-zinc-200 bg-zinc-50 p-4">
        <div className="text-sm font-semibold">Module à venir</div>
        <p className="mt-2 text-sm text-zinc-700">
          Cette section servira à évaluer le risque, proposer des optimisations (réduction du nombre de tests, seuils de
          RSD, etc.) et générer une recommandation.
        </p>
      </div>
    </div>
  );
}
