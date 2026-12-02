"use client";

import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import Container from '@/components/ui/Container';
import {
  catalogueChanged, catalogueImage, catalogueMutation, CatalogueRequestError, curtainCatalogueChanged,
  type CatalogueDesign, type CurtainCatalogueDesign,
} from '@/lib/design-catalogue';
import { CurtainDisplayId, DesignImage, dialogClass, primary, secondary, useCatalogueDialog } from './controls';
import DesignSaveConfirmation, { type SavedDesignPreview } from './DesignSaveConfirmation';
import SavedImageGallery from './SavedImageGallery';

function designDetails(item: CurtainCatalogueDesign) {
  return [
    ...item.fabrics.map(fabric => ({
      label: fabric.label,
      value: [fabric.fabric, fabric.shade || fabric.colour, fabric.pattern].filter(Boolean).join(' · '),
    })),
    ...item.details,
  ];
}

function DesignDetails({ item, compact = false }: { item: CurtainCatalogueDesign; compact?: boolean }) {
  const details = designDetails(item);
  return <dl className="space-y-2 text-sm">
    {(compact ? details.slice(0, 4) : details).map(({ label, value }) => <div key={label}>
      <dt className="text-xs font-medium text-[#516458]">{label}</dt>
      <dd className={'m-0 break-words' + (compact ? ' line-clamp-1' : '')}>{value}</dd>
    </div>)}
  </dl>;
}

function CurtainPreview({ item, close }: { item: CurtainCatalogueDesign; close: () => void }) {
  const ref = useCatalogueDialog();
  const title = useId();
  return <dialog ref={ref} className={dialogClass} aria-labelledby={title}
    onCancel={event => { event.preventDefault(); close(); }}>
    <div className="space-y-4 p-5">
      <div>
        <h3 id={title} className="m-0 break-words text-lg font-medium">{item.name}</h3>
        <CurtainDisplayId value={item.displayId}/>
        <p className="mb-0 mt-2 text-sm text-[#516458]">{item.category} · {item.room}</p>
      </div>
      <SavedImageGallery images={item.images || (item.image ? [item.image] : [])} name={item.name}/>
      <DesignDetails item={item}/>
      <button type="button" autoFocus className={secondary} onClick={close}>Close</button>
    </div>
  </dialog>;
}

export default function CurtainDesignShowcase({ admin = false }: { admin?: boolean }) {
  const title = useId();
  const saving = useRef(false);
  const [items, setItems] = useState<CurtainCatalogueDesign[]>([]);
  const [loadError, setLoadError] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<{ id: string; message: string } | null>(null);
  const [preview, setPreview] = useState<CurtainCatalogueDesign | null>(null);
  const [saved, setSaved] = useState<SavedDesignPreview | null>(null);

  useEffect(() => {
    let request: AbortController | undefined;
    async function load() {
      request?.abort();
      const current = new AbortController();
      request = current;
      try {
        const url = admin ? '/api/admin/drafts?kind=design&showcase=1' : '/api/design-catalogue/published';
        const response = await fetch(url, { cache: 'no-store', signal: current.signal });
        if (!response.ok) throw Error('Curtain designs are temporarily unavailable.');
        const items = await response.json();
        if (!current.signal.aborted) { setItems(items); setLoadError(''); }
      } catch {
        if (!current.signal.aborted) setLoadError('Curtain designs are temporarily unavailable.');
      }
    }
    const storage = (event: StorageEvent) => { if (event.key === curtainCatalogueChanged) void load(); };
    void load();
    window.addEventListener(curtainCatalogueChanged, load);
    window.addEventListener('focus', load);
    window.addEventListener('storage', storage);
    return () => {
      request?.abort();
      window.removeEventListener(curtainCatalogueChanged, load);
      window.removeEventListener('focus', load);
      window.removeEventListener('storage', storage);
    };
  }, [admin]);

  async function save(item: CurtainCatalogueDesign) {
    if (saving.current) return;
    saving.current = true;
    setSaveError(null);
    setSavingId(item.displayId);
    try {
      const result = await catalogueMutation<{ item: CatalogueDesign }>('POST', { publishedId: item.displayId });
      window.dispatchEvent(new CustomEvent(catalogueChanged, { detail: result.item }));
      setSaved({ ...result.item, image: catalogueImage(result.item.id, true) });
    } catch (error) {
      const signedOut = error instanceof CatalogueRequestError && error.status === 401;
      setSaveError({ id: item.displayId, message: signedOut
        ? 'Open this design in Studio to save it on this device. Signed-in accounts can save to their catalogue.'
        : error instanceof Error ? error.message : 'Unable to save your curtain design. Please try again.' });
    } finally {
      saving.current = false;
      setSavingId(null);
    }
  }

  if (!admin && !items.length && !loadError) return null;
  const section = <section id={admin ? 'curtain-designs' : undefined} aria-labelledby={title} className="min-w-0 space-y-4">
    <h2 id={title} className="text-2xl font-medium text-ink">Curtain Designs</h2>
    {loadError && <p role="status" className="text-sm text-muted">{loadError}</p>}
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {items.map(item => <article key={item.displayId} className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-[#DFE4DA] bg-white text-[#20372E]">
        <div className="aspect-[16/10] bg-[#F5F6F2]">
          {item.image && <DesignImage key={item.image} src={item.image} alt={item.name} className="h-full w-full object-cover"/>}
        </div>
        <div className="flex flex-1 flex-col gap-3 p-4">
          <div>
            <h3 className="m-0 line-clamp-2 break-words text-base font-medium">{item.name}</h3>
            <CurtainDisplayId value={item.displayId}/>
            <p className="mb-0 mt-2 text-xs text-[#516458]">{item.category}{admin && (item.published ? ' · Published' : item.personal ? ' · Saved' : ' · Draft')}</p>
          </div>
          <DesignDetails item={item} compact/>
          {saveError?.id === item.displayId && <p role="alert" className="text-sm text-red-800">{saveError.message}</p>}
          <div className="mt-auto flex flex-wrap gap-2">
            <button type="button" className={secondary} onClick={() => setPreview(item)}>Preview</button>
            {!admin && <>
              <Link href={'/studio?curtain=' + item.displayId} prefetch={false} className={secondary}>Select Design</Link>
              <button type="button" className={primary} disabled={savingId !== null} onClick={() => void save(item)}>
                {savingId === item.displayId ? 'Saving…' : 'Save Design'}
              </button>
            </>}
          </div>
        </div>
      </article>)}
    </div>
    {preview && <CurtainPreview item={preview} close={() => setPreview(null)}/>}
    {saved && <DesignSaveConfirmation item={saved} close={() => setSaved(null)}/>}
  </section>;
  return admin ? section : <Container className="mt-8">{section}</Container>;
}
