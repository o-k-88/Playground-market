"use client";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { WIDGET_CATALOG, type WidgetType } from "@/lib/dashboard";

export function AddWidgetDialog({
  open,
  onOpenChange,
  onAdd,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onAdd: (t: WidgetType) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add a widget</DialogTitle>
          <DialogDescription>Widgets can be added more than once, e.g. two charts with different ranges.</DialogDescription>
        </DialogHeader>
        <ul className="-mx-2 max-h-[60vh] space-y-0.5 overflow-y-auto">
          {(Object.keys(WIDGET_CATALOG) as WidgetType[]).map((t) => (
            <li key={t}>
              <button
                type="button"
                onClick={() => onAdd(t)}
                className="w-full rounded-md px-2 py-2 text-left hover:bg-muted"
              >
                <div className="text-sm font-medium">{WIDGET_CATALOG[t].label}</div>
                <div className="text-xs text-muted-foreground">{WIDGET_CATALOG[t].description}</div>
              </button>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
