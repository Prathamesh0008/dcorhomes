"use client";

import { useCallback, useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { blogImagePrefix, blogPath, blogSlug, maxUpload, type Blog, type BlogBlock } from '@/lib/blog';
import { useAdminData } from './AdminData';

const endpoint = '/api/admin/blogs';
const field = 'mt-1.5 block min-h-11 w-full min-w-0 rounded-md border border-[#cbd5cc] bg-white px-3 py-2 text-base font-normal text-[#20372e] focus:outline-[#34563e]';
const button = 'inline-flex min-h-10 items-center justify-center gap-1 rounded-md border border-[#ccd7cd] bg-white px-3 py-2 text-sm font-medium hover:bg-[#eef4eb] disabled:opacity-50';
const primary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-[#1c352c] px-5 text-sm font-semibold text-white hover:bg-[#34563e] disabled:opacity-50';
const panel = 'rounded-xl border border-[#dfe4da] bg-white p-4 sm:p-6';
const blank: Blog = {
  id: '', revision: 0, title: '', slug: '', category: '', author: '', cover: '',
  description: '', seoTitle: '', metaDescription: '', status: 'draft', blocks: [],
};

function message(error: unknown) {
  return error instanceof Error ? error.message : 'Please try again.';
}

async function request<T>(url: string, method: string, body: Blog | File): Promise<T> {
  const upload = body instanceof File;
  const response = await fetch(url, {
    method, headers: { 'Content-Type': upload ? body.type : 'application/json' },
    body: upload ? body : JSON.stringify(body),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw Error(result?.error || 'Unable to save. Check your connection and try again.');
  return result;
}

function Upload({ label, src, onFile }: { label: string; src: string; onFile: (file: File) => void }) {
  const preview = src.startsWith(blogImagePrefix) ? endpoint + '/images?id=' + src.slice(blogImagePrefix.length) : src;
  return <div className="min-w-0">
    <label>{label}
      <input type="file" accept="image/jpeg,image/png,image/webp" className={field + ' text-sm'} onChange={event => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (file) onFile(file);
      }} />
    </label>
    <p className="mt-1 text-xs font-normal text-muted">JPEG, PNG or WebP · up to 4 MB</p>
    {preview && <img src={preview} alt={label + ' preview'} className="mt-3 max-h-52 max-w-full rounded-md object-contain" />}
  </div>;
}

export default function BlogManager() {
  const admin = useAdminData();
  const [posts, setPosts] = useState<Blog[]>([]);
  const [edit, setEdit] = useState<Blog | null>(null);
  const [autoSlug, setAutoSlug] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const load = useCallback(async () => {
    setBusy(true);
    setError('');
    try { setPosts(await admin.read<Blog[]>(endpoint)); }
    catch (e) { setError(message(e)); }
    finally { setBusy(false); }
  }, [admin]);
  useEffect(() => { void load(); }, [load]);

  function open(post: Blog | null) {
    setEdit(post);
    setAutoSlug(!post?.id);
    setError('');
    setNotice('');
    window.scrollTo(0, 0);
  }

  async function save(post: Blog, remove = false) {
    if (remove && !window.confirm('Delete “' + post.title + '”? This removes it from the website.')) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await request<{ post?: Blog }>(endpoint, remove ? 'DELETE' : 'POST', post);
      const saved = result.post;
      setPosts(items => [...(saved ? [saved] : []), ...items.filter(b => b.id !== post.id)]);
      if (edit) { open(null); setQuery(''); setFilter('all'); }
      setNotice(remove ? 'Blog deleted.' : saved?.status === 'published' ? 'Blog published.' : 'Saved as a private draft.');
    } catch (e) { setError(message(e)); window.scrollTo(0, 0); }
    finally { setBusy(false); }
  }

  async function upload(file: File, done: (url: string) => void) {
    setError('');
    setBusy(true);
    try {
      if (file.size > maxUpload) throw Error('Choose an image up to 4 MB.');
      done((await request<{src: string}>(endpoint + '/images', 'POST', file)).src);
    } catch (e) { setError(message(e)); window.scrollTo(0, 0); }
    finally { setBusy(false); }
  }

  const matches = posts.filter(post => (filter === 'all' || filter === post.status) &&
    [post.title, post.slug, post.category, post.author].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const original = edit?.id.includes(':');
  const update = (patch: Partial<Blog>) => setEdit(current => current && { ...current, ...patch });
  function change(index: number, block: BlogBlock) {
    update({ blocks: edit!.blocks.map((b, i) => i === index ? block : b) });
  }
  function move(index: number, to: number) {
    const blocks = [...edit!.blocks];
    const [block] = blocks.splice(index, 1);
    blocks.splice(to, 0, block);
    update({ blocks });
  }

  return <div className="space-y-5 pb-8">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="m-0 text-2xl font-semibold">{edit ? edit.id ? 'Edit blog' : 'New blog' : 'Manage Blogs'}</h1>
      {edit ? <button className={button} disabled={busy} onClick={() => open(null)}>Cancel</button> :
        <button className={primary} disabled={busy} onClick={() => open(blank)}><Plus size={17}/>Create blog</button>}
    </div>
    {error && <div role="alert" className="rounded-md bg-red-50 p-4 text-sm text-red-800">{error}
      {!edit && <button className="ml-3 underline" onClick={load}>Reload</button>}</div>}
    <div role="status" className="text-sm">{busy ? 'Working…' : notice}</div>
    {!edit ? <>
      <div className="flex flex-col gap-3 sm:flex-row">
        <input type="search" aria-label="Search blogs" placeholder="Search by title, slug, author or category" className={field} value={query} onChange={e => setQuery(e.target.value)}/>
        <select aria-label="Filter by status" className={field + ' sm:max-w-44'} value={filter} onChange={e => setFilter(e.target.value)}>
          <option value="all">All statuses</option><option value="published">Published</option><option value="draft">Draft</option>
        </select>
      </div>
      <div className="divide-y divide-[#dfe4da] rounded-xl border border-[#dfe4da] bg-white">
        {matches.map(post => <article key={post.id} className="flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
          <div className="min-w-0 flex-1 basis-64 break-words">
            <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
              <span className={'rounded px-2 py-1 font-medium capitalize ' + (post.status === 'draft' ? 'bg-amber-50 text-amber-900' : 'bg-[#e8f0e3]')}>{post.status}</span>
              {post.category} {post.author && ' · ' + post.author}
            </div>
            <h2 className="m-0 text-base font-semibold">{post.title}</h2>
            {post.status === 'published' && <a className="mt-1 block break-all text-sm text-muted underline" href={blogPath(post)} target="_blank" rel="noopener noreferrer">{blogPath(post)}</a>}
          </div>
          <fieldset disabled={busy} className="flex min-w-0 flex-wrap gap-2">
            <button className={button} onClick={() => open(post)}>Edit</button>
            <button className={button} onClick={() => save({ ...post, status: post.status === 'draft' ? 'published' : 'draft' })}>{post.status === 'draft' ? 'Publish' : 'Unpublish'}</button>
            <button className={button + ' text-red-800'} onClick={() => save(post, true)}>Delete</button>
          </fieldset>
        </article>)}
        {!busy && !error && !matches.length && <p className="p-6 text-center text-muted">No blogs found.</p>}
      </div>
    </> : <form onSubmit={e => { e.preventDefault(); if (!busy) void save(edit); }}>
      <fieldset disabled={busy} className="min-w-0 space-y-5 text-sm font-medium">
        <div className={panel + ' grid gap-5 sm:grid-cols-2'}>
          <label className="sm:col-span-2">Blog title
            <input required maxLength={200} className={field} value={edit.title} onChange={e => update({title: e.target.value, ...(autoSlug ? {slug: blogSlug(e.target.value)} : {})})}/>
          </label>
          <label>URL slug
            <input required readOnly={original} maxLength={100} className={field + ' read-only:bg-gray-100'} value={edit.slug} onChange={e => {setAutoSlug(false); update({slug: e.target.value});}}/>
            <span className="mt-1 block break-all text-xs font-normal text-muted">{blogPath(edit)}{original && ' · Existing URL preserved'}</span>
          </label>
          <label>Status<select className={field} value={edit.status} onChange={e => update({ status: e.target.value as Blog['status'] })}>
            <option value="draft">Draft</option><option value="published">Published</option>
          </select></label>
          <label>Category<input className={field} maxLength={80} value={edit.category} onChange={e => update({category:e.target.value})}/></label>
          <label>Author name<input className={field} maxLength={100} value={edit.author} onChange={e => update({author:e.target.value})}/></label>
          <label className="sm:col-span-2">Short description<textarea className={field} rows={3} maxLength={600} value={edit.description} onChange={e => update({description:e.target.value})}/></label>
          <div className="sm:col-span-2"><Upload label="Cover image" src={edit.cover} onFile={file => upload(file, cover => update({cover}))}/></div>
        </div>
        <div className={panel + ' space-y-4'}>
          <h2 className="text-lg font-semibold">Blog content</h2>
          {edit.blocks.map((block, i) => <div key={i} className="space-y-3 rounded-lg border border-[#dfe4da] bg-[#fafbf8] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="capitalize">{block.type === 'original' ? 'Original guide' : block.type}</span>
              <div className="flex gap-1">
                <button type="button" className={button} disabled={!i} aria-label="Move up" onClick={() => move(i,i-1)}><ArrowUp size={15}/></button>
                <button type="button" className={button} disabled={i===edit.blocks.length-1} aria-label="Move down" onClick={() => move(i,i+1)}><ArrowDown size={15}/></button>
                <button type="button" className={button} aria-label="Remove block" onClick={() => update({blocks:edit.blocks.filter((_,n)=>i!==n)})}><Trash2 size={15}/></button>
              </div>
            </div>
            {block.type === 'original' ? <p className="text-sm font-normal">Includes the original article, images and formatting. Add blocks around it or remove it to replace the body.</p> :
              block.type === 'image' ? <>
                <Upload label="Article image" src={block.src} onFile={file => upload(file,src=>change(i,{...block,src}))}/>
                <label className="block">Image description<input className={field} value={block.alt} maxLength={250} onChange={e=>change(i,{...block,alt:e.target.value})}/></label>
              </> : <textarea aria-label={block.type} className={field} rows={block.type==='heading'?1:5} placeholder={block.type==='list'?'One item per line':''} value={block.text} onChange={e=>change(i,{...block,text:e.target.value})}/>}
          </div>)}
          <div className="flex flex-wrap gap-2">
            {(['heading','paragraph','list','image','original'] as const).map(type =>
              type==='original' && (!original || edit.blocks.some(b=>b.type==='original')) ? null :
              <button key={type} type="button" className={button + ' capitalize'} onClick={()=>update({blocks:[...edit.blocks,
                type==='original'?{type}:type==='image'?{type,src:'',alt:''}:{type,text:''}]})}><Plus size={14}/>{type}</button>)}
          </div>
        </div>
        <div className={panel + ' grid gap-4'}>
          <h2 className="text-lg font-semibold">Search appearance</h2>
          <label>SEO title<input className={field} value={edit.seoTitle} placeholder={edit.title} maxLength={200} onChange={e=>update({seoTitle:e.target.value})}/></label>
          <label>Meta description<textarea className={field} value={edit.metaDescription} placeholder={edit.description} maxLength={400} onChange={e=>update({metaDescription:e.target.value})}/></label>
        </div>
        <div className="flex flex-wrap justify-end gap-3">
          <button type="button" className={button} onClick={()=>open(null)}>Cancel</button>
          <button type="submit" className={primary}>{edit.status==='draft'?'Save draft':'Save and publish'}</button>
        </div>
      </fieldset>
    </form>}
  </div>;
}
