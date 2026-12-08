import { requirePageUser } from "@/server/auth/page-guard";
import { getLayout } from "@/server/services/dashboard";
import { getPortfolioSummary, recordSnapshot } from "@/server/services/portfolio";
import { Dashboard } from "@/components/dashboard/dashboard";

export const metadata = { title: "Dashboard" };

// Signed-in, per-request page (session + live portfolio data): navigations to it
// are allowed to wait for the server rather than render from a static shell.
export const instant = false;

export default async function DashboardPage() {
  const user = await requirePageUser();
  const summary = await getPortfolioSummary(user.id);
  await recordSnapshot(user.id, { summary }).catch((err) => console.error("[dashboard] snapshot failed", err));
  return <Dashboard userName={user.name} initialLayout={await getLayout(user.id)} initialSummary={summary} />;
}
