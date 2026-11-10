import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import { collectionRequest, COLLECTION_SCHEDULES } from "@/lib/collection-policy";

export const Route = createFileRoute("/api/public/cron/sync")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const parsed = collectionRequest.safeParse(await request.json().catch(() => null));
        if (!parsed.success) return Response.json({ error: "Fonte inválida" }, { status: 400 });
        // Nitro attaches the supported per-request lifecycle hook in production.
        const req = request as Request & { waitUntil?: (work: Promise<unknown>) => void };
        const work = async () => {
          const { runCollection } = await import("@/lib/collection-runner.server");
          const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
          await db.from("collection_automation").update({ last_triggered_at: new Date().toISOString() }).eq("provider", parsed.data.provider);
          return runCollection(parsed.data.provider, COLLECTION_SCHEDULES[parsed.data.provider].limit);
        };
        if (req.waitUntil) {
          req.waitUntil(work().catch((error: unknown) => console.error("Coleta automática falhou", error)));
          return Response.json({ accepted: true }, { status: 202 });
        }
        // Local Vite has no background lifecycle; await it for real verification.
        await work();
        return Response.json({ completed: true });
      },
    },
  },
});