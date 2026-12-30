"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { arrayMove, rectSortingStrategy, SortableContext, sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import Link from "next/link";
import { AlertTriangle, Check, LayoutGrid, Plus, RotateCcw, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { api } from "@/lib/api";
import { newWidget, type Layout, type Widget, type WidgetType } from "@/lib/dashboard";
import { formatDateTime } from "@/lib/format";
import type { PortfolioSummary } from "./types";
import { WidgetFrame } from "./widget-frame";
import { AddWidgetDialog } from "./add-widget-dialog";
import { WidgetSettingsDialog } from "./widget-settings-dialog";
import { WidgetBody } from "./widgets";

const REFRESH_MS = 60_000;

export function Dashboard({
  userName,
  initialLayout,
  initialSummary,
}: {
  userName: string;
  initialLayout: Layout;
  initialSummary: PortfolioSummary;
}) {
  const router = useRouter();
  const [layout, setLayout] = useState<Layout>(initialLayout);
  const [summary, setSummary] = useState(initialSummary);
  // Take newer server data (e.g. after an account reset) when this page's state was preserved.
  const [serverSummary, setServerSummary] = useState(initialSummary);
  if (serverSummary !== initialSummary) {
    setServerSummary(initialSummary);
    setSummary(initialSummary);
  }
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [configuring, setConfiguring] = useState<Widget | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Keep prices fresh while the page is open.
  useEffect(() => {
    const id = setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await api<{ summary: PortfolioSummary }>("/api/portfolio");
        setSummary(r.summary);
      } catch {
        /* keep showing the last values */
      }
    }, REFRESH_MS);
    return () => clearInterval(id);
  }, []);

  const persist = useCallback((next: Layout) => {
    setLayout(next);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      api("/api/dashboard", { method: "PUT", body: { layout: next } }).catch((e) =>
        toast.error("Couldn't save your dashboard layout", { description: e instanceof Error ? e.message : undefined }),
      );
    }, 400);
  }, []);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function onDragEnd(e: DragEndEvent) {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const from = layout.findIndex((w) => w.id === active.id);
    const to = layout.findIndex((w) => w.id === over.id);
    persist(arrayMove(layout, from, to));
  }

  function addWidget(type: WidgetType) {
    const id = `w${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
    persist([...layout, newWidget(type, id)]);
    setAdding(false);
    toast.success("Widget added");
  }

  async function reset() {
    const r = await api<{ layout: Layout }>("/api/dashboard", { method: "DELETE" });
    setLayout(r.layout);
    toast.success("Dashboard reset to default");
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Hi, {userName.split(" ")[0]}</h1>
          <p className="text-xs text-muted-foreground">Prices updated {formatDateTime(summary.asOf)} · refreshes every minute</p>
        </div>
        <div className="flex gap-2">
          {editing && (
            <>
              <Button variant="outline" onClick={() => setAdding(true)}>
                <Plus /> Add widget
              </Button>
              <Button variant="ghost" onClick={reset}>
                <RotateCcw /> Reset
              </Button>
            </>
          )}
          <Button variant={editing ? "default" : "outline"} onClick={() => setEditing((v) => !v)}>
            {editing ? <Check /> : <LayoutGrid />}
            {editing ? "Done" : "Customize"}
          </Button>
        </div>
      </div>

      {editing && (
        <p className="rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground">
          Drag widgets by their handle to rearrange them. Use the gear to resize or configure a widget. Changes save automatically.
        </p>
      )}

      {summary.netDepositsCents === 0 && summary.holdings.length === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed px-4 py-3">
          <div className="flex items-center gap-3">
            <Wallet className="size-5 shrink-0 text-muted-foreground" />
            <div>
              <p className="text-sm font-medium">Your wallet is empty</p>
              <p className="text-xs text-muted-foreground">Add any amount of virtual money to start trading. It’s practice money — nothing is charged.</p>
            </div>
          </div>
          <Link href="/wallet" className={buttonVariants()}>Add funds</Link>
        </div>
      )}

      {summary.priceWarnings.length > 0 && (
        <p className="flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
          <AlertTriangle className="size-3.5 shrink-0" />
          Couldn’t refresh prices for {summary.priceWarnings.join(", ")}. Showing the last known price (or cost, if none) until data is available.
        </p>
      )}

      {layout.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed py-16 text-center">
          <p className="text-sm text-muted-foreground">Your dashboard is empty.</p>
          <Button onClick={() => { setEditing(true); setAdding(true); }}>
            <Plus /> Add a widget
          </Button>
        </div>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={layout.map((w) => w.id)} strategy={rectSortingStrategy}>
            <div className="grid grid-flow-row-dense grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {layout.map((w) => (
                <WidgetFrame
                  key={w.id}
                  widget={w}
                  editing={editing}
                  onRemove={() => persist(layout.filter((x) => x.id !== w.id))}
                  onConfigure={() => setConfiguring(w)}
                >
                  <WidgetBody widget={w} summary={summary} onNavigate={(href) => router.push(href)} />
                </WidgetFrame>
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}

      <AddWidgetDialog open={adding} onOpenChange={setAdding} onAdd={addWidget} />
      <WidgetSettingsDialog
        key={configuring?.id ?? "none"}
        widget={configuring}
        onOpenChange={(o) => !o && setConfiguring(null)}
        onSave={(updated) => {
          persist(layout.map((w) => (w.id === updated.id ? updated : w)));
          setConfiguring(null);
        }}
      />
    </div>
  );
}
