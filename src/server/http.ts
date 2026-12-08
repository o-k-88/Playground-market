import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { z, ZodError } from "zod";
import { AppError } from "@/server/errors";
import { requireUser, type SessionUser } from "@/server/auth/session";

export type ApiError = { error: { code: string; message: string; fields?: Record<string, string> } };

export function json<T>(data: T, init?: ResponseInit) {
  return NextResponse.json(data, {
    ...init,
    headers: { "Cache-Control": "no-store", ...init?.headers },
  });
}

function errorResponse(err: unknown) {
  // Let Next.js internal control-flow errors (prerender bail-outs, redirects) through.
  unstable_rethrow(err);
  if (err instanceof ZodError) {
    const fields: Record<string, string> = {};
    for (const issue of err.issues) {
      const key = issue.path.join(".") || "_";
      fields[key] ??= issue.message;
    }
    return json<ApiError>(
      { error: { code: "validation_error", message: err.issues[0]?.message ?? "Invalid input.", fields } },
      { status: 400 },
    );
  }
  if (err instanceof AppError) {
    return json<ApiError>({ error: { code: err.code, message: err.message } }, { status: err.status });
  }
  console.error("[api] unhandled error", err);
  return json<ApiError>(
    { error: { code: "internal_error", message: "Something went wrong. Please try again." } },
    { status: 500 },
  );
}

/**
 * Rejects state-changing requests that come from another origin (CSRF
 * defence in depth, on top of SameSite=Lax cookies and JSON-only bodies).
 */
function assertSameOrigin(req: NextRequest) {
  if (req.method === "GET" || req.method === "HEAD") return;
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !host || new URL(origin).host !== host) {
    throw new AppError("Cross-origin request rejected.", 403, "forbidden");
  }
  if (!req.headers.get("content-type")?.includes("application/json")) {
    throw new AppError("Expected a JSON request body.", 415, "unsupported_media_type");
  }
}

export async function parseBody<S extends z.ZodType>(req: NextRequest, schema: S): Promise<z.infer<S>> {
  const raw = await req.json().catch(() => {
    throw new AppError("Request body must be valid JSON.");
  });
  return schema.parse(raw);
}

type Ctx<P> = { params: Promise<P> };

/** Public endpoint (login/register). */
export function publicRoute<P = object>(handler: (req: NextRequest, ctx: Ctx<P>) => Promise<Response>) {
  return async (req: NextRequest, ctx: Ctx<P>) => {
    try {
      assertSameOrigin(req);
      return await handler(req, ctx);
    } catch (err) {
      return errorResponse(err);
    }
  };
}

/** Authenticated endpoint: the handler receives the signed-in user. */
export function authedRoute<P = object>(
  handler: (req: NextRequest, user: SessionUser, ctx: Ctx<P>) => Promise<Response>,
) {
  return async (req: NextRequest, ctx: Ctx<P>) => {
    try {
      assertSameOrigin(req);
      const user = await requireUser();
      return await handler(req, user, ctx);
    } catch (err) {
      return errorResponse(err);
    }
  };
}
