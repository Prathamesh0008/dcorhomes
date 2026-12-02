"use client";

import { useState } from 'react';

export default function SavedImageGallery({ images, name }: { images: string[]; name: string }) {
  const [active, setActive] = useState(0);
  const selected = images[active] ?? images[0];
  if (!selected) return null;
  return <div aria-label="Saved images" className="space-y-2">
    <div className="grid max-h-72 place-items-center overflow-hidden rounded-lg bg-[#F5F6F2]">
      <img src={selected} alt={name} className="max-h-72 w-full object-contain"/>
    </div>
    {images.length > 1 && <div className="flex gap-2 overflow-x-auto pb-1">
      {images.map((src, index) => <button key={src} type="button" onClick={() => setActive(index)}
        aria-label={index === 0 ? 'Show primary image' : `Show image ${index + 1}`} aria-pressed={selected === src}
        className="size-14 shrink-0 overflow-hidden rounded-md border border-[#DFE4DA] aria-pressed:border-[#20372E]">
        <img src={src} alt="" loading="lazy" className="h-full w-full object-cover"/>
      </button>)}
    </div>}
  </div>;
}
