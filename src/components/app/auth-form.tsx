"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, ApiClientError } from "@/lib/api";
import { safeNextPath } from "@/lib/safe-redirect";
import { LoginSchema, RegisterSchema } from "@/lib/validation";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const params = useSearchParams();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const data = Object.fromEntries(new FormData(e.currentTarget));
    const parsed = (mode === "login" ? LoginSchema : RegisterSchema).safeParse(data);
    if (!parsed.success) {
      const f: Record<string, string> = {};
      for (const i of parsed.error.issues) f[String(i.path[0])] ??= i.message;
      setFields(f);
      return;
    }
    setFields({});
    setPending(true);
    try {
      await api(`/api/auth/${mode}`, { method: "POST", body: parsed.data });
      // Only allow same-origin redirects (see safeNextPath for the bypasses it blocks).
      router.replace(safeNextPath(params.get("next"), window.location.origin));
      router.refresh();
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
        if (err.fields) setFields(err.fields);
      } else setError("Network error. Please try again.");
      setPending(false);
    }
  }

  const isLogin = mode === "login";
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">{isLogin ? "Welcome back" : "Create your account"}</CardTitle>
        <CardDescription>
          {isLogin ? "Sign in to your simulator account." : "You'll start with a virtual cash balance to practice with."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          {!isLogin && (
            <Field name="name" label="Name" autoComplete="name" error={fields.name} />
          )}
          <Field name="email" label="Email" type="email" autoComplete="email" error={fields.email} />
          <Field
            name="password"
            label="Password"
            type="password"
            autoComplete={isLogin ? "current-password" : "new-password"}
            error={fields.password}
            hint={isLogin ? undefined : "At least 8 characters."}
          />
          {error && (
            <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" className="w-full" size="lg" disabled={pending}>
            {pending && <Loader2 className="animate-spin" />}
            {isLogin ? "Sign in" : "Create account"}
          </Button>
        </form>
        <p className="mt-4 text-center text-sm text-muted-foreground">
          {isLogin ? "New here? " : "Already have an account? "}
          <Link href={isLogin ? "/register" : "/login"} className="font-medium text-foreground underline-offset-4 hover:underline">
            {isLogin ? "Create an account" : "Sign in"}
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}

function Field({
  name,
  label,
  error,
  hint,
  ...props
}: { name: string; label: string; error?: string; hint?: string } & React.ComponentProps<"input">) {
  const msgId = error || hint ? `${name}-msg` : undefined;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} aria-invalid={Boolean(error)} aria-describedby={msgId} {...props} />
      {msgId && (
        <p
          id={msgId}
          role={error ? "alert" : undefined}
          className={error ? "text-xs text-destructive" : "text-xs text-muted-foreground"}
        >
          {error ?? hint}
        </p>
      )}
    </div>
  );
}
