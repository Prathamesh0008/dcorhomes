// components\admin\FabricImageLibrary.tsx
'use client';

import { useEffect, useRef, useState } from 'react';
import { useAdminData } from './AdminData';

type Image = { path: string; name: string; original: string };
type Library = Record<'Curtains' | 'Sheer', Image[]>;
const categories = ['Curtains', 'Sheer'] as const;
const button = 'inline-flex min-h-11 items-center rounded-lg border border-[#DFE4DA] bg-white px-3 text-xs font-medium disabled:opacity-50';

export default function FabricImageLibrary({ assigned, replacing, onChoose, onClose }: {
  assigned: string[];
  replacing?: string;
  onChoose: (path: string) => void;
  onClose: () => void;
}) {
  const data = useAdminData();
  const heading = useRef<HTMLHeadingElement>(null);
  const [library, setLibrary] = useState<Library>();
  const [category, setCategory] = useState<keyof Library>('Curtains');
  const [preview, setPreview] = useState<Image>();
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    heading.current?.focus();
    void data.read<Library>('/api/admin/fabric-library', 60000)
      .then(result => { if (mounted) setLibrary(result); })
      .catch(error => { if (mounted) setError(error.message); });
    return () => { mounted = false; };
  }, [data]);

  const isAssigned = (image: Image) => assigned.includes(image.path) ||
    image.original !== replacing && assigned.includes(image.original);
  const alreadyAssigned = !!preview && isAssigned(preview);
  return <section aria-label="Fabric image library" className="mt-4 space-y-3 rounded-lg border border-[#DFE4DA] p-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h4 ref={heading} tabIndex={-1} className="m-0 text-sm font-medium">{replacing ? 'Replace image from gallery' : 'Select from image gallery'}</h4>
      <button type="button" className={button} onClick={onClose}>Close gallery</button>
    </div>
    <div className="flex gap-2" aria-label="Image category">
      {categories.map(value => <button type="button" key={value} aria-pressed={category === value}
        className={button + ' aria-pressed:bg-[#E8F0E3]'} onClick={() => { setCategory(value); setPreview(undefined); }}>{value}</button>)}
    </div>
    {error ? <p role="alert" className="text-sm text-[#99463b]">{error}</p> : !library ? <p role="status" className="text-sm">Loading images…</p>
      : library[category].length === 0 ? <p className="text-sm">No images available in this category.</p>
        : <ul className="grid max-h-80 list-none grid-cols-2 gap-2 overflow-y-auto p-0 sm:grid-cols-3">
          {library[category].map(image => <li key={image.path} className="min-w-0">
            <button type="button" aria-pressed={preview?.path === image.path} onClick={() => setPreview(image)}
              className="w-full overflow-hidden rounded-lg border border-[#DFE4DA] text-left aria-pressed:border-[#20372E]">
              <img src={image.path} alt="" loading="lazy" className="aspect-square w-full object-cover"/>
              <span className="block break-words p-2 text-xs">{image.name}{isAssigned(image) && ' · Assigned'}</span>
            </button>
          </li>)}
        </ul>}
    {preview && <div className="space-y-2">
      <img src={preview.path} alt={preview.name} className="mx-auto max-h-64 w-full object-contain"/>
      <button type="button" className={button} disabled={alreadyAssigned} onClick={() => onChoose(preview.path)}>
        {alreadyAssigned ? 'Already assigned' : replacing ? 'Replace with this image' : 'Add this image'}
      </button>
    </div>}
  </section>;
}
