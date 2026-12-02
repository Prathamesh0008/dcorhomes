"use client";

import { useEffect, useRef } from 'react';

export const primary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#20372E] px-4 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50';
export const secondary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[#DFE4DA] bg-white px-4 text-sm hover:bg-[#F5F6F2] disabled:opacity-50';
export const control = 'mt-1.5 min-h-11 w-full min-w-0 rounded-lg border border-[#DFE4DA] bg-white px-3 py-2 text-sm outline-none focus:border-[#20372E]';
export const dialogClass = 'm-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-xl border border-[#DFE4DA] bg-white p-0 text-[#20372E] shadow-xl backdrop:bg-black/40';

export function useCatalogueDialog() {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = ref.current!;
    const previous = document.activeElement;
    node.showModal();
    return () => {
      node.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);
  return ref;
}

export function DesignImage({ src, alt, className }: { src: string; alt: string; className: string }) {
  return <img src={src} alt={alt} loading="lazy" decoding="async" className={className} onError={event => {
    event.currentTarget.hidden = true;
  }}/>;
}

export function CurtainDisplayId({ value }: { value?: string }) {
  return value ? <p className="mb-0 mt-1 text-xs font-normal tabular-nums text-[#516458]">{value}</p> : null;
}
