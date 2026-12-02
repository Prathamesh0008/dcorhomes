"use client";

import { useEffect, useId, useRef, useState } from 'react';
import { Download, Plus, Search, X } from 'lucide-react';
import { catalogueImage, catalogueNameLimit, catalogueRequest, matchesDesign, type CatalogueDesign } from '@/lib/design-catalogue';
import type { FabricRecord } from '@/lib/curtains/catalogue';
import DesignEditor, { type DraftSource } from './DesignEditor';
import { control, DesignImage, dialogClass, primary, secondary, useCatalogueDialog } from './controls';
import DesignSaveConfirmation from './DesignSaveConfirmation';

type PdfResult = Awaited<ReturnType<typeof import('@/lib/catalogue-pdf').createCataloguePdf>>;

function PdfPreview({ result, title }: { result: PdfResult; title: string }) {
  const [page, setPage] = useState(0);
  const [pdf, setPdf] = useState('');
  const [image, setImage] = useState('');
  const [shareError, setShareError] = useState('');
  const canShare = typeof navigator !== 'undefined' && navigator.canShare?.({ files: [result.file] });

  useEffect(() => {
    const url = URL.createObjectURL(result.file);
    setPdf(url);
    return () => URL.revokeObjectURL(url);
  }, [result.file]);
  useEffect(() => {
    const url = URL.createObjectURL(result.pages[page]);
    setImage(url);
    return () => URL.revokeObjectURL(url);
  }, [result.pages, page]);

  return <div className="space-y-3">
    <h3 className="break-words font-medium">Preview Catalogue · {title}</h3>
    {result.missingImages > 0 && <p role="status" className="text-sm text-[#516458]">Some images were unavailable. You can go back and retry the preview.</p>}
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <button type="button" className={secondary} onClick={() => setPage(page - 1)} disabled={page === 0}>Previous</button>
      <span aria-live="polite">Page {page + 1} of {result.pages.length}</span>
      <button type="button" className={secondary} onClick={() => setPage(page + 1)} disabled={page + 1 === result.pages.length}>Next</button>
    </div>
    <div className="max-h-[52dvh] overflow-auto rounded-lg border border-[#DFE4DA] bg-[#F5F6F2] p-2">
      {image && <img src={image} alt={page === 0 ? 'Catalogue cover' : `Catalogue page ${page + 1}`} className="mx-auto w-full max-w-[30rem]"/>}
    </div>
    {pdf && <div className="flex flex-wrap gap-2">
      <a className={primary} href={pdf} download={result.file.name}><Download size={16}/>Download PDF</a>
      <a className={secondary} href={pdf} target="_blank" rel="noopener noreferrer">Open / Print PDF</a>
      {canShare && <button type="button" className={secondary} onClick={() => {
        setShareError('');
        void navigator.share({ title, files: [result.file] }).catch((error: unknown) => {
          if (!(error instanceof Error) || error.name !== 'AbortError') setShareError('Could not share the PDF. Download it and share the file.');
        });
      }}>Share PDF</button>}
    </div>}
    {shareError && <p role="alert" className="text-sm text-red-800">{shareError}</p>}
  </div>;
}

export default function DesignExportModal({ entries, initial, records, drafts, loading, loadError, reload, close }: {
  entries: CatalogueDesign[];
  initial: string[];
  records: FabricRecord[];
  drafts?: DraftSource;
  loading: boolean;
  loadError: string;
  reload: () => void;
  close: () => void;
}) {
  const dialog = useCatalogueDialog();
  const titleId = useId();
  const nameField = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  const [selected, setSelected] = useState(() => new Set(initial));
  const [query, setQuery] = useState('');
  const [title, setTitle] = useState('Dcorhome Curtain Catalogue');
  const [adding, setAdding] = useState(false);
  const [saved, setSaved] = useState<CatalogueDesign | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<PdfResult | null>(null);
  const visible = entries.filter(item => matchesDesign(item, query));
  const selection = entries.filter(item => selected.has(item.id));

  useEffect(() => () => { abort.current?.abort(); }, []);

  async function generate(items: CatalogueDesign[], all = false) {
    if (abort.current || !items.length || !nameField.current?.reportValidity()) return;
    if (!title.trim()) {
      setError('Enter a catalogue name.');
      nameField.current.focus();
      return;
    }
    const controller = new AbortController();
    abort.current = controller;
    setError('');
    setProgress({ done: 0, total: items.length + 1 });
    try {
      const [{ createCataloguePdf }, latest] = await Promise.all([
        import('@/lib/catalogue-pdf'),
        catalogueRequest<CatalogueDesign[]>('', { signal: controller.signal }),
      ]);
      const ids = new Set(items.map(item => item.id));
      const approved = all ? latest : latest.filter(item => ids.has(item.id));
      if (!approved.length || (!all && approved.length !== ids.size)) {
        reload();
        throw Error('The catalogue changed. Review the available designs and try again.');
      }
      setProgress({ done: 0, total: approved.length + 1 });
      const next = await createCataloguePdf(approved, title.trim(), controller.signal, (done, total) => setProgress({ done, total }));
      if (!controller.signal.aborted) {
        setResult(next);
        if (dialog.current) dialog.current.scrollTop = 0;
      }
    } catch (error) {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Could not generate the PDF. Please try again.');
    } finally {
      if (!controller.signal.aborted) setProgress(null);
      abort.current = null;
    }
  }

  const addButton = <button type="button" className={secondary} onClick={() => setAdding(true)} disabled={Boolean(progress)}><Plus size={16}/>Add Design</button>;

  return <>
    <dialog ref={dialog} className={dialogClass} aria-labelledby={titleId} onCancel={event => { event.preventDefault(); close(); }}>
      <header className="flex items-center justify-between border-b border-[#DFE4DA] p-5">
        <h2 id={titleId} className="text-lg font-medium">Export Designs</h2>
        <button type="button" onClick={close} aria-label="Close" className="grid size-11 place-items-center rounded-lg hover:bg-[#F5F6F2]"><X size={18}/></button>
      </header>
      <div className="p-5">
        {result ? <PdfPreview result={result} title={title.trim()}/> : <>
          <div className="flex flex-wrap items-end gap-2">
            <label className="relative block min-w-0 flex-1 basis-44"><span className="sr-only">Search designs</span><Search size={16} className="absolute left-3 top-3.5 text-[#738377]"/>
              <input className={control + ' !mt-0 pl-10'} placeholder="Search designs" value={query} onChange={event => setQuery(event.target.value)}/>
            </label>
            {(entries.length > 0 || loading || loadError) && addButton}
          </div>
          <div className="my-3 flex flex-wrap items-center justify-between gap-2 text-sm">
            <span aria-live="polite">{selection.length} selected</span>
            <div className="flex gap-4">
              <button type="button" className="min-h-11 underline disabled:opacity-50" disabled={!entries.length || Boolean(progress)} onClick={() => setSelected(new Set(entries.map(item => item.id)))}>Select All</button>
              <button type="button" className="min-h-11 underline disabled:opacity-50" disabled={!selection.length || Boolean(progress)} onClick={() => setSelected(new Set())}>Deselect All</button>
            </div>
          </div>
          {loadError && <p role="alert" className="mb-3 text-sm text-red-800">{loadError} <button type="button" onClick={reload} className="underline">Retry</button></p>}
          <div className="max-h-[33dvh] overflow-y-auto rounded-lg border border-[#DFE4DA]">
            {visible.map(item => <label key={item.id} className="flex cursor-pointer items-center gap-3 border-b border-[#DFE4DA] p-3 last:border-0">
              <input type="checkbox" checked={selected.has(item.id)} disabled={Boolean(progress)} className="size-4 shrink-0 accent-[#20372E]" onChange={event => {
                const checked = event.target.checked;
                setSelected(previous => {
                  const next = new Set(previous);
                  if (checked) next.add(item.id);
                  else next.delete(item.id);
                  return next;
                });
              }}/>
              <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-lg bg-[#F5F6F2]"><DesignImage src={catalogueImage(item.id, true)} alt="" className="h-full w-full object-cover"/></span>
              <span className="min-w-0 break-words text-sm">{item.name}</span>
            </label>)}
            {loading ? <p role="status" className="p-5 text-center text-sm">Loading designs…</p> :
              !entries.length && !loadError ? <div className="space-y-3 p-5 text-center text-sm"><p>No designs added to your catalogue yet.</p>{addButton}</div> :
              !visible.length && query ? <p className="p-5 text-center text-sm">No designs match your search.</p> : null}
          </div>
          <label className="mt-4 block text-sm">Catalogue name
            <input ref={nameField} className={control} value={title} onChange={event => setTitle(event.target.value)} maxLength={catalogueNameLimit} required disabled={Boolean(progress)}/>
          </label>
          {entries.length > 0 && <p className="mt-2 text-xs text-[#516458]">Review your PDF before downloading it.</p>}
          {status && <p role="status" className="mt-3 text-sm">{status}</p>}
          {progress && <div className="mt-4 text-sm" role="status">
            <p>Generating PDF… {progress.done} of {progress.total} pages</p>
            <progress className="mt-2 w-full accent-[#20372E]" value={progress.done} max={progress.total} aria-label="PDF generation progress"/>
          </div>}
          {error && <p role="alert" className="mt-3 text-sm text-red-800">{error}</p>}
        </>}
      </div>
      <footer className="flex flex-wrap justify-end gap-2 border-t border-[#DFE4DA] p-4">
        {result ? <>
          <button type="button" className={secondary} onClick={() => setResult(null)}>Back to Export</button>
          <button type="button" className={secondary} onClick={close}>Close</button>
        </> : <>
          <button type="button" className={secondary} onClick={close}>Cancel</button>
          <button type="button" className={secondary} disabled={!entries.length || loading || Boolean(progress)} onClick={() => void generate(entries, true)}>Export All</button>
          <button type="button" className={primary} disabled={!selection.length || loading || Boolean(progress)} onClick={() => void generate(selection)}><Download size={16}/>Export Selected</button>
        </>}
      </footer>
    </dialog>
    {adding && <DesignEditor options={{}} records={records} drafts={drafts} close={() => setAdding(false)} onSaved={(item, message) => {
      setSelected(previous => new Set(previous).add(item.id));
      setQuery('');
      setStatus(message);
      setAdding(false);
      setSaved(item);
    }}/>}
    {saved && <DesignSaveConfirmation item={{ ...saved, image: catalogueImage(saved.id, true) }} close={() => setSaved(null)}/>}
  </>;
}
