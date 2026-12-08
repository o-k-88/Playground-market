import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChartLine, LayoutDashboard, ShieldCheck, Wallet } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { getCurrentUser } from "@/server/auth/session";
import { Logo } from "@/components/app/logo";

async function RedirectIfSignedIn() {
  if (await getCurrentUser()) redirect("/dashboard");
  return null;
}

export default function Home() {

  const features = [
    { icon: Wallet, title: "Virtual wallet", text: "Start with virtual cash and top up any time. No real money, ever." },
    { icon: ChartLine, title: "Real market prices", text: "Trade NYSE and NASDAQ stocks and ETFs at actual quotes, with fractional shares." },
    { icon: LayoutDashboard, title: "Your dashboard", text: "Track value, P/L and performance with widgets you can arrange yourself." },
    { icon: ShieldCheck, title: "Risk-free practice", text: "Learn how investing works before putting a single real dollar on the line." },
  ];

  return (
    <main className="flex flex-1 flex-col">
      <Suspense>
        <RedirectIfSignedIn />
      </Suspense>
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-5">
        <Logo />
        <div className="flex gap-2">
          <Link href="/login" className={buttonVariants({ variant: "ghost" })}>Sign in</Link>
          <Link href="/register" className={buttonVariants()}>Create account</Link>
        </div>
      </header>
      <section className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center gap-12 px-6 py-16">
        <div className="max-w-2xl space-y-5">
          <p className="text-sm font-medium text-muted-foreground">A stock market simulator</p>
          <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
            Practice investing with virtual money.
          </h1>
          <p className="text-lg text-muted-foreground">
            Buy and sell real US stocks and ETFs at market prices, build a portfolio and see how it
            performs, without risking a cent.
          </p>
          <div className="flex gap-3">
            <Link href="/register" className={buttonVariants({ size: "lg" })}>Get started, it’s free</Link>
            <Link href="/login" className={buttonVariants({ size: "lg", variant: "outline" })}>I have an account</Link>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((f) => (
            <div key={f.title} className="rounded-xl border bg-card p-5">
              <f.icon className="mb-3 size-5 text-muted-foreground" />
              <h2 className="font-medium">{f.title}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{f.text}</p>
            </div>
          ))}
        </div>
      </section>
      <footer className="mx-auto w-full max-w-6xl px-6 py-6 text-xs text-muted-foreground">
        Simulation only. No brokerage account, no real trades, no investment advice.
      </footer>
    </main>
  );
}
