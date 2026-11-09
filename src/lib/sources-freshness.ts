import { supabase } from "@/integrations/supabase/client";

export interface SourcesFreshness {
  defiLlamaLastAt: string | null;
  githubLastAt: string | null;
}

export function formatCollectionDate(isoString?: string | null): string {
  if (!isoString) return "não coletado";
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return "não coletado";
    return d.toLocaleString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "não coletado";
  }
}

export async function fetchSourcesFreshness(): Promise<SourcesFreshness> {
  try {
    const [sourcesRes, runsRes] = await Promise.all([
      supabase
        .from("data_sources")
        .select("provider, last_success_at, last_checked_at")
        .in("provider", ["defillama", "github"]),
      supabase
        .from("collection_runs")
        .select("source_provider, finished_at, started_at, execution_status")
        .in("source_provider", ["defillama", "github"])
        .order("started_at", { ascending: false })
        .limit(10),
    ]);

    let defiLlamaLastAt: string | null = null;
    let githubLastAt: string | null = null;

    if (sourcesRes.data) {
      for (const s of sourcesRes.data) {
        if (s.provider === "defillama") {
          defiLlamaLastAt = s.last_success_at || s.last_checked_at || null;
        } else if (s.provider === "github") {
          githubLastAt = s.last_success_at || s.last_checked_at || null;
        }
      }
    }

    if (runsRes.data) {
      for (const r of runsRes.data) {
        if (r.source_provider === "defillama" && !defiLlamaLastAt) {
          defiLlamaLastAt = r.finished_at || r.started_at || null;
        } else if (r.source_provider === "github" && !githubLastAt) {
          githubLastAt = r.finished_at || r.started_at || null;
        }
      }
    }

    return {
      defiLlamaLastAt,
      githubLastAt,
    };
  } catch {
    return {
      defiLlamaLastAt: null,
      githubLastAt: null,
    };
  }
}
