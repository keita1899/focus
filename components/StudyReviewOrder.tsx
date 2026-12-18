import { useState } from "react";

type SortableReview = { key: string; unitId?: string };
type DropPosition = { key: string; side: "before" | "after" };

export function useStudyReviewOrder(items: SortableReview[], onReorder: (unitId: string, keys: string[]) => void) {
  const [drop, setDrop] = useState<DropPosition>();
  const [dragging, setDragging] = useState<string>();

  function move(item: SortableReview, target: DropPosition) {
    if (!item.unitId || item.key === target.key) return;
    const keys = items.filter(({ unitId }) => unitId === item.unitId).map(({ key }) => key);
    if (!keys.includes(target.key)) return;
    const order = keys.filter((key) => key !== item.key);
    order.splice(order.indexOf(target.key) + Number(target.side === "after"), 0, item.key);
    if (order.some((key, index) => key !== keys[index])) onReorder(item.unitId, order);
  }

  function positionAt(handle: HTMLButtonElement, item: SortableReview, x: number, y: number): DropPosition | undefined {
    const card = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-review-order-key]");
    if (!card || card.closest("[data-review-order-list]") !== handle.closest("[data-review-order-list]")) return;
    const key = card.dataset.reviewOrderKey;
    if (!key || key === item.key || !items.some((candidate) => candidate.key === key && candidate.unitId === item.unitId)) return;
    const { top, height } = card.getBoundingClientRect();
    return { key, side: y < top + height / 2 ? "before" : "after" };
  }

  function clearDrag() {
    setDragging(undefined);
    setDrop(undefined);
  }

  return {
    card: (key: string) => ({
      "data-review-order-key": key,
      "data-review-dragging": dragging === key || undefined,
      "data-review-drop": drop?.key === key ? drop.side : undefined,
    }),
    handle: (key: string, label: string) => {
      const item = items.find((entry) => entry.key === key);
      if (!item?.unitId) return null;
      const siblings = items.filter(({ unitId }) => unitId === item.unitId);
      if (siblings.length < 2) return null;
      return <button
        className="studyReviewDragHandle"
        type="button"
        aria-label={`${label}を並べ替え`}
        aria-keyshortcuts="ArrowUp ArrowDown"
        title="ドラッグまたは上下キーで並べ替え"
        onDoubleClick={(event) => event.stopPropagation()}
        onPointerDown={(event) => {
          if (event.button !== 0 || !event.isPrimary) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          setDragging(key);
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            setDrop(positionAt(event.currentTarget, item, event.clientX, event.clientY));
          }
        }}
        onPointerUp={(event) => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
          const target = positionAt(event.currentTarget, item, event.clientX, event.clientY);
          if (target) move(item, target);
          clearDrag();
        }}
        onLostPointerCapture={clearDrag}
        onKeyDown={(event) => {
          if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
          event.preventDefault();
          const previous = event.key === "ArrowUp";
          const sibling = siblings[siblings.indexOf(item) + (previous ? -1 : 1)];
          if (sibling) move(item, { key: sibling.key, side: previous ? "before" : "after" });
        }}
      >
        <svg aria-hidden="true" viewBox="0 0 16 20" width="16" height="20" fill="currentColor">
          <path d="M5 3a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm6 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3ZM5 8.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm6 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3ZM5 14a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm6 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z" />
        </svg>
      </button>;
    },
  };
}
