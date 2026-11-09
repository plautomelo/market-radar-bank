import { createStart, createCsrfMiddleware, createMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "./lib/error-page";
import { attachSupabaseAuth } from "@/integrations/supabase/auth-attacher";

const errorMiddleware = createMiddleware().server(async (ctx) => {
  const { next } = ctx;
  try {
    return await next();
  } catch (error) {
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    console.error(error);

    // Se for chamada de Server Function (RPC do TanStack Start), sempre responder JSON legível
    // para não quebrar o cliente com "Invariant failed: expected content-type header to be set"
    if ((ctx as any).handlerType === "serverFn") {
      const message = error instanceof Error ? error.message : "Erro interno no servidor";
      return new Response(JSON.stringify({ error: message }), {
        status: 500,
        headers: { "content-type": "application/json; charset=utf-8" },
      });
    }

    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

// Start installs this automatically when src/start.ts is absent; defining the
// file opts out, so re-add it explicitly to keep server functions protected
// from cross-site requests.
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
  allowRequestsWithoutOriginCheck: process.env["NODE_ENV"] !== "production",
  origin: (origin, ctx) => {
    try {
      const u = new URL(ctx.request.url);
      if (origin === u.origin) return true;
      const oHost = new URL(origin).hostname;
      if (
        (oHost === "localhost" || oHost === "127.0.0.1") &&
        (u.hostname === "localhost" || u.hostname === "127.0.0.1")
      ) {
        return true;
      }
      return false;
    } catch {
      return false;
    }
  },
  failureResponse: () =>
    new Response(JSON.stringify({ error: "Forbidden (CSRF check failed)" }), {
      status: 403,
      headers: { "content-type": "application/json" },
    }),
});

export const startInstance = createStart(() => ({
  functionMiddleware: [attachSupabaseAuth],
  requestMiddleware: [errorMiddleware, csrfMiddleware],
}));
