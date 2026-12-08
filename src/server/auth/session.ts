import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { io } from "next/cache";
import { eq, lt } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { sessions, users } from "@/server/db/schema";
import { env } from "@/server/env";
import { UnauthorizedError } from "@/server/errors";

export const SESSION_COOKIE = "psm_session";
const DAY_MS = 24 * 60 * 60 * 1000;

export type SessionUser = { id: number; email: string; name: string };

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Database-backed sessions: the browser holds a random 256-bit token in an
 * HttpOnly cookie; the database only stores its SHA-256, so a leaked DB
 * cannot be used to hijack sessions. Sessions can be revoked server-side.
 */
export async function createSession(userId: number) {
  const token = randomBytes(32).toString("base64url");
  const ttl = env().SESSION_TTL_DAYS * DAY_MS;
  const expiresAt = new Date(Date.now() + ttl);
  const db = await getDb();
  await db.insert(sessions).values({ id: hashToken(token), userId, expiresAt });
  // Opportunistic cleanup of expired sessions.
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));

  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: env().NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) {
    await (await getDb()).delete(sessions).where(eq(sessions.id, hashToken(token)));
  }
  store.delete(SESSION_COOKIE);
}

/** The signed-in user for this request, or null. Memoized per request. */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  // Everything below (DB lookup, expiry check against the clock, and the
  // per-user data the caller loads next) must run per request, never in a
  // prerender. With Partial Prefetching, cookies() can resolve during a
  // runtime prefetch, so explicitly end the prerendered portion here.
  await io();

  const db = await getDb();
  const id = hashToken(token);
  const row = await db
    .select({
      expiresAt: sessions.expiresAt,
      userId: users.id,
      email: users.email,
      name: users.name,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.id, id))
    .get();

  if (!row) return null;
  const now = Date.now();
  if (row.expiresAt.getTime() <= now) {
    await db.delete(sessions).where(eq(sessions.id, id));
    return null;
  }

  return { id: row.userId, email: row.email, name: row.name };
});

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw new UnauthorizedError();
  return user;
}
