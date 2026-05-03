"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { apiGet } from "@/lib/api";

type ProductRef = { id: string; name: string; type: string };

type TestListItem = {
  id: string;
  productId: string;
  analystName: string;
  standardSignal: number | null;
  createdAt: string;
  updatedAt: string;
  product: ProductRef;
};

type TrendMetrics = {
  testId: string;
  createdAt: string;
  paSlope: number;
  pcSlope: number;
  bias: number;
  rsd: number;
};

type TrendsResponse = {
  totalTests: number;
  trends: TrendMetrics[];
  summaryStats: {
    avgPaSlope: number;
    avgPcSlope: number;
    avgBias: number;
    avgRsd: number;
  };
};

function formatDate(iso: string) {
  try {
    return new Date(iso).toLocaleString("fr-FR");
  } catch {
    return iso;
  }
}

function formatMetric(value: number) {
  if (!Number.isFinite(value)) return "—";
  return value.toFixed(2);
}

function TrendsDashboard({ trends }: { trends: TrendsResponse }) {
  if (trends.totalTests === 0) {
    return null;
  }

  const { trends: trendList, summaryStats } = trends;

  return (
    <div className="mb-6 rounded-lg border border-zinc-200 bg-white p-6">
      <div className="mb-4 text-sm font-semibold uppercase tracking-widest text-zinc-600">
        Tendances (6 derniers tests)
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        <div className="rounded-lg bg-zinc-50 p-3">
          <div className="text-xs font-medium text-zinc-500">Pente PA (moy.)</div>
          <div className="mt-2 text-lg font-semibold text-zinc-900">
            {formatMetric(summaryStats.avgPaSlope)}
          </div>
        </div>
        <div className="rounded-lg bg-zinc-50 p-3">
          <div className="text-xs font-medium text-zinc-500">Pente PCA (moy.)</div>
          <div className="mt-2 text-lg font-semibold text-zinc-900">
            {formatMetric(summaryStats.avgPcSlope)}
          </div>
        </div>
        <div className="rounded-lg bg-zinc-50 p-3">
          <div className="text-xs font-medium text-zinc-500">Biais moyen (%)</div>
          <div className="mt-2 text-lg font-semibold text-zinc-900">
            {formatMetric(summaryStats.avgBias)}
          </div>
        </div>
        <div className="rounded-lg bg-zinc-50 p-3">
          <div className="text-xs font-medium text-zinc-500">RSD moyen (%)</div>
          <div className="mt-2 text-lg font-semibold text-zinc-900">
            {formatMetric(summaryStats.avgRsd)}
          </div>
        </div>
      </div>

      {trendList.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full text-xs">
            <thead className="bg-zinc-100 text-zinc-600">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Date test</th>
                <th className="px-3 py-2 text-left font-medium">Pente PA</th>
                <th className="px-3 py-2 text-left font-medium">Pente PCA</th>
                <th className="px-3 py-2 text-left font-medium">Biais (%)</th>
                <th className="px-3 py-2 text-left font-medium">RSD (%)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {trendList.map((trend) => (
                <tr key={trend.testId} className="hover:bg-zinc-50">
                  <td className="px-3 py-2 text-zinc-700">{formatDate(trend.createdAt)}</td>
                  <td className="px-3 py-2 text-zinc-700">{formatMetric(trend.paSlope)}</td>
                  <td className="px-3 py-2 text-zinc-700">{formatMetric(trend.pcSlope)}</td>
                  <td className="px-3 py-2 text-zinc-700">{formatMetric(trend.bias)}</td>
                  <td className="px-3 py-2 text-zinc-700">{formatMetric(trend.rsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
function TrendCharts({ trends }: { trends: TrendsResponse }) {
  const [activeTab, setActiveTab] = useState<"slopes" | "bias" | "rsd">("slopes");
  const { trends: trendList } = trends;

  if (trendList.length === 0) return null;

  const chartWidth = 600;
  const chartHeight = 280;
  const padding = { top: 20, right: 20, bottom: 40, left: 60 };
  const graphWidth = chartWidth - padding.left - padding.right;
  const graphHeight = chartHeight - padding.top - padding.bottom;

  const xStep = graphWidth / Math.max(trendList.length - 1, 1);
  const getX = (index: number) => padding.left + index * xStep;

  // Render slopes chart (PA + PC together)
  const renderSlopesChart = () => {
    const allValues = [...trendList.map((t) => t.paSlope), ...trendList.map((t) => t.pcSlope)];
    const minY = Math.min(...allValues);
    const maxY = Math.max(...allValues);
    const yRange = maxY - minY || 1;
    const yPadding = yRange * 0.1;

    const yMin = minY - yPadding;
    const yMax = maxY + yPadding;

    const getY = (value: number) => padding.top + graphHeight - ((value - yMin) / (yMax - yMin)) * graphHeight;

    const paPoints = trendList.map((t, i) => `${getX(i)},${getY(t.paSlope)}`).join(" ");
    const pcPoints = trendList.map((t, i) => `${getX(i)},${getY(t.pcSlope)}`).join(" ");

    return (
      <svg width={chartWidth} height={chartHeight} className="mx-auto">
        {/* Y-axis */}
        <line x1={padding.left} y1={padding.top} x2={padding.left} y2={chartHeight - padding.bottom} stroke="#d4d4d8" strokeWidth="1" />
        {/* X-axis */}
        <line x1={padding.left} y1={chartHeight - padding.bottom} x2={chartWidth - padding.right} y2={chartHeight - padding.bottom} stroke="#d4d4d8" strokeWidth="1" />

        {/* Y-axis label */}
        <text x="15" y={padding.top + 10} fontSize="12" fill="#71717a" textAnchor="end" dominantBaseline="middle">
          Pente
        </text>

        {/* Y-axis gridlines and labels */}
        {[0, 0.25, 0.5, 0.75, 1].map((ratio, i) => {
          const y = padding.top + graphHeight * (1 - ratio);
          const value = yMin + (yMax - yMin) * ratio;
          return (
            <g key={`grid-${i}`}>
              <line x1={padding.left - 5} y1={y} x2={chartWidth - padding.right} y2={y} stroke="#f4f4f5" strokeWidth="1" />
              <text x={padding.left - 8} y={y} fontSize="11" fill="#a1a1aa" textAnchor="end" dominantBaseline="middle">
                {value.toFixed(1)}
              </text>
            </g>
          );
        })}

        {/* X-axis labels */}
        {trendList.map((t, i) => {
          const shortDate = new Date(t.createdAt).toLocaleDateString("fr-FR", { month: "2-digit", day: "2-digit" });
          return (
            <text key={`x-label-${i}`} x={getX(i)} y={chartHeight - padding.bottom + 20} fontSize="11" fill="#71717a" textAnchor="middle">
              {shortDate}
            </text>
          );
        })}

        {/* PA Slope line */}
        <polyline points={paPoints} fill="none" stroke="#3b82f6" strokeWidth="2" />
        {trendList.map((t, i) => (
          <circle key={`pa-dot-${i}`} cx={getX(i)} cy={getY(t.paSlope)} r="3" fill="#3b82f6" />
        ))}

        {/* PC Slope line */}
        <polyline points={pcPoints} fill="none" stroke="#ef4444" strokeWidth="2" />
        {trendList.map((t, i) => (
          <circle key={`pc-dot-${i}`} cx={getX(i)} cy={getY(t.pcSlope)} r="3" fill="#ef4444" />
        ))}

        {/* Legend */}
        <g>
          <rect x={chartWidth - 150} y={padding.top + 10} width="130" height="50" fill="white" stroke="#e4e4e7" strokeWidth="1" rx="4" />
          <line x1={chartWidth - 140} y1={padding.top + 20} x2={chartWidth - 125} y2={padding.top + 20} stroke="#3b82f6" strokeWidth="2" />
          <text x={chartWidth - 120} y={padding.top + 22} fontSize="11" fill="#3f3f46" dominantBaseline="middle">
            PA
          </text>
          <line x1={chartWidth - 140} y1={padding.top + 35} x2={chartWidth - 125} y2={padding.top + 35} stroke="#ef4444" strokeWidth="2" />
          <text x={chartWidth - 120} y={padding.top + 37} fontSize="11" fill="#3f3f46" dominantBaseline="middle">
            PC
          </text>
        </g>
      </svg>
    );
  };

  // Render bias chart
  const renderBiasChart = () => {
    const allValues = trendList.map((t) => t.bias);
    const minY = Math.min(...allValues);
    const maxY = Math.max(...allValues);
    const yRange = Math.abs(maxY - minY) || 1;
    const yPadding = yRange * 0.1;

    const yMin = minY - yPadding;
    const yMax = maxY + yPadding;

    const getY = (value: number) => padding.top + graphHeight - ((value - yMin) / (yMax - yMin)) * graphHeight;

    const points = trendList.map((t, i) => `${getX(i)},${getY(t.bias)}`).join(" ");

    return (
      <svg width={chartWidth} height={chartHeight} className="mx-auto">
        {/* Y-axis */}
        <line x1={padding.left} y1={padding.top} x2={padding.left} y2={chartHeight - padding.bottom} stroke="#d4d4d8" strokeWidth="1" />
        {/* X-axis */}
        <line x1={padding.left} y1={chartHeight - padding.bottom} x2={chartWidth - padding.right} y2={chartHeight - padding.bottom} stroke="#d4d4d8" strokeWidth="1" />

        {/* Y-axis label */}
        <text x="15" y={padding.top + 10} fontSize="12" fill="#71717a" textAnchor="end" dominantBaseline="middle">
          Biais (%)
        </text>

        {/* Y-axis gridlines and labels */}
        {[0, 0.25, 0.5, 0.75, 1].map((ratio, i) => {
          const y = padding.top + graphHeight * (1 - ratio);
          const value = yMin + (yMax - yMin) * ratio;
          return (
            <g key={`grid-${i}`}>
              <line x1={padding.left - 5} y1={y} x2={chartWidth - padding.right} y2={y} stroke="#f4f4f5" strokeWidth="1" />
              <text x={padding.left - 8} y={y} fontSize="11" fill="#a1a1aa" textAnchor="end" dominantBaseline="middle">
                {value.toFixed(1)}
              </text>
            </g>
          );
        })}

        {/* X-axis labels */}
        {trendList.map((t, i) => {
          const shortDate = new Date(t.createdAt).toLocaleDateString("fr-FR", { month: "2-digit", day: "2-digit" });
          return (
            <text key={`x-label-${i}`} x={getX(i)} y={chartHeight - padding.bottom + 20} fontSize="11" fill="#71717a" textAnchor="middle">
              {shortDate}
            </text>
          );
        })}

        {/* Bias line */}
        <polyline points={points} fill="none" stroke="#8b5cf6" strokeWidth="2" />
        {trendList.map((t, i) => (
          <circle key={`bias-dot-${i}`} cx={getX(i)} cy={getY(t.bias)} r="3" fill="#8b5cf6" />
        ))}
      </svg>
    );
  };

  // Render RSD chart
  const renderRsdChart = () => {
    const allValues = trendList.map((t) => t.rsd);
    const minY = Math.min(...allValues);
    const maxY = Math.max(...allValues);
    const yRange = maxY - minY || 1;
    const yPadding = yRange * 0.1;

    const yMin = minY - yPadding;
    const yMax = maxY + yPadding;

    const getY = (value: number) => padding.top + graphHeight - ((value - yMin) / (yMax - yMin)) * graphHeight;

    const points = trendList.map((t, i) => `${getX(i)},${getY(t.rsd)}`).join(" ");

    return (
      <svg width={chartWidth} height={chartHeight} className="mx-auto">
        {/* Y-axis */}
        <line x1={padding.left} y1={padding.top} x2={padding.left} y2={chartHeight - padding.bottom} stroke="#d4d4d8" strokeWidth="1" />
        {/* X-axis */}
        <line x1={padding.left} y1={chartHeight - padding.bottom} x2={chartWidth - padding.right} y2={chartHeight - padding.bottom} stroke="#d4d4d8" strokeWidth="1" />

        {/* Y-axis label */}
        <text x="15" y={padding.top + 10} fontSize="12" fill="#71717a" textAnchor="end" dominantBaseline="middle">
          RSD (%)
        </text>

        {/* Y-axis gridlines and labels */}
        {[0, 0.25, 0.5, 0.75, 1].map((ratio, i) => {
          const y = padding.top + graphHeight * (1 - ratio);
          const value = yMin + (yMax - yMin) * ratio;
          return (
            <g key={`grid-${i}`}>
              <line x1={padding.left - 5} y1={y} x2={chartWidth - padding.right} y2={y} stroke="#f4f4f5" strokeWidth="1" />
              <text x={padding.left - 8} y={y} fontSize="11" fill="#a1a1aa" textAnchor="end" dominantBaseline="middle">
                {value.toFixed(1)}
              </text>
            </g>
          );
        })}

        {/* X-axis labels */}
        {trendList.map((t, i) => {
          const shortDate = new Date(t.createdAt).toLocaleDateString("fr-FR", { month: "2-digit", day: "2-digit" });
          return (
            <text key={`x-label-${i}`} x={getX(i)} y={chartHeight - padding.bottom + 20} fontSize="11" fill="#71717a" textAnchor="middle">
              {shortDate}
            </text>
          );
        })}

        {/* RSD line */}
        <polyline points={points} fill="none" stroke="#f59e0b" strokeWidth="2" />
        {trendList.map((t, i) => (
          <circle key={`rsd-dot-${i}`} cx={getX(i)} cy={getY(t.rsd)} r="3" fill="#f59e0b" />
        ))}
      </svg>
    );
  };

  return (
    <div className="mb-6 rounded-lg border border-zinc-200 bg-white p-6">
      <div className="mb-4 flex items-center justify-between">
        <div className="text-sm font-semibold uppercase tracking-widest text-zinc-600">
          Évolution dans le temps
        </div>
      </div>

      {/* Tab buttons */}
      <div className="mb-6 flex gap-2 border-b border-zinc-200">
        <button
          onClick={() => setActiveTab("slopes")}
          className={`px-4 py-2 text-sm font-medium transition-colors ${
            activeTab === "slopes"
              ? "border-b-2 border-blue-500 text-blue-600"
              : "text-zinc-600 hover:text-zinc-900"
          }`}
        >
          Pentes (PA/PC)
        </button>
        <button
          onClick={() => setActiveTab("bias")}
          className={`px-4 py-2 text-sm font-medium transition-colors ${
            activeTab === "bias"
              ? "border-b-2 border-purple-500 text-purple-600"
              : "text-zinc-600 hover:text-zinc-900"
          }`}
        >
          Biais
        </button>
        <button
          onClick={() => setActiveTab("rsd")}
          className={`px-4 py-2 text-sm font-medium transition-colors ${
            activeTab === "rsd"
              ? "border-b-2 border-amber-500 text-amber-600"
              : "text-zinc-600 hover:text-zinc-900"
          }`}
        >
          RSD
        </button>
      </div>

      {/* Chart content */}
      <div className="overflow-x-auto">
        {activeTab === "slopes" && renderSlopesChart()}
        {activeTab === "bias" && renderBiasChart()}
        {activeTab === "rsd" && renderRsdChart()}
      </div>
    </div>
  );
}

function ImportExcelDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [fileName, setFileName] = useState<string | null>(null);

  if (!open) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/50 px-4">
      <div className="w-full max-w-md rounded-xl border border-zinc-200 bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold tracking-tight">Importer un fichier Excel</h2>
            <p className="mt-1 text-sm text-zinc-600">Sélectionne un fichier .xls ou .xlsx.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-zinc-200 px-2 py-1 text-xs text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900"
          >
            Fermer
          </button>
        </div>

        <label className="mt-5 block rounded-lg border border-dashed border-zinc-300 bg-zinc-50 px-4 py-6 text-center text-sm text-zinc-600 hover:border-zinc-400">
          <span className="block font-medium text-zinc-900">Choisir un fichier</span>
          <span className="mt-1 block text-xs text-zinc-500">Aucune logique d’import n’est branchée.</span>
          <input
            type="file"
            accept=".xls,.xlsx,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="sr-only"
            onChange={(event) => setFileName(event.target.files?.[0]?.name ?? null)}
          />
        </label>

        <div className="mt-4 text-sm text-zinc-600">
          {fileName ? (
            <span>Fichier sélectionné: <span className="font-medium text-zinc-900">{fileName}</span></span>
          ) : (
            <span>Aucun fichier sélectionné.</span>
          )}
        </div>
      </div>
    </div>
  );
}

export default function ProductTestsHistoryPage() {
  const params = useParams<{ productId: string }>();
  const productId = params.productId;

  const [tests, setTests] = useState<TestListItem[] | null>(null);
  const [trends, setTrends] = useState<TrendsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importDialogOpen, setImportDialogOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    apiGet<TestListItem[]>(`/api/tests?productId=${encodeURIComponent(productId)}`)
      .then((data) => {
        if (!cancelled) setTests(data);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      });

    apiGet<TrendsResponse>(`/api/tests/products/${encodeURIComponent(productId)}/trends`)
      .then((data) => {
        if (!cancelled) setTrends(data);
      })
      .catch(() => {
        // trends are optional, ignore errors
      });

    return () => {
      cancelled = true;
    };
  }, [productId]);

  const product = useMemo(() => tests?.[0]?.product ?? null, [tests]);

  return (
    <div className="max-w-5xl">
      <ImportExcelDialog open={importDialogOpen} onClose={() => setImportDialogOpen(false)} />

      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Historique</h1>
          <p className="mt-1 text-sm text-zinc-600">
            {product ? (
              <>
                Produit: <span className="font-medium text-zinc-900">{product.name}</span>
              </>
            ) : (
              "Tests du produit"
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setImportDialogOpen(true)}
            className="inline-flex items-center rounded-md border border-zinc-200 px-3 py-1.5 text-xs text-zinc-900 hover:bg-zinc-50"
          >
            Importer Excel
          </button>
          <Link
            href={`/products/${productId}/edit`}
            className="inline-flex items-center rounded-md border border-zinc-200 px-3 py-1.5 text-xs text-zinc-900 hover:bg-zinc-50"
          >
            Modifier produit
          </Link>
          <Link
            href={`/products/${productId}/template`}
            className="inline-flex items-center rounded-md border border-zinc-200 px-3 py-1.5 text-xs text-zinc-900 hover:bg-zinc-50"
          >
            Template méthode
          </Link>
          <Link
            href={`/products/${productId}/tests/new`}
            className="inline-flex items-center rounded-md border border-zinc-200 px-3 py-1.5 text-xs text-zinc-900 hover:bg-zinc-50"
          >
            Nouveau test
          </Link>
          <Link href="/products" className="text-sm text-zinc-600 hover:text-zinc-900">
            Retour produits
          </Link>
        </div>
      </div>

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
          Aucun test enregistré pour ce produit.
        </div>
      ) : null}

      {tests && tests.length > 0 ? (
        <>
          {trends && <TrendsDashboard trends={trends} />}
          {trends && <TrendCharts trends={trends} />}
          <div className="mt-6 overflow-x-auto rounded-md border border-zinc-200">
              <table className="min-w-175 w-full text-sm">
                <thead className="bg-zinc-50 text-left text-zinc-600">
                  <tr>
                    <th className="px-4 py-3 font-medium">Date</th>
                    <th className="px-4 py-3 font-medium">Analyste</th>
                    <th className="px-4 py-3 font-medium">Standard (Cas B)</th>
                    <th className="px-4 py-3 font-medium"></th>
                  </tr>
                </thead>
                <tbody>
                  {tests.map((t) => (
                    <tr key={t.id} className="border-t border-zinc-200">
                      <td className="px-4 py-3 text-zinc-700">{formatDate(t.createdAt)}</td>
                      <td className="px-4 py-3 text-zinc-700">{t.analystName}</td>
                      <td className="px-4 py-3 text-zinc-700">{t.standardSignal ?? "—"}</td>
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
          </>
      ) : null}

    </div>
  );
}
