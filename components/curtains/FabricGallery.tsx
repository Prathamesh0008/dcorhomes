"use client";

import { useRef, useState } from 'react';
import type { FabricImage } from '@/lib/curtains/fabric-images';
import FabricImageZoom from './FabricImageZoom';

export default function FabricGallery({ photos, name }: { photos: FabricImage[]; name: string }) {
  const rail = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [loaded, setLoaded] = useState<Record<string, boolean>>({});
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  const [retry, setRetry] = useState(0);
  const current = photos[index] || photos[0];

  function select(next: number) {
    const node = rail.current;
    if (!node) return;
    setIndex(next);
    node.scrollTo({ left: node.clientWidth * next, behavior: 'instant' });
  }

  function navigate(key: string) {
    if (key === 'ArrowRight') select(Math.min(photos.length - 1, index + 1));
    else if (key === 'ArrowLeft') select(Math.max(0, index - 1));
    else if (key === 'Home') select(0);
    else if (key === 'End') select(photos.length - 1);
    else return false;
    return true;
  }

  if (!current) return <div className="flex aspect-[4/5] items-center justify-center bg-cream p-8 text-center text-[14px] leading-7 text-muted">Photograph unavailable. Request a fabric sample.</div>;
  return <div className="min-w-0" data-testid="fabric-viewer">
    <div ref={rail} className="flex snap-x snap-mandatory overflow-x-auto rounded-none bg-sand"
      aria-label="Fabric photograph gallery" tabIndex={0}
      onKeyDown={event => { if (navigate(event.key)) event.preventDefault(); }}
      onScroll={event => {
        const node = event.currentTarget;
        if (node.clientWidth) setIndex(Math.max(0, Math.min(photos.length - 1, Math.round(node.scrollLeft / node.clientWidth))));
      }}>
      {photos.map((photo, i) => <FabricImageZoom
        key={`${photo.src}:${i}`} active={index === i} available={!!loaded[photo.src] && !failed[photo.src]}
        label={`Zoom ${name} photograph ${i + 1}`}
        image={<img key={retry} src={retry ? `${photo.src}${photo.src.includes('?') ? '&' : '?'}retry=${retry}` : photo.src}
          alt={`${name}: ${photo.kind}`} data-image-mode={photo.mode} draggable={false}
          ref={node => {
            if (node?.complete && node.naturalWidth && !loaded[photo.src]) setLoaded(state => ({ ...state, [photo.src]: true }));
          }}
          onLoad={() => setLoaded(state => ({ ...state, [photo.src]: true }))}
          onError={() => setFailed(state => ({ ...state, [photo.src]: true }))}
          loading={i === 0 ? 'eager' : 'lazy'} fetchPriority={i === 0 ? 'high' : 'auto'} decoding="async"
          className="absolute inset-0 h-full w-full object-cover"/>}>
        {!loaded[photo.src] && !failed[photo.src] && <span role="status" className="pointer-events-none absolute inset-0 grid place-items-center bg-sand text-[13px]">Loading fabric...</span>}
        {failed[photo.src]
          ? <span role="alert" className="pointer-events-none absolute inset-0 grid place-items-center bg-cream p-8 text-[14px]">Photograph could not load. Use Retry image below.</span>
          : <span className="pointer-events-none absolute left-4 top-4 bg-paper/90 px-3 py-2 text-[12px]">
            {photo.mode === 'digital' ? 'Digital preview' : photo.mode === 'reference' ? 'Fabric reference' : 'Shade photograph'}
          </span>}
      </FabricImageZoom>)}
    </div>
    <div className="mt-4 flex flex-wrap items-center justify-between gap-x-3 text-[12px] leading-6 text-muted">
      <p role="status" className="m-0">{current.kind} / {index + 1} of {photos.length}</p>
      <div className="flex shrink-0 gap-3">
        {failed[current.src] && <button type="button" className="min-h-11 underline" onClick={() => { setFailed({}); setLoaded({}); setRetry(n => n + 1); }}>Retry image</button>}
        {photos.length > 1 && <>
          <button type="button" disabled={index === 0} onClick={() => select(index - 1)} className="min-h-11 underline disabled:opacity-30">Previous</button>
          <button type="button" disabled={index === photos.length - 1} onClick={() => select(index + 1)} className="min-h-11 underline disabled:opacity-30">Next</button>
        </>}
      </div>
    </div>
    <div className="mt-4 flex gap-3 overflow-x-auto pb-3">
      {photos.map((photo, i) => <button type="button" key={`${photo.src}:${i}`} onClick={() => select(i)}
        aria-label={`View fabric reference ${i + 1}`} aria-pressed={index === i}
        className="relative h-[100px] w-20 shrink-0 overflow-hidden border border-solid border-transparent bg-sand p-0 aria-pressed:border-ink">
        <img src={photo.src} alt={`${name}: ${photo.kind} thumbnail`} width={80} height={100} loading="lazy" decoding="async" className="h-full w-full object-cover"/>
      </button>)}
    </div>
  </div>;
}
