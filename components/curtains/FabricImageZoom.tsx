"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from 'react';

type Point = { x: number; y: number };
type View = Point & { scale: number };
type TouchPosition = { center: Point; distance: number };
const original: View = { x: 0, y: 0, scale: 1 };
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

function position(node: HTMLElement, clientX: number, clientY: number): Point {
  const bounds = node.getBoundingClientRect();
  return { x: clientX - bounds.left, y: clientY - bounds.top };
}

function zoomFrom(view: View, scale: number, anchor: Point, nextAnchor = anchor): View {
  const ratio = scale / view.scale;
  return { scale, x: nextAnchor.x - (anchor.x - view.x) * ratio, y: nextAnchor.y - (anchor.y - view.y) * ratio };
}

function touchPosition(node: HTMLElement, touches: TouchList): TouchPosition | null {
  if (!touches.length) return null;
  const first = touches[0];
  const second = touches[1];
  if (!second) return { center: position(node, first.clientX, first.clientY), distance: 0 };
  return {
    center: position(node, (first.clientX + second.clientX) / 2, (first.clientY + second.clientY) / 2),
    distance: Math.max(1, Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY)),
  };
}

export default function FabricImageZoom({ active, available, label, image, children }: {
  active: boolean;
  available: boolean;
  label: string;
  image: ReactNode;
  children: ReactNode;
}) {
  const surface = useRef<HTMLButtonElement>(null);
  const current = useRef<View>(original);
  const mouse = useRef<{ id: number; point: Point; moved: boolean } | null>(null);
  const ignoreClick = useRef(false);
  const [view, setView] = useState<View>(original);
  const [animate, setAnimate] = useState(false);
  const [dragging, setDragging] = useState(false);
  const zoomed = view.scale > 1;

  const update = useCallback((next: View, smooth = false) => {
    const node = surface.current;
    if (!node) return;
    const bounded = next.scale === 1 ? original : {
      scale: next.scale,
      x: clamp(next.x, node.clientWidth * (1 - next.scale), 0),
      y: clamp(next.y, node.clientHeight * (1 - next.scale), 0),
    };
    current.current = bounded;
    setAnimate(smooth);
    setView(previous => previous.scale === bounded.scale && previous.x === bounded.x && previous.y === bounded.y ? previous : bounded);
  }, []);

  const reset = useCallback((smooth = true) => {
    const pointer = mouse.current;
    const node = surface.current;
    if (pointer && node?.hasPointerCapture(pointer.id)) node.releasePointerCapture(pointer.id);
    mouse.current = null;
    ignoreClick.current = false;
    setDragging(false);
    update(original, smooth);
  }, [update]);

  useLayoutEffect(() => {
    if (!active || !available) reset(false);
  }, [active, available, reset]);

  useEffect(() => {
    const node = surface.current;
    if (!node || !active || !available) return;
    let touch: TouchPosition | null = null;
    let touchStart: Point | null = null;
    let moved = false;
    let lastTap: { time: number; point: Point } | null = null;

    function wheel(event: WheelEvent) {
      if (current.current.scale === 1 || event.deltaY === 0) return;
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? node!.clientHeight : 1;
      const scale = clamp(current.current.scale * Math.exp(-event.deltaY * unit / 500), 1, 4);
      update(zoomFrom(current.current, scale, position(node!, event.clientX, event.clientY)), true);
    }

    function startTouch(event: TouchEvent) {
      touch = touchPosition(node!, event.targetTouches);
      if (touch?.distance) {
        moved = true;
        lastTap = null;
        if (event.cancelable) event.preventDefault();
      } else {
        touchStart = touch?.center ?? null;
        moved = false;
      }
    }

    function moveTouch(event: TouchEvent) {
      const next = touchPosition(node!, event.targetTouches);
      if (!touch || !next) return;
      const pinch = Boolean(touch.distance && next.distance);
      const view = current.current;
      if (pinch || view.scale > 1) {
        if (event.cancelable) event.preventDefault();
        const scale = pinch ? clamp(view.scale * next.distance / touch.distance, 1, 4) : view.scale;
        update(zoomFrom(view, scale, touch.center, next.center));
      }
      if (pinch || (touchStart && Math.hypot(next.center.x - touchStart.x, next.center.y - touchStart.y) > 6)) moved = true;
      touch = next;
    }

    function endTouch(event: TouchEvent) {
      touch = touchPosition(node!, event.targetTouches);
      if (touch || moved || event.type === 'touchcancel' || !touchStart) return;
      if (event.cancelable) event.preventDefault();
      const now = performance.now();
      const doubleTap = lastTap && now - lastTap.time < 300 &&
        Math.hypot(touchStart.x - lastTap.point.x, touchStart.y - lastTap.point.y) < 24;
      if (doubleTap) {
        lastTap = null;
        reset();
      } else {
        lastTap = { time: now, point: touchStart };
        if (current.current.scale === 1) update(zoomFrom(original, 2, touchStart), true);
      }
      touchStart = null;
    }

    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape' && current.current.scale > 1) reset();
    }

    const resize = new ResizeObserver(() => {
      if (current.current.scale > 1) update(current.current);
    });
    resize.observe(node);
    node.addEventListener('wheel', wheel, { passive: false });
    node.addEventListener('touchstart', startTouch, { passive: false });
    node.addEventListener('touchmove', moveTouch, { passive: false });
    node.addEventListener('touchend', endTouch, { passive: false });
    node.addEventListener('touchcancel', endTouch);
    window.addEventListener('keydown', escape);
    return () => {
      resize.disconnect();
      node.removeEventListener('wheel', wheel);
      node.removeEventListener('touchstart', startTouch);
      node.removeEventListener('touchmove', moveTouch);
      node.removeEventListener('touchend', endTouch);
      node.removeEventListener('touchcancel', endTouch);
      window.removeEventListener('keydown', escape);
    };
  }, [active, available, reset, update]);

  function click(event: MouseEvent<HTMLButtonElement>) {
    if (ignoreClick.current || event.detail > 1 || current.current.scale > 1) return;
    const node = event.currentTarget;
    const anchor = event.detail === 0 ? { x: node.clientWidth / 2, y: node.clientHeight / 2 } : position(node, event.clientX, event.clientY);
    update(zoomFrom(original, 2, anchor), true);
  }

  function startDrag(event: PointerEvent<HTMLButtonElement>) {
    if (event.pointerType === 'touch' || event.button !== 0) return;
    ignoreClick.current = false;
    if (current.current.scale === 1) return;
    mouse.current = { id: event.pointerId, point: { x: event.clientX, y: event.clientY }, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveDrag(event: PointerEvent<HTMLButtonElement>) {
    const drag = mouse.current;
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.point.x, dy = event.clientY - drag.point.y;
    if (!drag.moved && Math.hypot(dx, dy) < 3) return;
    if (!drag.moved) {
      drag.moved = true;
      ignoreClick.current = true;
      setDragging(true);
    }
    drag.point = { x: event.clientX, y: event.clientY };
    const view = current.current;
    update({ scale: view.scale, x: view.x + dx, y: view.y + dy });
  }

  function endDrag(event: PointerEvent<HTMLButtonElement>) {
    if (mouse.current?.id !== event.pointerId) return;
    mouse.current = null;
    setDragging(false);
  }

  return <button ref={surface} type="button" aria-label={label} tabIndex={active ? 0 : -1} disabled={!available}
    onClick={click} onDoubleClick={() => { if (!ignoreClick.current) reset(); }}
    onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={endDrag}
    className="relative aspect-[4/5] w-full shrink-0 snap-start overflow-hidden bg-transparent p-0 text-ink"
    style={{ cursor: !available ? undefined : dragging ? 'grabbing' : zoomed ? 'grab' : 'zoom-in', touchAction: zoomed ? 'none' : 'pan-x pan-y' }}>
    <span className={`pointer-events-none absolute inset-0 origin-top-left select-none ${animate ? 'transition-transform duration-150 ease-out motion-reduce:transition-none' : ''}`}
      style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}>
      {image}
    </span>
    {children}
  </button>;
}
