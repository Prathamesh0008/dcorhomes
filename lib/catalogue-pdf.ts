import { jsPDF } from 'jspdf';
import { catalogueImage, type CatalogueDesign, type CatalogueFabric } from './design-catalogue';

const width = 1600;
const height = Math.round(width * 297 / 210);
const margin = 112;
const contentWidth = width - margin * 2;
const ink = '#20372e';
const muted = '#516458';
const cream = '#f8f7f1';
const bronze = '#876544';
const rule = '#d4d9cd';
const serif = 'Georgia, "Times New Roman", serif';
const sans = 'Arial, sans-serif';

async function load(src: string | undefined, signal: AbortSignal) {
  if (!src || !src.startsWith('/') || src.startsWith('//')) return null;
  try {
    const response = await fetch(src, { signal });
    if (!response.ok) return null;
    const url = URL.createObjectURL(await response.blob());
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      return image;
    } finally { URL.revokeObjectURL(url); }
  } catch {
    signal.throwIfAborted();
    return null;
  }
}

function fit(ctx: CanvasRenderingContext2D, image: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const scale = Math.min(w / image.naturalWidth, h / image.naturalHeight);
  const iw = image.naturalWidth * scale;
  const ih = image.naturalHeight * scale;
  ctx.drawImage(image, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
}

function wrapped(ctx: CanvasRenderingContext2D, value: string, max: number) {
  const lines: string[] = [];
  let line = '';
  for (const word of value.split(/\s+/u).filter(Boolean)) {
    const next = line ? line + ' ' + word : word;
    if (ctx.measureText(next).width <= max) { line = next; continue; }
    if (line) lines.push(line);
    line = '';
    for (const character of word) {
      if (line && ctx.measureText(line + character).width > max) { lines.push(line); line = ''; }
      line += character;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function copy(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, w: number, maxHeight: number, size: number, colour = ink, family = sans) {
  let lines: string[];
  do {
    ctx.font = size + 'px ' + family;
    lines = wrapped(ctx, value, w);
    if (lines.length * size * 1.24 <= maxHeight) break;
    size -= 1;
  } while (size > 0);
  ctx.fillStyle = colour;
  for (const [index, line] of lines.entries()) ctx.fillText(line, x, y + index * size * 1.24, w);
  return y + lines.length * size * 1.24;
}

function box(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, colour: string) {
  ctx.fillStyle = colour;
  ctx.fillRect(x, y, w, h);
}

function roomImage(ctx: CanvasRenderingContext2D, image: HTMLImageElement | null, y: number, h: number) {
  box(ctx, margin, y, contentWidth, h, '#eeeee6');
  if (image) fit(ctx, image, margin, y, contentWidth, h);
  else copy(ctx, 'Room preview unavailable', margin + 48, y + h / 2 - 18, contentWidth - 96, 80, 28, muted);
}

function fabricCard(ctx: CanvasRenderingContext2D, fabric: CatalogueFabric, image: HTMLImageElement | null, x: number, y: number, w: number) {
  const colour = /^#[0-9a-f]{6}$/i.test(fabric.colour || '') ? fabric.colour! : undefined;
  box(ctx, x, y, 153, 153, colour || '#eeeee6');
  if (image) fit(ctx, image, x, y, 153, 153);
  if (colour) {
    box(ctx, x + 108, y + 108, 39, 39, cream);
    box(ctx, x + 112, y + 112, 31, 31, colour);
  }
  const left = x + 181, available = w - 181;
  copy(ctx, fabric.label.toUpperCase(), left, y, available, 30, 20, bronze);
  const bottom = copy(ctx, fabric.fabric, left, y + 35, available, 69, 31, ink, serif);
  copy(ctx, [fabric.shade, fabric.pattern].filter(Boolean).join(' · '), left, bottom + 8, available, 140 - (bottom - y), 24, muted);
}

const formattedDate = (date: Date) => new Intl.DateTimeFormat('en-IN', { dateStyle: 'long' }).format(date);

function cover(ctx: CanvasRenderingContext2D, title: string, date: string, count: number, logo: HTMLImageElement | null, room: HTMLImageElement | null) {
  box(ctx, 0, 0, width, 590, '#eeeee6');
  if (logo) fit(ctx, logo, margin, 100, 375, 160);
  else copy(ctx, 'Dcorhome', margin, 125, 500, 95, 62, ink, serif);
  copy(ctx, 'CURTAIN DESIGN CATALOGUE', margin, 335, contentWidth, 42, 25, bronze);
  copy(ctx, title, margin, 403, contentWidth, 323, 103, ink, serif);
  box(ctx, margin, 764, 114, 3, bronze);
  copy(ctx, `${date}   ·   ${count} ${count === 1 ? 'design' : 'designs'}`, margin, 809, contentWidth, 70, 33, muted);
  roomImage(ctx, room, 960, 1115);
}

function designPage(ctx: CanvasRenderingContext2D, item: CatalogueDesign, room: HTMLImageElement | null, fabrics: (HTMLImageElement | null)[]) {
  copy(ctx, item.room.toUpperCase(), margin, 94, contentWidth, 45, 25, bronze);
  copy(ctx, item.name, margin, 149, contentWidth, 165, 74, ink, serif);
  roomImage(ctx, room, 327, 962);
  copy(ctx, item.preview === 'reference' ? 'Room reference' : 'Room visualization', margin, 1311, contentWidth, 36, 24, muted);
  if (item.description) copy(ctx, item.description, margin, 1368, contentWidth, 182, 32);
  const column = (contentWidth - 54) / 2;
  let nextY = item.description ? 1570 : 1390;
  if (item.fabrics.length) {
    copy(ctx, 'FABRIC & COLOUR', margin, nextY, contentWidth, 35, 22, bronze);
    nextY += 53;
    item.fabrics.forEach((fabric, index) => fabricCard(ctx, fabric, fabrics[index], margin + index * (column + 54), nextY, column));
    nextY += 185;
  }
  const details = [{ label: 'Design created', value: formattedDate(new Date(item.createdAt)) }, ...item.details];
  const stacks: string[][] = [[], []];
  details.forEach(({ label, value }, index) => stacks[index % 2].push(label + ' · ' + value));
  const rowHeight = Math.min(62, (2120 - nextY) / Math.ceil(details.length / 2));
  stacks.forEach((stack, index) => stack.forEach((line, row) =>
    copy(ctx, line, margin + index * (column + 54), nextY + row * rowHeight, column, rowHeight - 3, 26, muted)));
}

async function jpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (blob) resolve(blob);
    else reject(Error('A PDF page could not be generated. Please try again.'));
  }, 'image/jpeg', 0.92));
}

export function catalogueFilename(title: string) {
  const name = title.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '');
  return (name || 'dcorhome-catalogue') + '.pdf';
}

export async function createCataloguePdf(
  items: CatalogueDesign[], title: string, signal: AbortSignal, onProgress: (done: number, total: number) => void,
) {
  if (!items.length) throw Error('Choose at least one design to export.');
  const total = items.length + 1;
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  pdf.setProperties({ title, subject: 'Dcorhome curtain design catalogue', author: 'Dcorhome' });
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const pages: Blob[] = [];
  const [logo, firstRoom] = await Promise.all([
    load('/branding/dcorhome-logo.png', signal), load(catalogueImage(items[0].id), signal),
  ]);
  let missingImages = 0;
  try {
    for (let page = 0; page < total; page++) {
      signal.throwIfAborted();
      box(ctx, 0, 0, width, height, cream);
      ctx.textBaseline = 'top';
      if (page === 0) {
        cover(ctx, title, formattedDate(new Date()), items.length, logo, firstRoom);
      } else {
        const item = items[page - 1];
        const [room, ...fabrics] = await Promise.all([
          page === 1 ? firstRoom : load(catalogueImage(item.id), signal),
          ...item.fabrics.map(fabric => load(fabric.image, signal)),
        ]);
        if (!room) missingImages++;
        missingImages += item.fabrics.filter((fabric, index) => fabric.image && !fabrics[index]).length;
        designPage(ctx, item, room, fabrics);
        pdf.addPage();
      }
      box(ctx, margin, 2153, contentWidth, 2, rule);
      copy(ctx, 'DCORHOME  /  CURTAIN STUDIO', margin, 2181, 1000, 39, 20, muted);
      ctx.textAlign = 'right';
      copy(ctx, `${page + 1} / ${total}`, width - margin, 2181, 220, 39, 22, muted);
      ctx.textAlign = 'left';
      const blob = await jpeg(canvas);
      const bytes = new Uint8Array(await blob.arrayBuffer());
      pdf.addImage(bytes, 'JPEG', 0, 0, pdf.internal.pageSize.getWidth(), pdf.internal.pageSize.getHeight(), `page-${page}`);
      pages.push(blob);
      onProgress(page + 1, total);
    }
    signal.throwIfAborted();
    return { file: new File([pdf.output('blob')], catalogueFilename(title), { type: 'application/pdf' }), pages, missingImages };
  } finally { canvas.width = 0; }
}
