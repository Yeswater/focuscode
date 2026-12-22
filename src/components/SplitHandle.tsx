import {
  useEffect,
  useRef,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  SPLIT_DIVIDER_WIDTH,
  SPLIT_MAX_PERCENT,
  SPLIT_MIN_PERCENT,
  splitPercentFromClientX,
  stepSplitPercent,
} from "../lib/resizable-split";

type SplitHandleProps = {
  label: string;
  value: number;
  resetValue: number;
  minLeftPx: number;
  minRightPx: number;
  onChange: (value: number) => void;
  onReset: () => void;
};

function applyDomPercent(
  container: HTMLElement,
  handle: HTMLElement,
  percent: number,
) {
  container.style.setProperty("--split-left", `${percent}%`);
  handle.setAttribute("aria-valuenow", String(Math.round(percent)));
}

function handleMetrics(handle: HTMLElement) {
  const container = handle.parentElement;
  if (!container) return null;
  const rect = container.getBoundingClientRect();
  return {
    container,
    containerLeft: rect.left + container.clientLeft,
    containerWidth: container.clientWidth,
    dividerWidth: handle.offsetWidth || SPLIT_DIVIDER_WIDTH,
  };
}

export function SplitHandle({
  label,
  value,
  resetValue,
  minLeftPx,
  minRightPx,
  onChange,
  onReset,
}: SplitHandleProps) {
  const handleRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ pointerId: number; latest: number } | null>(null);

  useEffect(
    () => () => {
      document.body.classList.remove("is-split-resizing");
    },
    [],
  );

  function preview(clientX: number) {
    const handle = handleRef.current;
    if (!handle) return null;
    const metrics = handleMetrics(handle);
    if (!metrics) return null;
    const percent = splitPercentFromClientX({
      clientX,
      containerLeft: metrics.containerLeft,
      containerWidth: metrics.containerWidth,
      dividerWidth: metrics.dividerWidth,
      minLeftPx,
      minRightPx,
    });
    applyDomPercent(metrics.container, handle, percent);
    return percent;
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    const handle = event.currentTarget;
    const percent = preview(event.clientX);
    if (percent === null) return;
    event.preventDefault();
    handle.focus({ preventScroll: true });
    handle.setPointerCapture(event.pointerId);
    handle.classList.add("is-dragging");
    document.body.classList.add("is-split-resizing");
    dragRef.current = { pointerId: event.pointerId, latest: percent };
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const percent = preview(event.clientX);
    if (percent === null) return;
    drag.latest = percent;
  }

  function finishDrag(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    const handle = event.currentTarget;
    handle.classList.remove("is-dragging");
    document.body.classList.remove("is-split-resizing");
    if (handle.hasPointerCapture(event.pointerId)) {
      handle.releasePointerCapture(event.pointerId);
    }
    onChange(drag.latest);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const handle = event.currentTarget;
    const metrics = handleMetrics(handle);
    if (!metrics) return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const delta = (event.shiftKey ? 5 : 2) * (event.key === "ArrowRight" ? 1 : -1);
      onChange(
        stepSplitPercent({
          current: value,
          delta,
          containerWidth: metrics.containerWidth,
          dividerWidth: metrics.dividerWidth,
          minLeftPx,
          minRightPx,
        }),
      );
      return;
    }
    if (event.key === "Home") {
      event.preventDefault();
      const handle = handleRef.current;
      if (handle) {
        const metrics = handleMetrics(handle);
        if (metrics) applyDomPercent(metrics.container, handle, resetValue);
      }
      onReset();
    }
  }

  function handleDoubleClick() {
    const handle = handleRef.current;
    if (handle) {
      const metrics = handleMetrics(handle);
      if (metrics) applyDomPercent(metrics.container, handle, resetValue);
    }
    onReset();
  }

  return (
    <div
      ref={handleRef}
      className="split-handle"
      role="separator"
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemin={SPLIT_MIN_PERCENT}
      aria-valuemax={SPLIT_MAX_PERCENT}
      aria-valuenow={Math.round(value)}
      tabIndex={0}
      title="左右拖动调整区域宽度，双击恢复默认"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      onLostPointerCapture={finishDrag}
      onKeyDown={handleKeyDown}
      onDoubleClick={handleDoubleClick}
    />
  );
}
