import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { dashboardConfigs } from "@/server/db/schema";
import { defaultLayout, LayoutSchema, type Layout } from "@/lib/dashboard";

export async function getLayout(userId: number): Promise<Layout> {
  const db = await getDb();
  const row = await db
    .select({ layoutJson: dashboardConfigs.layoutJson })
    .from(dashboardConfigs)
    .where(eq(dashboardConfigs.userId, userId))
    .get();
  if (!row) return defaultLayout();
  try {
    const parsed = LayoutSchema.safeParse(JSON.parse(row.layoutJson));
    return parsed.success ? parsed.data : defaultLayout();
  } catch {
    return defaultLayout();
  }
}

/** `layout` must already be validated with LayoutSchema. */
export async function saveLayout(userId: number, layout: Layout) {
  const json = JSON.stringify(layout);
  const db = await getDb();
  await db
    .insert(dashboardConfigs)
    .values({ userId, layoutJson: json })
    .onConflictDoUpdate({
      target: dashboardConfigs.userId,
      set: { layoutJson: json, updatedAt: new Date() },
    });
}
