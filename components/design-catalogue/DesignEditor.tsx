"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Plus, X } from 'lucide-react';
import {
  catalogueChanged, catalogueDescriptionLimit, catalogueMutation, catalogueNameLimit,
  CatalogueRequestError, studioConfigurationKey, type CatalogueDesign,
} from '@/lib/design-catalogue';
import type { FabricRecord } from '@/lib/curtains/catalogue';
import { localDesigns, type LocalDesign } from '@/lib/local-designs';
import { scenes } from '@/lib/manual-visualizer/manifest';
import { validateDesign, type VisualizerDesign } from '@/lib/manual-visualizer/model';
import { renderCapability } from '@/lib/manual-visualizer/types';
import { control, dialogClass, primary, secondary, useCatalogueDialog } from './controls';

export type DraftSource = {
  list: () => Promise<{ id: string; name: string }[]>;
  read: (id: string) => Promise<unknown>;
};
export type DesignEditorOptions = {
  current?: VisualizerDesign;
  item?: CatalogueDesign;
  action?: 'edit' | 'duplicate';
};
type Source =
  | { key: string; name: string; design: unknown; kind: 'current' }
  | { key: string; name: string; local: LocalDesign; kind: 'device' }
  | { key: string; name: string; id: string; kind: 'draft' };

function roomName(design: unknown) {
  return scenes.find(scene => scene.id === (design as VisualizerDesign | null)?.sceneId)?.name || 'Curtain design';
}

async function previewData(design: VisualizerDesign | undefined, records: FabricRecord[], original?: Blob) {
  const scene = scenes.find(item => item.id === design?.sceneId);
  const capability = renderCapability(scene);
  let canvas: HTMLCanvasElement;
  if (design && capability.download) {
    const { composeDesign } = await import('@/lib/manual-visualizer/renderer');
    canvas = await composeDesign(design, records, 1800);
  } else {
    const src = original ? URL.createObjectURL(original) : scene?.base;
    if (!src) throw Error('This saved design has no room preview.');
    try {
      const image = new Image();
      image.src = src;
      await image.decode();
      const scale = Math.min(1, 1800 / Math.max(image.naturalWidth, image.naturalHeight));
      canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    } finally {
      if (original) URL.revokeObjectURL(src);
    }
  }
  try { return canvas.toDataURL('image/jpeg', 0.92).split(',')[1]; }
  finally { canvas.width = 0; }
}

export default function DesignEditor({ options, records, drafts, close, onSaved, returnTo = 'designs' }: {
  options: DesignEditorOptions;
  records: FabricRecord[];
  drafts?: DraftSource;
  close: () => void;
  onSaved: (item: CatalogueDesign, message: string) => void;
  returnTo?: 'studio' | 'designs';
}) {
  const { current, item, action } = options;
  const ref = useCatalogueDialog();
  const title = useId();
  const operation = useRef<string | null>(null);
  const inFlight = useRef(false);
  const [sources, setSources] = useState<Source[]>(() => current ? [{ key: 'current', name: roomName(current), design: current, kind: 'current' }] : []);
  const [sourceKey, setSourceKey] = useState(current ? 'current' : '');
  const [name, setName] = useState(action === 'duplicate' ? item!.name.slice(0, 93) + ' (copy)' : item?.name || (current ? roomName(current) : ''));
  const [description, setDescription] = useState(item?.description || '');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(!action && !current);
  const [error, setError] = useState('');
  const [sourceError, setSourceError] = useState('');
  const [signedOut, setSignedOut] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (action || current) return;
    let active = true;
    const available: Source[] = [];
    try {
      const raw = localStorage.getItem(studioConfigurationKey);
      if (raw) {
        const design: unknown = JSON.parse(raw);
        available.push({ key: 'current', name: roomName(design), design, kind: 'current' });
      }
    } catch { /* Device storage can be disabled. */ }
    setLoading(true);
    setSourceError('');
    void Promise.allSettled([localDesigns(), drafts?.list() ?? Promise.resolve([])]).then(([device, admin]) => {
      if (!active) return;
      if (device.status === 'fulfilled') {
        for (const local of device.value) {
          if (!local.visualizer && !local.result && !local.original) continue;
          available.push({ key: 'local:' + local.id, name: local.visualizer ? roomName(local.visualizer) : local.selection.roomType || 'Saved design', local, kind: 'device' });
        }
      }
      if (admin.status === 'fulfilled') {
        for (const draft of admin.value) available.push({ key: 'draft:' + draft.id, name: draft.name, id: draft.id, kind: 'draft' });
      }
      if (device.status === 'rejected' || admin.status === 'rejected') setSourceError('Some saved designs could not be loaded.');
      setSources(available);
      setLoading(false);
    });
    return () => { active = false; };
  }, [action, current, drafts, retry]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    const text = { name, description };
    try {
      let result: { item: CatalogueDesign; existing?: boolean };
      if (action === 'edit' && item) {
        result = await catalogueMutation('PATCH', { ...text, revision: item.revision }, '/' + item.id);
      } else if (action === 'duplicate' && item) {
        operation.current ??= crypto.randomUUID();
        result = await catalogueMutation('POST', { ...text, copyId: item.id, operation: operation.current });
      } else {
        const source = sources.find(choice => choice.key === sourceKey);
        if (!source) throw Error('Choose a design to add.');
        const raw = source.kind === 'current' ? source.design : source.kind === 'draft' ? await drafts!.read(source.id) : source.local.visualizer;
        const design = raw ? validateDesign(raw, records) : undefined;
        const local = source.kind === 'device' ? source.local : undefined;
        const image = await previewData(design, records, local?.result || local?.original);
        result = await catalogueMutation('POST', { ...text, image, sourceCreated: local?.created, ...(design ? { design } : { selection: local?.selection }) });
      }
      const message = action === 'edit' ? 'Design updated.' : action === 'duplicate' ? 'Design duplicated.' :
        result.existing ? 'This design is already in your catalogue.' : 'Design saved to your catalogue.';
      window.dispatchEvent(new CustomEvent(catalogueChanged, { detail: result.item }));
      onSaved(result.item, message);
    } catch (error) {
      setSignedOut(error instanceof CatalogueRequestError && error.status === 401);
      setError(error instanceof Error ? error.message : 'Unable to save your design. Try again.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return <dialog ref={ref} aria-labelledby={title} className={dialogClass} onCancel={event => { event.preventDefault(); if (!inFlight.current) close(); }}>
    <form onSubmit={save}>
      <header className="flex items-center justify-between border-b border-[#DFE4DA] p-5">
        <h2 id={title} className="text-lg font-medium">{action === 'edit' ? 'Edit Design' : action === 'duplicate' ? 'Duplicate Design' : 'Add Design'}</h2>
        <button type="button" className="grid size-11 place-items-center rounded-lg hover:bg-[#F5F6F2]" disabled={busy} aria-label="Close" onClick={close}><X size={18}/></button>
      </header>
      <div className="space-y-4 p-5">
        {!action && !current && <>
          {loading ? <p role="status">Loading saved designs…</p> : sources.length ? <label className="block text-sm">Choose a design
            <select className={control} required value={sourceKey} onChange={event => {
              const next = sources.find(choice => choice.key === event.target.value);
              setSourceKey(event.target.value);
              setName(next?.name.slice(0, catalogueNameLimit) || '');
            }}>
              <option value="">Choose a design</option>
              {sources.map(source => <option key={source.key} value={source.key}>
                {source.name} · {source.kind === 'current' ? 'Current Studio design' : source.kind === 'draft' ? 'Administration draft' : new Date(source.local.created).toLocaleString('en-IN')}
              </option>)}
            </select>
          </label> : <p className="text-sm">Create a design in <Link className="underline" href="/studio">Studio</Link>, then add it to your catalogue.</p>}
          {sourceError && <p role="alert" className="text-sm">{sourceError} <button type="button" className="underline" onClick={() => setRetry(value => value + 1)}>Retry</button></p>}
          {sources.length > 0 && <Link href="/studio" className="text-sm underline">Customize a design in Studio</Link>}
        </>}
        {(action || sourceKey) && <>
          <label className="block text-sm">Design name<input className={control} required minLength={2} maxLength={catalogueNameLimit} value={name} onChange={event => setName(event.target.value)}/></label>
          <label className="block text-sm">Description <span className="text-[#738377]">(optional)</span><textarea rows={4} className={control} maxLength={catalogueDescriptionLimit} value={description} onChange={event => setDescription(event.target.value)}/></label>
        </>}
        {error && <p role="alert" className="text-sm text-red-800">{error} {signedOut && <Link href={'/admin/login?returnTo=' + returnTo} className="underline">Sign in</Link>}</p>}
        {busy && <p role="status" className="text-sm">{action ? 'Saving design…' : 'Rendering and saving your room preview…'}</p>}
      </div>
      <footer className="flex flex-wrap justify-end gap-2 border-t border-[#DFE4DA] p-4">
        <button type="button" className={secondary} disabled={busy} onClick={close}>Cancel</button>
        <button className={primary} disabled={busy || loading || (!action && !sourceKey)}>{!action && <Plus size={16}/>} {action === 'duplicate' ? 'Save Copy' : 'Save Design'}</button>
      </footer>
    </form>
  </dialog>;
}
