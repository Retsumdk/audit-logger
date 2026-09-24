import type { AuditLogger } from "./logger.js";
import type { AuditEvent } from "./types.js";

/**
 * Minimal HTTP server exposing the audit logger over JSON endpoints.
 * Works with any fetch-compatible runtime (Bun.serve, Node 18+, Hono).
 */
export function createServer(logger: AuditLogger) {
  return async (req: Request): Promise<Response> => {
    const url = new URL(req.url);
    const path = url.pathname;

    try {
      if (req.method === "GET" && path === "/health") {
        return Response.json({ ok: true });
      }

      if (req.method === "POST" && path === "/api/audit") {
        const body = (await req.json()) as AuditEvent;
        if (!body.actor || !body.action) {
          return Response.json({ error: "actor and action are required" }, { status: 400 });
        }
        const entry = await logger.append(body);
        return Response.json(entry, { status: 201 });
      }

      if (req.method === "GET" && path === "/api/audit") {
        const entries = await logger.query({
          actor: url.searchParams.get("actor") ?? undefined,
          action: url.searchParams.get("action") ?? undefined,
          resource: url.searchParams.get("resource") ?? undefined,
          limit: url.searchParams.has("limit")
            ? Number(url.searchParams.get("limit"))
            : undefined,
        });
        return Response.json(entries);
      }

      if (req.method === "GET" && path === "/api/audit/verify") {
        return Response.json(await logger.verify());
      }

      if (req.method === "GET" && path === "/api/audit/stats") {
        return Response.json(await logger.stats());
      }

      return Response.json({ error: "Not found" }, { status: 404 });
    } catch (err) {
      return Response.json(
        { error: err instanceof Error ? err.message : "Internal error" },
        { status: 500 },
      );
    }
  };
}
