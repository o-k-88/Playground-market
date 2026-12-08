"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RangeToggle } from "@/components/app/range-toggle";
import { WIDGET_CATALOG, WidgetSchema, type Widget, type WidgetSize } from "@/lib/dashboard";
import { PERFORMANCE_RANGES } from "@/lib/validation";

const SIZE_LABELS = { Small: "sm", Medium: "md", Large: "lg", Full: "full" } as const;
type SizeLabel = keyof typeof SIZE_LABELS;
const labelForSize = (s: WidgetSize) =>
  (Object.keys(SIZE_LABELS) as SizeLabel[]).find((k) => SIZE_LABELS[k] === s)!;

export function WidgetSettingsDialog({
  widget,
  onOpenChange,
  onSave,
}: {
  widget: Widget | null;
  onOpenChange: (o: boolean) => void;
  onSave: (w: Widget) => void;
}) {
  // The parent remounts this dialog (via `key`) for each widget, so props seed state once.
  const [draft, setDraft] = useState<Widget | null>(widget);
  const [symbolsText, setSymbolsText] = useState(
    widget?.type === "watchlist" ? widget.settings.symbols.join(", ") : "",
  );
  const [error, setError] = useState<string | null>(null);

  if (!draft) return <Dialog open={false} />;

  function save() {
    let next: Widget = draft!;
    if (next.type === "watchlist") {
      const symbols = [...new Set(symbolsText.split(/[\s,]+/).map((s) => s.trim().toUpperCase()).filter(Boolean))];
      next = { ...next, settings: { symbols } };
    }
    const parsed = WidgetSchema.safeParse({ ...next, title: next.title?.trim() || undefined });
    if (!parsed.success) {
      setError(
        next.type === "watchlist"
          ? "Enter up to 20 valid ticker symbols, separated by commas."
          : parsed.error.issues[0]?.message ?? "Invalid settings.",
      );
      return;
    }
    onSave(parsed.data);
  }

  return (
    <Dialog open={Boolean(widget)} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Configure “{WIDGET_CATALOG[draft.type].label}”</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="widget-title">Title</Label>
            <Input
              id="widget-title"
              placeholder={WIDGET_CATALOG[draft.type].label}
              maxLength={40}
              value={draft.title ?? ""}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            />
          </div>
          <Setting label="Size">
            <RangeToggle
              options={Object.keys(SIZE_LABELS) as SizeLabel[]}
              value={labelForSize(draft.size)}
              onChange={(l) => setDraft({ ...draft, size: SIZE_LABELS[l] })}
            />
          </Setting>

          {draft.type === "performance" && (
            <>
              <Setting label="Time range">
                <RangeToggle
                  options={PERFORMANCE_RANGES}
                  value={draft.settings.range}
                  onChange={(range) => setDraft({ ...draft, settings: { ...draft.settings, range } })}
                />
              </Setting>
              <Setting label="Show">
                <RangeToggle
                  options={["Value", "Return %"] as const}
                  value={draft.settings.metric === "value" ? "Value" : "Return %"}
                  onChange={(m) =>
                    setDraft({ ...draft, settings: { ...draft.settings, metric: m === "Value" ? "value" : "return" } })
                  }
                />
              </Setting>
            </>
          )}

          {draft.type === "holdings" && (
            <Setting label="Sort by">
              <RangeToggle
                options={["Value", "Symbol", "Day change", "P/L"] as const}
                value={({ value: "Value", symbol: "Symbol", dayChange: "Day change", unrealizedPl: "P/L" } as const)[draft.settings.sortBy]}
                onChange={(l) =>
                  setDraft({
                    ...draft,
                    settings: {
                      sortBy: ({ Value: "value", Symbol: "symbol", "Day change": "dayChange", "P/L": "unrealizedPl" } as const)[l],
                    },
                  })
                }
              />
            </Setting>
          )}

          {draft.type === "recent-transactions" && (
            <Setting label="Items to show">
              <RangeToggle
                options={["3", "6", "10", "15"] as const}
                value={(["3", "6", "10", "15"] as const).find((v) => Number(v) === draft.settings.count) ?? "6"}
                onChange={(v) => setDraft({ ...draft, settings: { count: Number(v) } })}
              />
            </Setting>
          )}

          {draft.type === "watchlist" && (
            <div className="space-y-1.5">
              <Label htmlFor="watch-symbols">Symbols</Label>
              <Input
                id="watch-symbols"
                value={symbolsText}
                onChange={(e) => setSymbolsText(e.target.value)}
                placeholder="AAPL, MSFT, SPY"
              />
              <p className="text-xs text-muted-foreground">Up to 20 tickers, separated by commas.</p>
            </div>
          )}

          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Setting({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-sm font-medium">{label}</span>
      {children}
    </div>
  );
}
