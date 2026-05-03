"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiGet, apiSend } from "@/lib/api";

type Mode = "ask" | "optimize";

type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: number;
  proposalState?: "pending" | "accepted" | "rejected";
  optimizationData?: any;
};

type Product = {
  id: string;
  name: string;
  type: string;
};

type AssistantCommand = { action: string; target: string; content: string };

type AssistantResponse = {
  commands: AssistantCommand[];
  end: boolean;
};

type OptimizationProposal = {
  linearitySettings_optimized: boolean;
  linearitySettings_risk: string;
  linearitySettings?: Array<{ level: number; rep: number }>;
  accuracySettings_optimized: boolean;
  accuracySettings_risk: string;
  accuracySettings?: Array<{ level: number; rep: number }>;
  preferredMethod: "CAS_A" | "CAS_B";
  explication: string;
};

function OptimizationSummary({ proposal }: { proposal: OptimizationProposal }) {
  const hasLinearitySettings = Array.isArray(proposal.linearitySettings) && proposal.linearitySettings.length > 0;
  const hasAccuracySettings = Array.isArray(proposal.accuracySettings) && proposal.accuracySettings.length > 0;

  return (
    <div className="mt-4 rounded-xl border border-zinc-200 bg-white p-4 shadow-sm">
      <div className="text-xs font-semibold uppercase tracking-[0.2em] text-zinc-500">
        Optimisation du template test
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg bg-zinc-50 p-3">
          <div className="text-xs font-medium text-zinc-500">Méthode préférée</div>
          <div className="mt-1 text-sm font-semibold text-zinc-900">{proposal.preferredMethod}</div>
        </div>
        <div className="rounded-lg bg-zinc-50 p-3">
          <div className="text-xs font-medium text-zinc-500">Linéarité</div>
          <div className="mt-1 text-sm text-zinc-900">
            {proposal.linearitySettings_optimized ? "Optimisée" : "Pas de changement"}
          </div>
          <div className="mt-1 text-xs text-zinc-500">Risque: {proposal.linearitySettings_risk}</div>
        </div>
        <div className="rounded-lg bg-zinc-50 p-3">
          <div className="text-xs font-medium text-zinc-500">Exactitude</div>
          <div className="mt-1 text-sm text-zinc-900">
            {proposal.accuracySettings_optimized ? "Optimisée" : "Pas de changement"}
          </div>
          <div className="mt-1 text-xs text-zinc-500">Risque: {proposal.accuracySettings_risk}</div>
        </div>
        <div className="rounded-lg bg-zinc-50 p-3">
          <div className="text-xs font-medium text-zinc-500">Statut</div>
          <div className="mt-1 text-sm text-zinc-900">
            {proposal.linearitySettings_optimized || proposal.accuracySettings_optimized
              ? "Proposition active"
              : "Aucune optimisation recommandée"}
          </div>
        </div>
      </div>

      {(hasLinearitySettings || hasAccuracySettings) && (
        <div className="mt-4 space-y-3">
          {hasLinearitySettings && (
            <div>
              <div className="text-xs font-semibold uppercase tracking-[0.18em] text-zinc-500">
                Paramètres linéarité
              </div>
              <div className="mt-2 overflow-hidden rounded-lg border border-zinc-200">
                <table className="min-w-full divide-y divide-zinc-200 text-sm">
                  <thead className="bg-zinc-50 text-zinc-600">
                    <tr>
                      <th className="px-3 py-2 text-left font-medium">Niveau</th>
                      <th className="px-3 py-2 text-left font-medium">Répétitions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200 bg-white">
                    {proposal.linearitySettings?.map((setting, index) => (
                      <tr key={`${setting.level}-${setting.rep}-${index}`}>
                        <td className="px-3 py-2 text-zinc-900">{setting.level}</td>
                        <td className="px-3 py-2 text-zinc-900">{setting.rep}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {hasAccuracySettings && (
            <div>
              <div className="text-xs font-semibold uppercase tracking-[0.18em] text-zinc-500">
                Paramètres exactitude
              </div>
              <div className="mt-2 overflow-hidden rounded-lg border border-zinc-200">
                <table className="min-w-full divide-y divide-zinc-200 text-sm">
                  <thead className="bg-zinc-50 text-zinc-600">
                    <tr>
                      <th className="px-3 py-2 text-left font-medium">Niveau</th>
                      <th className="px-3 py-2 text-left font-medium">Répétitions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200 bg-white">
                    {proposal.accuracySettings?.map((setting, index) => (
                      <tr key={`${setting.level}-${setting.rep}-${index}`}>
                        <td className="px-3 py-2 text-zinc-900">{setting.level}</td>
                        <td className="px-3 py-2 text-zinc-900">{setting.rep}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function OptimizationPage() {
  const [mode, setMode] = useState<Mode>("ask");
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [products, setProducts] = useState<Product[]>([]);
  const [showProductModal, setShowProductModal] = useState(false);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    apiGet<Product[]>("/api/products")
      .then(setProducts)
      .catch(() => {
        /* ignore */
      });
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Load conversation history for optimize mode when product changes
  useEffect(() => {
    if (selectedProductId) {
      apiGet<Message[]>(`/api/history/${selectedProductId}`)
        .then((msgs) => {
          setMessages(
            msgs.map((m) => ({
              ...m,
              timestamp: new Date(m.timestamp).getTime(),
            }))
          );
        })
        .catch(() => {
          setMessages([]);
        });
    }
  }, [selectedProductId]);

    // Load global Ask history (messages with productId = null)
    useEffect(() => {
      if (mode === "ask") {
        apiGet<Message[]>("/api/history/ask")
          .then((msgs) => {
            setMessages(
              msgs.map((m) => ({
                ...m,
                timestamp: new Date(m.timestamp).getTime(),
              }))
            );
          })
          .catch(() => {
            setMessages([]);
          });
      }
    }, [mode]);

  const handleModeChange = (newMode: Mode) => {
    setMode(newMode);
    setMessages([]);
    setInput("");
  };

  const handleOptimizeClick = useCallback(() => {
    setShowProductModal(true);
  }, []);

  const handleProductSelect = useCallback(async (productId: string) => {
    setSelectedProductId(productId);
    setShowProductModal(false);
    // History will be loaded by the useEffect above
  }, []);

  const handleSendMessage = useCallback(async () => {
    if (!input.trim() || loading) return;

    const userContent = input.trim();
    setInput("");

    const userMsgId = `msg-${Date.now()}`;
    const userMessage: Message = {
      id: userMsgId,
      role: "user",
      content: userContent,
      timestamp: Date.now(),
    };
    setMessages((prev) => [...prev, userMessage]);

    setLoading(true);
    setError(null);

    const thinkingMsgId = `msg-thinking-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      {
        id: thinkingMsgId,
        role: "assistant",
        content: "En train de réfléchir...",
        timestamp: Date.now(),
      },
    ]);

    try {
      if (mode === "optimize") {
        // Optimize mode: expects OptimizationProposal
        const res = await apiSend<OptimizationProposal>("/api/optimize", {
          method: "POST",
          body: JSON.stringify({
            productId: selectedProductId,
            userMessage: userContent,
            history: messages,
          }),
        });

        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === thinkingMsgId
              ? {
                  ...msg,
                  content: res.explication,
                  optimizationData: res,
                  proposalState: res.linearitySettings_optimized || res.accuracySettings_optimized ? "pending" : "rejected",
                }
              : msg,
          ),
        );
      } else {
        // Ask mode: expects simple { message: string }
        const res = await apiSend<{ message: string }>("/api/ask", {
          method: "POST",
          body: JSON.stringify({
            query: userContent,
          }),
        });

        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === thinkingMsgId
              ? { ...msg, content: res.message || "Pas de réponse reçue." }
              : msg,
          ),
        );
      }
    } catch (e: unknown) {
      const errorMsg = e instanceof Error ? e.message : String(e);
      setError(errorMsg);
      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === thinkingMsgId ? { ...msg, content: `Erreur: ${errorMsg}` } : msg,
        ),
      );
    } finally {
      setLoading(false);
    }
  }, [input, loading, mode, selectedProductId, messages]);

  const handleProposalResponse = useCallback(
    async (msgId: string, accepted: boolean) => {
      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === msgId
            ? {
                ...msg,
                proposalState: accepted ? "accepted" : "rejected",
              }
            : msg,
        ),
      );

      if (accepted && selectedProductId) {
        const msg = messages.find((m) => m.id === msgId);
        if (msg?.optimizationData) {
          try {
            await apiSend("/api/apply-optimization", {
              method: "POST",
              body: JSON.stringify({
                productId: selectedProductId,
                optimization: msg.optimizationData,
              }),
            });
          } catch (e: unknown) {
            const errorMsg = e instanceof Error ? e.message : String(e);
            setError(errorMsg);
          }
        }
      }
    },
    [selectedProductId, messages],
  );

  return (
    <div className="max-w-4xl mx-auto h-screen flex flex-col">
      <div className="flex items-center justify-between p-4 border-b border-zinc-200">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Optimisation de méthode</h1>
          <p className="mt-1 text-sm text-zinc-600">
            Chatbot d'optimisation : choisissez entre demander des informations ou optimiser.
          </p>
        </div>
        <Link href="/" className="text-sm text-zinc-600 hover:text-zinc-900">
          Retour
        </Link>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 ? (
          <div className="flex items-center justify-center h-full text-center text-zinc-500">
            <div>
              <p className="text-lg font-medium">Bienvenue dans l'optimiseur de méthode</p>
              <p className="mt-2 text-sm">
                Choisissez un mode ci-dessous pour commencer.
              </p>
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-2xl rounded-lg p-4 ${
                  msg.role === "user"
                    ? "bg-zinc-900 text-white"
                    : "bg-zinc-100 text-zinc-900 border border-zinc-200"
                }`}
              >
                <div className="whitespace-pre-wrap text-sm">{msg.content}</div>

                {msg.role === "assistant" && msg.optimizationData && (
                  <OptimizationSummary proposal={msg.optimizationData as OptimizationProposal} />
                )}

                {msg.proposalState === "pending" && msg.optimizationData && (
                  <div className="mt-4 flex gap-3">
                    <button
                      onClick={() => handleProposalResponse(msg.id, true)}
                      className="rounded-md bg-green-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-green-700"
                    >
                      Accepter & appliquer
                    </button>
                    <button
                      onClick={() => handleProposalResponse(msg.id, false)}
                      className="rounded-md bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
                    >
                      Rejeter
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))
        )}
        <div ref={messagesEndRef} />
      </div>

      {error && (
        <div className="px-4 py-3 bg-red-50 border-t border-red-200 text-sm text-red-800">
          {error}
        </div>
      )}

      <div className="border-t border-zinc-200 p-4 bg-zinc-50">
        <div className="flex gap-3">
          <div className="flex-1 flex gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSendMessage();
                }
              }}
              placeholder={mode === "ask" ? "Posez votre question..." : "Entrez votre question..."}
              disabled={loading}
              className="flex-1 rounded-md border border-zinc-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 disabled:bg-zinc-100"
            />
            <button
              onClick={handleSendMessage}
              disabled={loading || !input.trim()}
              className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:cursor-not-allowed disabled:bg-zinc-400"
            >
              {loading ? "..." : "Envoyer"}
            </button>
          </div>

          <div className="flex gap-2">
            <select
              value={mode}
              onChange={(e) => handleModeChange(e.target.value as Mode)}
              disabled={loading}
              className="rounded-md border border-zinc-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 disabled:bg-zinc-100"
            >
              <option value="ask">Ask</option>
              <option value="optimize">Optimize</option>
            </select>

            {mode === "optimize" && (
              <button
                onClick={handleOptimizeClick}
                disabled={loading}
                className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-blue-400"
              >
                Choisir produit
              </button>
            )}
          </div>
        </div>
      </div>

      {showProductModal && (
        <>
          <button
            className="fixed inset-0 z-40 bg-black/20"
            onClick={() => setShowProductModal(false)}
            aria-label="Fermer le modal"
          />
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="rounded-lg border border-zinc-200 bg-white shadow-lg max-w-md w-full p-6">
              <div className="text-lg font-semibold mb-4">Sélectionner un produit</div>
              <div className="space-y-2 max-h-96 overflow-y-auto mb-4">
                {products.map((product) => (
                  <button
                    key={product.id}
                    onClick={() => handleProductSelect(product.id)}
                    className="w-full text-left rounded-md border border-zinc-200 px-3 py-2 hover:bg-zinc-50 text-sm"
                  >
                    <div className="font-medium">{product.name}</div>
                    <div className="text-xs text-zinc-500">{product.type}</div>
                  </button>
                ))}
              </div>
              <button
                onClick={() => setShowProductModal(false)}
                className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium hover:bg-zinc-50"
              >
                Annuler
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
