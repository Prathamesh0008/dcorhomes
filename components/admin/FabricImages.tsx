"use client";

import { useRef, useState, type ChangeEvent, type DragEvent, type ReactNode } from 'react';
import { Download, ImagePlus, UploadCloud } from 'lucide-react';
import { draftImageName } from '@/lib/fabric-images';
import { fabricPreviewImage } from '@/lib/fabric-import';
import { selectFabricImage, type SelectedFabricImage } from '@/lib/fabric-image-upload';

export type { SelectedFabricImage } from '@/lib/fabric-image-upload';
export type ShadeUse = { value: string; label: string; path: unknown };
const accept = '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp';
const button = 'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-[#DFE4DA] bg-white px-3 text-xs font-medium hover:bg-[#F5F6F2] disabled:opacity-50';


export default function FabricImages({ paths, selected, shades, disabled, onSelect, onRemove, onCover, onShade, onBrowse, library, cover, children, subject = 'Fabric' }: {
  paths: string[];
  selected: Record<string, SelectedFabricImage>;
  shades: ShadeUse[];
  disabled: boolean;
  onSelect: (files: SelectedFabricImage[], replaceIndex?: number) => void;
  onRemove: (index: number) => void;
  onCover: (index: number) => void;
  onShade?: (value: string, path: string) => void;
  onBrowse?: (index?: number) => void;
  library?: ReactNode;
  cover?: string;
  children?: ReactNode;
  subject?: 'Fabric' | 'Curtain';
}) {
  const picker = useRef<HTMLInputElement>(null), replacement = useRef<HTMLInputElement>(null);
  const replaceIndex = useRef<number>(undefined);
  const [dragging, setDragging] = useState(false), [error, setError] = useState('');

  function select(files: File[], index?: number) {
    if (disabled) return;
    const accepted: SelectedFabricImage[] = [], errors: string[] = [];
    for (const file of files) {
      try { accepted.push(selectFabricImage(file)); }
      catch (error) { errors.push(error instanceof Error ? error.message : 'Unable to read the image.'); }
    }
    setError(errors.join(' '));
    if (accepted.length) onSelect(accepted, index);
  }

  function change(event: ChangeEvent<HTMLInputElement>, index?: number) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = '';
    if (files.length) select(files, index);
  }

  function drop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    select(Array.from(event.dataTransfer.files));
  }

  return (
    <section aria-label={subject + ' Images'} className="rounded-xl border border-[#DFE4DA] bg-white p-5">
      <h3 className="mb-3 text-sm font-medium">{subject} Images</h3>
      <input ref={picker} type="file" hidden accept={accept} multiple disabled={disabled} aria-label={'Select ' + subject.toLowerCase() + ' images'} onChange={change} />
      <input ref={replacement} type="file" hidden accept={accept} disabled={disabled} aria-label={'Replace ' + subject.toLowerCase() + ' image'} onChange={event => change(event, replaceIndex.current)} />
      <div
        onDragOver={event => { event.preventDefault(); if (!disabled) setDragging(true); }}
        onDragLeave={event => { if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false); }}
        onDrop={drop}
        className={`flex min-w-0 flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-6 text-center ${dragging ? 'border-[#20372E] bg-[#E8F0E3]' : 'border-[#CBD6C9] bg-[#F5F6F2]'}`}
      >
        <UploadCloud size={26} aria-hidden="true" />
        <p className="m-0 text-sm font-medium">Drag and drop {subject.toLowerCase()} images</p>
        <p className="m-0 text-xs text-[#52665A]">JPG, PNG or WEBP. Up to 5 MB per image.</p>
        <button type="button" disabled={disabled} onClick={() => picker.current?.click()} className="mt-1 inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#20372E] px-4 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"><ImagePlus size={16} aria-hidden="true" />Select images</button>
      </div>
      {onBrowse && <button type="button" disabled={disabled} className={button + ' mt-3'} onClick={() => onBrowse()}>Choose from gallery</button>}
      {library}
      {error && <p role="alert" className="mt-3 break-words text-sm text-[#99463b]">{error}</p>}
      {paths.length > 0 && (
        <ul className="mt-4 grid list-none gap-3 p-0 sm:grid-cols-2 2xl:grid-cols-3">
          {paths.map((path, index) => {
            const upload = selected[path], stored = draftImageName(path);
            const src = upload?.preview ?? fabricPreviewImage(path);
            const name = upload?.file.name ?? (stored ? `Uploaded image ${index + 1}` : path.split('/').pop() || `Image ${index + 1}`);
            const uses = shades.filter(shade => shade.path === path).map(shade => shade.label);
            const primary = onBrowse ? path === cover : index === 0;
            return (
              <li key={`${path}:${index}`} className="min-w-0 overflow-hidden rounded-lg border border-[#DFE4DA]">
                <div className="relative aspect-[4/3] bg-[#F5F6F2]">
                  {src && <img src={src} alt="" className="h-full w-full object-cover" />}
                  {primary && <span className="absolute left-2 top-2 rounded-md bg-[#20372E] px-2 py-1 text-xs font-medium text-white">Cover</span>}
                </div>
                <div className="space-y-2 p-3">
                  <p className="m-0 break-words text-xs font-medium">{name}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {!primary && <button type="button" disabled={disabled} className={button} onClick={() => onCover(index)}>Set as cover</button>}
                    <button type="button" disabled={disabled} className={button} onClick={() => { replaceIndex.current = index; replacement.current?.click(); }}>Replace</button>
                    {onBrowse && <button type="button" disabled={disabled} className={button} onClick={() => onBrowse(index)}>Replace from gallery</button>}
                    <button type="button" disabled={disabled} className={button} onClick={() => onRemove(index)}>Remove</button>
                    {stored && !upload && <a className={button} href={src + '?download=1'} download={stored}><Download size={14} aria-hidden="true" />Download</a>}
                  </div>
                  {shades.length > 0 && onShade && <label className="block text-xs">Use for a shade<select value="" disabled={disabled} onChange={event => onShade(event.target.value, path)} className="mt-1 min-h-11 w-full rounded-lg border border-[#DFE4DA] bg-white px-2 text-xs">
                    <option value="">Choose swatch or texture</option>
                    {shades.map(shade => <option key={shade.value} value={shade.value}>{shade.label}</option>)}
                  </select></label>}
                  {uses.length > 0 && <p className="m-0 break-words text-xs text-[#52665A]">{uses.join(', ')}</p>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {children && <details className="mt-4 text-xs">
        <summary className="cursor-pointer font-medium">Catalogue image paths</summary>
        <div className="mt-3">{children}</div>
      </details>}
    </section>
  );
}
