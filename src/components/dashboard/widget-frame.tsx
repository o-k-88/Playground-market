"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Settings2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardAction } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { WIDGET_CATALOG, type Widget } from "@/lib/dashboard";

const SIZE_CLASS: Record<Widget["size"], string> = {
  sm: "col-span-1",
  md: "col-span-1 sm:col-span-2",
  lg: "col-span-1 sm:col-span-2 lg:col-span-3",
  full: "col-span-1 sm:col-span-2 lg:col-span-4",
};

export function WidgetFrame({
  widget,
  editing,
  onRemove,
  onConfigure,
  children,
}: {
  widget: Widget;
  editing: boolean;
  onRemove: () => void;
  onConfigure: () => void;
  children: React.ReactNode;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: widget.id,
    disabled: !editing,
  });
  const title = widget.title || WIDGET_CATALOG[widget.type].label;

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(SIZE_CLASS[widget.size], isDragging && "z-10 opacity-80")}
    >
      <Card className={cn("h-full", editing && "ring-2 ring-dashed ring-border")}>
        <CardHeader>
          <CardTitle className="flex items-center gap-1 text-sm font-medium text-muted-foreground">
            {editing && (
              <button
                ref={setActivatorNodeRef}
                {...attributes}
                {...listeners}
                className="-ml-1 cursor-grab touch-none rounded p-0.5 text-muted-foreground hover:bg-muted active:cursor-grabbing"
                aria-label={`Move ${title}`}
              >
                <GripVertical className="size-4" />
              </button>
            )}
            {title}
          </CardTitle>
          {editing && (
            <CardAction className="flex gap-0.5">
              <Button variant="ghost" size="icon-xs" onClick={onConfigure} aria-label={`Configure ${title}`}>
                <Settings2 />
              </Button>
              <Button variant="ghost" size="icon-xs" onClick={onRemove} aria-label={`Remove ${title}`}>
                <X />
              </Button>
            </CardAction>
          )}
        </CardHeader>
        <CardContent className="flex-1">{children}</CardContent>
      </Card>
    </div>
  );
}
