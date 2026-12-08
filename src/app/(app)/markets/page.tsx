import { MarketsView } from "@/components/market/markets-view";

export const metadata = { title: "Markets" };

// Signed-in, per-request page (session + live portfolio data): navigations to it
// are allowed to wait for the server rather than render from a static shell.
export const instant = false;

export default function MarketsPage() {
  return <MarketsView />;
}
