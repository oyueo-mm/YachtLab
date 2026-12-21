import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, horizontalListSortingStrategy, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import { tr } from "../../i18n/tm";
import { EmoteFace } from "../../play/EmoteGlyph";

export type OrderEntry = { id: string; text: string; name: string; kind?: "emote" | "chat" };

function Chip({ entry, index, last, bar, onMove }: { entry: OrderEntry; index: number; last: boolean; bar: boolean; onMove: (step: -1 | 1) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: entry.id });
  return (
    <li ref={setNodeRef} className={(isDragging ? "dragging " : "") + (entry.kind ? "kind-" + entry.kind + " " : "") + (bar ? "in-bar" : "in-rest")} style={{ transform: CSS.Transform.toString(transform), transition, zIndex: isDragging ? 3 : undefined }}>
      <button type="button" className="inv-order-grip" aria-label={tr("{name} 순서 끌어서 바꾸기 ({p1}번째)", { name: entry.name, p1: index + 1 })} {...attributes} {...listeners}>
        <GripVertical size={14} aria-hidden="true" />
        <span className="inv-order-no" aria-hidden="true">{index + 1}</span>
        {entry.kind === "emote" ? <span className="inv-order-face"><EmoteFace id={entry.id} text={entry.text} /></span> : <span>{entry.text}</span>}
      </button>
      <button type="button" className="icon-button" aria-label={tr("{name} 앞으로", { name: entry.name })} disabled={index === 0} onClick={() => onMove(-1)}>
        <ArrowUp size={14} />
      </button>
      <button type="button" className="icon-button" aria-label={tr("{name} 뒤로", { name: entry.name })} disabled={last} onClick={() => onMove(1)}>
        <ArrowDown size={14} />
      </button>
    </li>
  );
}

/**
 * INVENTORY-SLOT-1 follow-up: the equipped emote/chat order. Drag a chip by its grip (pointer, or Space + arrow keys
 * on the grip), or use the per-item ↑ ↓ buttons. Both end in the same `onReorder`, which the page saves through
 * its existing autosave.
 */
export function InvOrder({ label, entries, onReorder, barCount, barLabel, restLabel }: { label: string; entries: OrderEntry[]; onReorder: (from: number, to: number) => void; /** SOCIAL-UX-3: the first `barCount` entries are the in-match quick bar. */ barCount?: number; barLabel?: string; restLabel?: string }) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const ids = entries.map((e) => e.id);
  const end = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const from = ids.indexOf(String(active.id)), to = ids.indexOf(String(over.id));
    if (from >= 0 && to >= 0) onReorder(from, to);
  };
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={end}>
      <SortableContext items={ids} strategy={horizontalListSortingStrategy}>
        <ol className="inv-order" aria-label={label}>
          {entries.map((entry, n) => (
            <Chip key={entry.id} entry={entry} index={n} last={n === entries.length - 1} bar={barCount === undefined || n < barCount} onMove={(step) => onReorder(n, n + step)} />
          ))}
        </ol>
        {barCount !== undefined && <p className="inv-order-legend"><span className="legend-bar">{barLabel}</span>{entries.length > barCount && <span className="legend-rest">{restLabel}</span>}</p>}
      </SortableContext>
    </DndContext>
  );
}

export { arrayMove };
