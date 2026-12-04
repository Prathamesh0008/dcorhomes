"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Download, FileSpreadsheet, ImageIcon, UploadCloud, X } from 'lucide-react';
import {
  assignFabricCategory, cleanCategoryText, detectFabricColumns, fabricBatchSize, fabricColumns, fabricIdPattern, fabricImportDefaults, fabricPreviewImage, fabricRecordBytes,
  mapFabricRows, type FabricData, type FabricSheet, type ImportCheck, type ImportEntry, type ImportResult,
} from '@/lib/fabric-import';
import type { FabricCategory } from '@/lib/curtains/categories';
import { fabricImagePaths, imagePaths, mapFabricImagePaths } from '@/lib/fabric-images';
import { selectFabricImage, uploadFabricImage, type SelectedFabricImage } from '@/lib/fabric-image-upload';
import { dialogClass, useCatalogueDialog } from '@/components/design-catalogue/controls';
import { clearableFabricFields } from '@/lib/fabric-import';

export type FabricImportImages = Record<string, SelectedFabricImage>;
export type FabricImportEditor = {
  entry: ImportEntry;
  images: FabricImportImages;
  single: boolean;
  duplicate?: ImportCheck['duplicate'];
  apply: (payload: FabricData, images: FabricImportImages) => void;
  saved: (result: ImportResult, payload: FabricData) => void;
};
type Row = ImportEntry & {
  errors: string[];
  images: FabricImportImages;
  selected: boolean;
  check?: ImportCheck;
  result?: ImportResult;
  excluded?: boolean;
};
type DuplicateMode = 'skip' | 'update' | 'new';
type Summary = { results: ImportResult[]; detected: number };

const endpoint = '/api/admin/fabric-import';
const secondary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[#DFE4DA] bg-white px-4 text-sm hover:bg-[#F5F6F2] disabled:opacity-50';
const primary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#20372E] px-4 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50';
const field = 'min-h-11 min-w-0 rounded-lg border border-[#DFE4DA] bg-white px-2 text-sm';
const text = (row: Row, key: string) => typeof row.payload[key] === 'string' ? String(row.payload[key]) : '';
const issues = (row: Row) => [...row.errors, ...row.check?.errors || []];
const completed = (row: Row) => row.result?.status === 'imported' || row.result?.status === 'updated';
const eligible = (row: Row) => !row.excluded && !completed(row) && row.result?.status !== 'skipped';
const message = (error: unknown) => error instanceof Error ? error.message : 'The import operation could not be completed.';
const entry = (row: Row): ImportEntry => ({ row: row.row, token: row.token, payload: row.payload, revision: row.check?.revision, changes: row.changes, clear: row.clear, primaryOnly: row.primaryOnly });
const size = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).byteLength;

async function request(action = '', body?: unknown, file?: File) {
  const params = new URLSearchParams(action ? { action } : {});
  if (file) params.set('extension', file.name.split('.').at(-1)!.toLowerCase());
  const response = await fetch(endpoint + '?' + params, {
    cache: 'no-store',
    ...(file ? { method: 'POST', body: file } : body ? { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } } : {}),
  });
  if (!response.ok) {
    const details = await response.json().catch(() => ({}));
    throw Error(details.error || 'The import operation could not be completed.');
  }
  return response;
}

function occurrences(rows: Row[]) {
  const counts = new Map<string, number>();
  rows.forEach(row => {
    const id = text(row, 'id');
    if (id) counts.set(id, (counts.get(id) || 0) + 1);
  });
  return counts;
}

function ImportConfirmation({ summary, done, catalogue, addAnother, addingDisabled }: { summary: Summary; done: () => void; catalogue: () => void; addAnother: () => void; addingDisabled: boolean }) {
  const dialog = useCatalogueDialog();
  const { results, detected } = summary;
  const added = results.filter(row => row.status === 'imported').length;
  const updated = results.filter(row => row.status === 'updated').length;
  const failed = results.filter(row => row.status === 'failed');
  const skipped = results.length - added - updated - failed.length;
  const created = added > 0 && !failed.length;
  const title = failed.length ? 'Fabric import completed with errors' : created ? 'Fabric Saved Successfully!' : updated ? 'Fabric import completed successfully!' : 'No new records imported';
  return <dialog ref={dialog} aria-labelledby="fabric-import-confirmation" className={dialogClass} onCancel={event => { event.preventDefault(); done(); }}>
    <div className="space-y-4 p-5 text-[#20372E]">
      <h2 id="fabric-import-confirmation" className="m-0 flex items-center gap-2 text-lg font-medium">{!failed.length && added + updated > 0 && <CheckCircle2 size={23} aria-hidden="true"/>}{title}</h2>
      {created && <p className="text-sm">{added === 1 ? 'Your fabric has been added to the catalogue successfully.' : 'Your fabrics have been added to the catalogue successfully.'} Imported fabrics are private until published.</p>}
      <dl className="m-0 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
        {[['Detected', detected], ['Total processed', results.length], ['New fabrics added', added], ['Existing fabrics updated', updated], ['Skipped', skipped], ['Failed', failed.length], ['Outside this run', detected - results.length]].map(([label, count]) => <div key={label} className="contents"><dt>{label}</dt><dd className="m-0 text-right font-medium">{count}</dd></div>)}
      </dl>
      {failed.length > 0 && <ul aria-label="Failed rows" className="max-h-40 overflow-auto rounded-lg bg-[#F5F6F2] p-4 text-sm">{failed.map(row => <li key={row.row}>Row {row.row}{row.id && ` (${row.id})`} — {row.message}</li>)}</ul>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" autoFocus={!created} className={secondary} onClick={done}>Done</button>
        {created && <button type="button" className={secondary} disabled={addingDisabled} onClick={addAnother}>Add Another Fabric</button>}
        <button type="button" autoFocus={created} className={primary} onClick={catalogue}>{created ? 'View Catalogue' : 'View Fabric Catalogue'}</button>
      </div>
    </div>
  </dialog>;
}

export default function FabricImport({ close, addAnother, addingDisabled, edit, refresh }: {
  close: () => void;
  addAnother: () => void;
  addingDisabled: boolean;
  edit: (options: FabricImportEditor) => void;
  refresh: () => Promise<void>;
}) {
  const [limits, setLimits] = useState(fabricImportDefaults);
  const [categories, setCategories] = useState<FabricCategory[]>([]);
  const [categoryName, setCategoryName] = useState('');
  const [sheet, setSheet] = useState<FabricSheet | null>(null);
  const [filename, setFilename] = useState('');
  const [mapping, setMapping] = useState<string[]>([]);
  const [mappingDirty, setMappingDirty] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [mode, setMode] = useState<DuplicateMode>('skip');
  const [summary, setSummary] = useState<Summary | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const inFlight = useRef(false);
  const picker = useRef<HTMLInputElement>(null);
  const uploads = useRef(new Set<string>());
  const edited = useRef(false);
  const activeRows = rows.filter(row => !row.excluded);
  const counts = occurrences(activeRows);
  const selected = rows.filter(row => row.selected && eligible(row));
  const valid = rows.filter(row => row.check && !issues(row).length).length;
  const duplicates = rows.filter(row => row.check?.duplicate || (counts.get(text(row, 'id')) || 0) > 1).length;
  const results = rows.flatMap(row => row.result ?? []);
  const failed = rows.filter(row => row.result?.status === 'failed');
  const priorSelectedIds = new Set<string>();
  const unknown = sheet?.headers.filter((_, index) => !mapping[index]).length || 0;

  useEffect(() => {
    let live = true;
    void request().then(response => response.json()).then(value => { if (live) setLimits(value); }).catch(() => {});
    void request('categories').then(response => response.json()).then((value: FabricCategory[]) => {
      if (live) setCategories(value.filter(category => category.active !== false));
    }).catch(error => { if (live) setError(message(error)); });
    return () => { live = false; };
  }, []);
  const release = useCallback(() => {
    uploads.current.forEach(url => URL.revokeObjectURL(url));
    uploads.current.clear();
  }, []);
  useEffect(() => release, [release]);

  async function perform(task: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    setStatus('');
    try { await task(); }
    catch (error) { setError(message(error)); }
    finally {
      inFlight.current = false;
      setBusy(false);
      setProgress(null);
    }
  }

  function reset() {
    release();
    setFilename('');
    setSheet(null);
    setRows([]);
    setMapping([]);
    setMappingDirty(false);
    setMode('skip');
    setSummary(null);
    edited.current = false;
    setError('');
    setStatus('');
  }

  async function validate(records: Row[]) {
    const review = records.filter(eligible);
    const checked = new Map<number, ImportCheck>();
    for (let offset = 0; offset < review.length; offset += fabricBatchSize) {
      const batch = review.slice(offset, offset + fabricBatchSize);
      const permitted = batch.filter(row => {
        if (size(row.payload) < fabricRecordBytes - 1024) return true;
        checked.set(row.row, { row: row.row, revision: 0, errors: ['This fabric exceeds the draft size limit.'] });
        return false;
      });
      if (!permitted.length) continue;
      const pending = [...new Set(permitted.flatMap(row => Object.keys(row.images)))];
      const response = await request('validate', { entries: permitted.map(entry), pending });
      const checks: ImportCheck[] = await response.json();
      checks.forEach(check => checked.set(check.row, check));
    }
    const reviewed = records.map(row => {
      if (!eligible(row)) return row;
      const check = checked.get(row.row);
      return { ...row, check, payload: check?.category ? assignFabricCategory(row.payload, check.category) : row.payload };
    });
    setRows(reviewed);
    return reviewed;
  }

  function editRow(row: Row, single: boolean, records = rows) {
    edit({
      entry: entry(row), images: row.images, single: single && row.errors.length === 0, duplicate: row.check?.duplicate,
      apply: (payload, images) => {
        edited.current = true;
        Object.values(images).forEach(image => uploads.current.add(image.preview));
        const next = records.map(other => {
          if (other.row !== row.row) return other;
          const changed = new Set([...Object.keys(other.payload), ...Object.keys(payload)]
            .filter(key => JSON.stringify(payload[key]) !== JSON.stringify(other.payload[key])));
          const cleared = clearableFabricFields.filter(key => changed.has(key) &&
            (!Object.hasOwn(payload, key) || payload[key] === '' || Array.isArray(payload[key]) && !payload[key].length));
          return { ...other, payload, images, errors: [], check: undefined, result: undefined,
            changes: [...new Set([...other.changes ?? [], ...changed])].filter(key => Object.hasOwn(payload, key)),
            clear: [...new Set([...(other.clear ?? []).filter(key => !changed.has(key)), ...cleared])],
            primaryOnly: other.primaryOnly && !changed.has('images'), };
        });
        setRows(next);
        void perform(async () => { await validate(next); });
      },
      saved: (result, payload) => {
        setRows(previous => {
          const base = previous.length ? previous : [row];
          return base.map(other => other.row === row.row ? { ...other, payload, result, images: {}, selected: false } : other);
        });
        setStatus(result.message);
        setSummary({ results: [result], detected: records.length });
      },
    });
  }

  async function mapped(source: FabricSheet, columns: string[], autoEdit: boolean) {
    const next: Row[] = mapFabricRows(source, columns, window.location.origin, categories).map(row => {
      const paths = new Set(fabricImagePaths(row.payload));
      const images: FabricImportImages = {};
      const replacements = new Map<string, string>();
      for (const embedded of source.images ?? []) {
        if (row.payload.id !== embedded.id || !paths.has(embedded.path)) continue;
        const bytes = Uint8Array.from(atob(embedded.data), character => character.charCodeAt(0));
        const image = selectFabricImage(new File([bytes], embedded.path.split('/').at(-1)!, { type: embedded.type }));
        images[image.path] = image;
        replacements.set(embedded.path, image.path);
        uploads.current.add(image.preview);
      }
      return { ...row, payload: mapFabricImagePaths(row.payload, path => replacements.get(path) ?? path), token: crypto.randomUUID(), selected: true, images };
    });
    setRows(next);
    const checked = await validate(next);
    setMappingDirty(false);
    if (autoEdit && checked.length === 1 && !checked[0].check?.categoryError && !columns.some(column => !column)) editRow(checked[0], true, checked);
  }

  async function assignCategory(category: FabricCategory, targets: Row[]) {
    const tokens = new Set(targets.map(row => row.token));
    edited.current = true;
    const next = rows.map(row => tokens.has(row.token) ? {
      ...row, payload: assignFabricCategory(row.payload, category), changes: [...new Set([...row.changes ?? [], 'category', 'categoryId'])], check: undefined, result: undefined,
      errors: row.errors.filter(error => !/^Category(?: ID)? contains a formula\./.test(error)),
    } : row);
    setRows(next);
    await validate(next);
  }

  function createCategory() {
    const name = cleanCategoryText(categoryName);
    if (!name || !window.confirm('Create “' + name + '” as a private draft category and assign it to the selected rows?')) return;
    void perform(async () => {
      try {
        const category: FabricCategory = await (await request('create-category', { name, confirm: true })).json();
        setCategories(previous => [...previous.filter(item => item.id !== category.id), category]);
        setCategoryName('');
        await assignCategory(category, selected);
        setStatus('Category created and selected rows revalidated.');
      } catch (error) {
        const latest = await request('categories').then(response => response.json()).catch(() => null) as FabricCategory[] | null;
        if (latest) setCategories(latest.filter(category => category.active !== false));
        throw error;
      }
    });
  }

  function assignCategoryById(id: string, targets: Row[]) {
    const category = categories.find(item => item.id === id);
    if (category) void perform(() => assignCategory(category, targets));
  }

  function choose(file: File | undefined) {
    if (!file) return;
    if (rows.length && !window.confirm('Replace the spreadsheet and discard unapplied import edits?')) return;
    if (!/\.(xlsx|csv)$/i.test(file.name)) { setError('Choose an .xlsx or .csv file.'); return; }
    if (!file.size || file.size > limits.maxBytes) { setError('Choose a non-empty spreadsheet within the upload size limit.'); return; }
    void perform(async () => {
      const response = await request('parse', undefined, file);
      const parsed: FabricSheet = await response.json();
      release();
      setFilename(file.name);
      setSheet(parsed);
      setMode('skip');
      edited.current = false;
      const columns = detectFabricColumns(parsed.headers);
      setMapping(columns);
      await mapped(parsed, columns, true);
    });
  }

  function uploadFiles(files: File[]) {
    if (!files.length) return;
    void perform(async () => {
      if (uploads.current.size + files.length > 100) throw Error('Choose up to 100 uploaded images per spreadsheet.');
      let next = rows;
      const errors: string[] = [];
      for (const file of files) {
        const filename = file.name.toLowerCase(), stem = filename.replace(/\.[^.]+$/, '');
        const candidates = next.filter(row => eligible(row) && fabricIdPattern.test(text(row, 'id')));
        const referenced = candidates.filter(row => fabricImagePaths(row.payload).some(path => path.toLowerCase() === filename));
        const matches = referenced.length ? referenced : candidates.filter(row => stem === text(row, 'id') || stem.startsWith(text(row, 'id') + '__'));
        if (matches.length !== 1) { errors.push(file.name + ': no unique fabric match. Use the Fabric ID or enter the filename in Images.'); continue; }
        try {
          const image = selectFabricImage(file);
          uploads.current.add(image.preview);
          next = next.map(row => {
            if (row.row !== matches[0].row) return row;
            const payload: FabricData = referenced.length
              ? mapFabricImagePaths(row.payload, path => path.toLowerCase() === filename ? image.path : path)
              : { ...row.payload, images: [...imagePaths(row.payload.images), image.path] };
            return { ...row, payload, changes: [...new Set([...row.changes ?? [], 'images', ...(referenced.length ? ['colors'] : [])])], images: { ...row.images, [image.path]: image }, result: undefined };
          });
        } catch (error) { errors.push(message(error)); }
      }
      setRows(next);
      await validate(next);
      if (errors.length) setError(errors.join(' '));
    });
  }

  function save(onlyFailures: boolean) {
    const update = mode === 'update';
    const targets = onlyFailures ? failed.filter(row => row.selected) : selected;
    if (!targets.length || mappingDirty) return;
    if (update && !window.confirm('Apply selected changes as private drafts? Blank fields keep their existing values unless listed in Clear Fields.')) return;
    void perform(async () => {
      const seen = new Set<string>();
      let written = false;
      const runResults: ImportResult[] = [];
      const total = targets.length;
      setProgress({ done: 0, total });
      function apply(results: ImportResult[]) {
        runResults.push(...results);
        const indexed = new Map(results.map(result => [result.row, result]));
        setRows(previous => previous.map(row => {
          const result = indexed.get(row.row);
          if (!result) return row;
          return { ...row, result, selected: result.status === 'failed' };
        }));
        written ||= results.some(result => result.status === 'imported' || result.status === 'updated');
      }
      for (let offset = 0; offset < total; offset += fabricBatchSize) {
        const plan: Row[] = [], settled: ImportResult[] = [];
        for (const row of targets.slice(offset, offset + fabricBatchSize)) {
          const id = text(row, 'id');
          const addResult = (status: ImportResult['status'], message: string) => settled.push({ row: row.row, id, status, message });
          if ((row.check?.duplicate && !update && !row.result) || (id && seen.has(id))) {
            addResult('skipped', 'Duplicate fabric ID.');
            continue;
          }
          if (!row.check || issues(row).length) {
            addResult('failed', issues(row).join(' ') || 'Validate this row before importing.');
            continue;
          }
          try {
            for (const path of fabricImagePaths(row.payload)) {
              const image = row.images[path];
              if (image) await uploadFabricImage(id, image);
            }
            seen.add(id);
            plan.push(row);
          } catch (error) { addResult('failed', message(error)); }
        }
        if (plan.length) {
          try {
            const response = await request('save', { entries: plan.map(entry), update });
            const returned: ImportResult[] = await response.json();
            const byRow = new Map(returned.map(item => [item.row, item]));
            for (const row of plan) settled.push(byRow.get(row.row) ?? { row: row.row, id: text(row, 'id'), status: 'failed', message: 'The server did not confirm this row. Retry to check its result.' });
          } catch (error) {
            for (const row of plan) settled.push({ row: row.row, id: text(row, 'id'), status: 'failed', message: message(error) });
          }
        }
        apply(settled);
        setProgress({ done: Math.min(offset + fabricBatchSize, total), total });
      }
      try {
        if (written) await refresh();
        setStatus('Import finished. Review the results below.');
      } catch { setStatus('Import finished. Use Reload records to refresh the catalogue.'); }
      setSummary({ results: runResults, detected: rows.length });
    });
  }

  function report() {
    void perform(async () => {
      // The report stores text values, including any leading spreadsheet formula characters.
      const records = failed.map(row => ({ row: row.row, id: text(row, 'id').slice(0, 100), name: text(row, 'name').slice(0, 160),
        message: row.result!.message.slice(0, 1000), payload: '' }));
      let remaining = 3_700_000 - size({ rows: records });
      failed.forEach((row, index) => {
        const payload = JSON.stringify(row.payload);
        const encoded = size(payload);
        if (payload.length <= fabricRecordBytes && encoded <= remaining) {
          records[index].payload = payload;
          remaining -= encoded;
        } else records[index].payload = 'See the original spreadsheet for the full row data.';
      });
      const response = await request('report', { rows: records });
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'dcorhome-fabric-import-errors.xlsx';
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    });
  }

  return <section aria-labelledby="fabric-import-title" className="min-w-0 space-y-4 rounded-xl border border-[#DFE4DA] bg-white p-4 sm:p-5">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h2 id="fabric-import-title" className="flex items-center gap-2 text-xl font-medium"><FileSpreadsheet size={20}/>Import Excel</h2>
      <div className="flex flex-wrap gap-2">
        <a className={secondary} href={endpoint + '?action=template'} download><Download size={16}/>Download Excel Template</a>
        <a className={secondary} href={endpoint + '?action=csv-template'} download><Download size={16}/>Download CSV Template</a>
        <button type="button" className={secondary} disabled={busy} onClick={close}><X size={16}/>Close import</button>
      </div>
    </header>
    <input ref={picker} type="file" accept=".xlsx,.csv" hidden aria-label="Choose spreadsheet" onChange={event => {
      const file = event.currentTarget.files?.[0];
      event.currentTarget.value = '';
      choose(file);
    }}/>
    <div className={'flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed p-4 ' + (drag ? 'bg-[#E8F0E3]' : 'bg-[#F5F6F2]')}
      onDragOver={event => { event.preventDefault(); if (!busy) setDrag(true); }}
      onDragLeave={() => setDrag(false)}
      onDrop={event => { event.preventDefault(); setDrag(false); if (!busy) choose(event.dataTransfer.files[0]); }}>
      <div className="min-w-0">
        <p className="break-words text-sm font-medium">{filename || 'Drop an Excel or CSV file here'}</p>
        <p className="mt-1 text-xs text-[#52665A]">{sheet ? sheet.rows.length + ' records detected' : 'Up to ' + limits.rows + ' records and ' + (limits.maxBytes / 1_000_000).toLocaleString() + ' MB.'}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={secondary} disabled={busy || results.some(result => result.status === 'imported' || result.status === 'updated')} onClick={() => picker.current?.click()}><UploadCloud size={16}/>{filename ? 'Replace file' : 'Browse files'}</button>
        {filename && <button type="button" className={secondary} disabled={busy} onClick={() => { if (window.confirm('Remove this spreadsheet from the import preview?')) reset(); }}>Remove file</button>}
      </div>
    </div>
    {error && <p role="alert" className="break-words text-sm text-[#99463b]">{error}</p>}
    {status && <p role="status" className="text-sm">{status}</p>}
    {busy && <div role="status" className="text-sm">{progress ? <>
      <p>Importing fabrics… {progress.done} of {progress.total} processed</p>
      <progress aria-label="Fabric import progress" className="mt-1 w-full accent-[#20372E]" value={progress.done} max={progress.total}/>
    </> : 'Processing fabric import…'}</div>}
    {sheet && <>
      <details className="rounded-lg border border-[#DFE4DA] p-3" open={mappingDirty || undefined}>
        <summary className="cursor-pointer text-sm font-medium">Column mapping{unknown ? ' · ' + unknown + ' unmapped' : ''}</summary>
        <div className="mt-3 grid max-h-72 gap-2 overflow-auto sm:grid-cols-2 xl:grid-cols-3">
          {sheet.headers.map((header, index) => <label key={index} className="grid min-w-0 gap-1 text-xs font-medium">
            <span className="break-words">{header}</span>
            <select className={field} value={mapping[index] || ''} disabled={busy || rows.some(completed)} onChange={event => {
              const target = event.target.value;
              setMapping(previous => previous.map((value, i) => i === index ? target : value === target ? '' : value));
              setMappingDirty(true);
            }}>
              <option value="">Ignore column</option>
              {fabricColumns.map(column => <option key={column.key} value={column.key}>{column.label}</option>)}
            </select>
          </label>)}
        </div>
        {mappingDirty && <button type="button" className={secondary + ' mt-3'} disabled={busy} onClick={() => void perform(async () => {
          if ((uploads.current.size || edited.current) && !window.confirm('Apply column changes and reset matched images and row edits?')) return;
          release();
          edited.current = false;
          await mapped(sheet, mapping, true);
        })}>Apply mappings</button>}
      </details>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="grid min-w-0 gap-1 text-xs font-medium">Match image files by Fabric ID or filename
          <input type="file" multiple accept=".jpg,.jpeg,.png,.webp" disabled={busy || mappingDirty} onChange={event => {
            const files = Array.from(event.currentTarget.files || []);
            event.currentTarget.value = '';
            uploadFiles(files);
          }}/>
        </label>
        <label className="grid gap-1 text-xs font-medium">Duplicate records
          <select className={field} value={mode} disabled={busy} onChange={event => {
            const next = event.target.value as DuplicateMode;
            setMode(next);
            setRows(previous => previous.map(row => {
              if (row.excluded || completed(row) || !row.check?.duplicate) return row;
              if (next === 'new') return { ...row, selected: false };
              return { ...row, selected: true, ...(row.result?.status === 'skipped' ? { result: undefined } : {}) };
            }));
          }}>
            <option value="skip">Skip existing records</option><option value="update">Update existing records</option><option value="new">Import new records only</option>
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span aria-live="polite">{rows.length} total · {valid} valid · {rows.filter(row => issues(row).length).length} invalid · {duplicates} duplicate · {selected.length} selected</span>
        <button type="button" className={secondary} disabled={busy} onClick={() => setRows(previous => previous.map(row => ({ ...row, selected: eligible(row) && (mode !== 'new' || !row.check?.duplicate) })))}>Select All</button>
        <button type="button" className={secondary} disabled={busy || !selected.length} onClick={() => setRows(previous => previous.map(row => ({ ...row, selected: false })))}>Deselect All</button>
        <button type="button" className={secondary} disabled={busy || mappingDirty || !rows.some(eligible)} onClick={() => void perform(async () => { await validate(rows); })}>Validate again</button>
      </div>
      <div className="flex flex-wrap items-end gap-3 rounded-lg border border-[#DFE4DA] p-3">
        <label className="grid min-w-0 gap-1 text-xs font-medium">Assign category to selected rows
          <select className={field} value="" disabled={busy || mappingDirty || !selected.length} onChange={event => assignCategoryById(event.target.value, selected)}>
            <option value="">Choose category</option>
            {categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
        </label>
        <label className="grid min-w-0 gap-1 text-xs font-medium">New category name
          <input className={field} value={categoryName} maxLength={80} disabled={busy || mappingDirty || !selected.length} onChange={event => setCategoryName(event.target.value)}/>
        </label>
        <button type="button" className={secondary} disabled={busy || mappingDirty || !selected.length || !cleanCategoryText(categoryName)} onClick={createCategory}>Create category and assign</button>
      </div>
      <div className="max-h-[52dvh] overflow-auto rounded-lg border border-[#DFE4DA]">
        <table className="w-full min-w-[825px] text-left text-xs">
          <thead className="sticky top-0 bg-[#F5F6F2]"><tr>{['Select', 'Row', 'Image', 'Fabric ID', 'Name', 'Category', 'Description', 'Source', 'Status', 'Actions'].map(column => <th key={column} scope="col" className="p-2">{column}</th>)}</tr></thead>
          <tbody>{rows.map(row => {
            const id = text(row, 'id'), rowIssues = issues(row);
            const willSkip = !!row.check?.duplicate && mode !== 'update' || priorSelectedIds.has(id);
            if (eligible(row) && row.selected && row.check && !rowIssues.length && !willSkip) priorSelectedIds.add(id);
            const path = imagePaths(row.payload.images)[0] || fabricImagePaths(row.payload)[0];
            const src = row.images[path]?.preview || fabricPreviewImage(path);
            return <tr key={row.token} className={'border-t border-[#DFE4DA] align-top ' + (rowIssues.length || row.result?.status === 'failed' ? 'bg-[#fff5f2]' : '')}>
              <td className="p-2"><input type="checkbox" aria-label={'Select row ' + row.row} className="size-4 accent-[#20372E]" checked={row.selected} disabled={busy || !eligible(row) || mode === 'new' && !!row.check?.duplicate} onChange={event => {
                const selected = event.target.checked;
                setRows(previous => previous.map(other => other.row === row.row ? { ...other, selected } : other));
              }}/></td>
              <td className="p-2">{row.row}</td>
              <td className="p-2"><span className="grid size-11 place-items-center overflow-hidden rounded bg-[#F5F6F2]">
                {src ? <img src={src} alt="" loading="lazy" className="h-full w-full object-cover" onError={event => { event.currentTarget.hidden = true; }}/> : <ImageIcon size={15}/>}
              </span></td>
              <td className="max-w-28 break-words p-2">{id || 'Required'}</td>
              <td className="min-w-20 max-w-36 break-words p-2">{text(row, 'name') || 'Required'}</td>
              <td className="max-w-40 break-words p-2">
                {text(row, 'category') || text(row, 'categoryId') || 'Required'}
                {row.check?.categoryError && eligible(row) && <select aria-label={'Category for row ' + row.row} className={field + ' mt-1 w-full'} value="" disabled={busy || mappingDirty} onChange={event => assignCategoryById(event.target.value, [row])}>
                  <option value="">Choose category</option>
                  {categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
                </select>}
              </td>
              <td className="min-w-28 max-w-44 break-words p-2"><p className="line-clamp-3" title={text(row, 'description')}>{text(row, 'description')}</p></td>
              <td className="p-2">{text(row, 'source')}</td>
              <td className="min-w-36 max-w-60 break-words p-2">
                {row.result ? <p className="font-medium capitalize">{row.result.status} · {row.result.message}</p> : row.excluded ? <p>Excluded from import</p> : rowIssues.length ? <p className="font-medium text-[#99463b]">Invalid</p> : row.check ? <p>{willSkip ? 'Will skip' : row.check.duplicate ? 'Will update' : 'Will create'}</p> : <p>Awaiting validation</p>}
                {row.check?.duplicate && <p>Existing {row.check.duplicate}</p>}
                {(counts.get(id) || 0) > 1 && <p>Repeated in this file</p>}
                {rowIssues.map((issue, index) => <p key={index} className="mt-1 text-[#99463b]">{issue}</p>)}
              </td>
              <td className="whitespace-nowrap p-2">
                <button type="button" className="min-h-11 px-2 underline disabled:opacity-50" disabled={busy || mappingDirty || !eligible(row)} onClick={() => editRow(row, sheet.rows.length === 1)}>Edit</button>
                <button type="button" className="min-h-11 px-2 text-[#99463b] underline disabled:opacity-50" disabled={busy || completed(row)} onClick={() => setRows(previous => previous.map(other => other.row === row.row ? { ...other, excluded: !other.excluded, selected: !!other.excluded && (mode !== 'new' || !other.check?.duplicate) } : other))}>{row.excluded ? 'Restore' : 'Remove'}</button>
              </td>
            </tr>;
          })}</tbody>
        </table>
        {!rows.length && <p className="p-3 text-sm">No rows remain in this import.</p>}
      </div>
      {results.length > 0 && <div aria-label="Import results" className="flex flex-wrap items-center gap-2 text-sm">
        <p>{results.length} processed · {results.filter(result => result.status === 'imported').length} imported · {results.filter(result => result.status === 'updated').length} updated · {results.filter(result => result.status === 'skipped').length} skipped · {failed.length} failed</p>
        {failed.length > 0 && <>
          <button type="button" className={secondary} disabled={busy} onClick={report}><Download size={16}/>Download Excel Error Report</button>
          <button type="button" className={secondary} disabled={busy || mappingDirty || !failed.some(row => row.selected)} onClick={() => save(true)}>Retry failed rows</button>
        </>}
      </div>}
      <button type="button" className={primary} disabled={busy || mappingDirty || !selected.length} onClick={() => save(false)}>Import Selected Fabrics</button>
    </>}
    {summary && <ImportConfirmation summary={summary} done={() => setSummary(null)} catalogue={close} addAnother={addAnother} addingDisabled={addingDisabled}/>}
  </section>;
}
