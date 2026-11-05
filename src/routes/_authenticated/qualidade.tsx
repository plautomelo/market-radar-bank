import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  Info,
  CheckCircle,
  Filter,
  EyeOff,
  Clock,
} from "lucide-react";
import { useIsAdmin } from "@/lib/data";

interface QualityIssue {
  id: string;
  entity_type: string;
  entity_id: string | null;
  source_provider: string | null;
  issue_type: string;
  severity: "low" | "medium" | "high";
  description: string;
  detected_at: string;
  resolution_status: "open" | "resolved" | "ignored";
}

export const Route = createFileRoute("/_authenticated/qualidade")({
  component: QualidadePage,
});

function QualidadePage() {
  const qc = useQueryClient();
  const { data: adminInfo } = useIsAdmin();
  const isAdmin = adminInfo?.role === "admin";
  const [filterSeverity, setFilterSeverity] = useState<string>("all");
  const [filterStatus, setFilterStatus] = useState<string>("open");

  const { data: issues = [], isLoading } = useQuery<QualityIssue[]>({
    queryKey: ["quality_issues"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("data_quality_issues")
        .select("*")
        .order("detected_at", { ascending: false });
      if (error) {
        console.error("Erro ao buscar qualidade:", error);
        return [];
      }
      return (data || []) as QualityIssue[];
    },
  });

  const updateStatusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: "open" | "resolved" | "ignored" }) => {
      const { error } = await supabase
        .from("data_quality_issues")
        .update({ resolution_status: status })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["quality_issues"] });
      qc.invalidateQueries({ queryKey: ["dashboard_overview"] });
    },
  });

  const filteredIssues = issues.filter((i) => {
    if (filterSeverity !== "all" && i.severity !== filterSeverity) return false;
    if (filterStatus !== "all" && i.resolution_status !== filterStatus) return false;
    return true;
  });

  const openCount = issues.filter((i) => i.resolution_status === "open").length;
  const resolvedCount = issues.filter((i) => i.resolution_status === "resolved").length;
  const highCount = issues.filter((i) => i.resolution_status === "open" && i.severity === "high").length;

  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-6 w-6 text-emerald-400" />
            <h1 className="text-2xl font-bold tracking-tight text-white">
              Qualidade dos Dados & Auditoria
            </h1>
          </div>
          <p className="text-sm text-neutral-400 mt-1">
            Garantia de integridade para alimentar os modelos institucionais de decisão.
          </p>
        </div>
      </header>

      {/* Cards de Resumo */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs uppercase tracking-wider text-neutral-400">Problemas Pendentes</span>
            <AlertTriangle className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white">{openCount}</div>
          <p className="text-xs text-neutral-500 mt-1">Requerem atenção ou validação</p>
        </div>

        <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs uppercase tracking-wider text-neutral-400">Gravidade Alta</span>
            <ShieldAlert className="h-4 w-4 text-red-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white">{highCount}</div>
          <p className="text-xs text-neutral-500 mt-1">Podem impactar cálculo de score</p>
        </div>

        <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs uppercase tracking-wider text-neutral-400">Resolvidos / Auditados</span>
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white">{resolvedCount}</div>
          <p className="text-xs text-neutral-500 mt-1">Corrigidos pelo sistema ou admin</p>
        </div>
      </div>

      {/* Barra de Filtros */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-neutral-800 bg-neutral-900/60 p-4">
        <Filter className="h-4 w-4 text-neutral-400" />
        <span className="text-xs font-semibold uppercase text-neutral-400">Filtrar por:</span>

        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className="rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
        >
          <option value="all">Todos os Status</option>
          <option value="open">Abertos (Pendentes)</option>
          <option value="resolved">Resolvidos</option>
          <option value="ignored">Ignorados</option>
        </select>

        <select
          value={filterSeverity}
          onChange={(e) => setFilterSeverity(e.target.value)}
          className="rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
        >
          <option value="all">Todas as Severidades</option>
          <option value="high">Alta</option>
          <option value="medium">Média</option>
          <option value="low">Baixa</option>
        </select>
      </div>

      {/* Tabela de Alertas */}
      <div className="overflow-hidden rounded-xl border border-neutral-800 bg-neutral-900/60">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-neutral-300">
            <thead className="border-b border-neutral-800 bg-neutral-950/50 text-xs uppercase text-neutral-400">
              <tr>
                <th className="px-4 py-3">Severidade</th>
                <th className="px-4 py-3">Tipo de Problema</th>
                <th className="px-4 py-3">Descrição do Alerta</th>
                <th className="px-4 py-3">Data Identificação</th>
                <th className="px-4 py-3">Status</th>
                {isAdmin && <th className="px-4 py-3 text-right">Ação</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-800">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-neutral-500">
                    Carregando auditoria de dados...
                  </td>
                </tr>
              ) : filteredIssues.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-neutral-500">
                    Nenhum alerta de dados encontrado com os filtros selecionados.
                  </td>
                </tr>
              ) : (
                filteredIssues.map((issue) => (
                  <tr key={issue.id} className="hover:bg-neutral-800/40 transition">
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium uppercase ${
                          issue.severity === "high"
                            ? "bg-red-500/10 text-red-400 border border-red-500/20"
                            : issue.severity === "medium"
                            ? "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                            : "bg-blue-500/10 text-blue-400 border border-blue-500/20"
                        }`}
                      >
                        {issue.severity === "high" ? (
                          <AlertTriangle className="h-3 w-3" />
                        ) : (
                          <Info className="h-3 w-3" />
                        )}
                        {issue.severity}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-neutral-200">
                      {issue.issue_type}
                    </td>
                    <td className="px-4 py-3 text-xs text-neutral-300 max-w-md">
                      {issue.description}
                    </td>
                    <td className="px-4 py-3 text-xs text-neutral-400 whitespace-nowrap">
                      <div className="flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {new Date(issue.detected_at).toLocaleString("pt-BR", {
                          day: "2-digit",
                          month: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          issue.resolution_status === "open"
                            ? "bg-amber-500/10 text-amber-400"
                            : issue.resolution_status === "resolved"
                            ? "bg-emerald-500/10 text-emerald-400"
                            : "bg-neutral-800 text-neutral-400"
                        }`}
                      >
                        {issue.resolution_status === "resolved" && <CheckCircle className="h-3 w-3" />}
                        {issue.resolution_status === "open"
                          ? "Pendente"
                          : issue.resolution_status === "resolved"
                          ? "Resolvido"
                          : "Ignorado"}
                      </span>
                    </td>
                    {isAdmin && (
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-2">
                          {issue.resolution_status === "open" ? (
                            <>
                              <button
                                onClick={() =>
                                  updateStatusMutation.mutate({ id: issue.id, status: "resolved" })
                                }
                                disabled={updateStatusMutation.isPending}
                                className="inline-flex items-center gap-1 rounded bg-emerald-500/20 px-2 py-1 text-xs text-emerald-300 hover:bg-emerald-500/30 transition"
                                title="Marcar como resolvido"
                              >
                                <CheckCircle className="h-3 w-3" />
                                Resolver
                              </button>
                              <button
                                onClick={() =>
                                  updateStatusMutation.mutate({ id: issue.id, status: "ignored" })
                                }
                                disabled={updateStatusMutation.isPending}
                                className="inline-flex items-center gap-1 rounded bg-neutral-800 px-2 py-1 text-xs text-neutral-400 hover:bg-neutral-700 transition"
                                title="Ignorar falso positivo"
                              >
                                <EyeOff className="h-3 w-3" />
                              </button>
                            </>
                          ) : (
                            <button
                              onClick={() =>
                                updateStatusMutation.mutate({ id: issue.id, status: "open" })
                              }
                              disabled={updateStatusMutation.isPending}
                              className="text-xs text-neutral-400 hover:text-white underline"
                            >
                              Reabrir
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}