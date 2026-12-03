import 'server-only';
import { Readable } from 'node:stream';
import { randomUUID } from 'node:crypto';
import { Workbook, type Cell, type Worksheet } from 'exceljs';
import { catalogueCategories } from '@/data/catalogue';
import { fabricColumns, fabricIdPattern, fabricImportDefaults, fabricRecordBytes, type FabricData, type FabricSheet, type SheetCell } from '@/lib/fabric-import';
import { HttpError } from './http';
import { decodeFabricCsv } from '@/lib/fabric-csv';
import { draftImageName } from '@/lib/fabric-images';

const catalogueWorkbook = 'Dcorhome Fabric Catalogue';
const imageSheetName = 'Image Files';
const textSheetName = 'Long Fields';
const textPartSize = 30000;

type ZipEntry = { fileName: string; uncompressedSize: number; isEncrypted(): boolean };
type Zip = { entryCount: number; eachEntry(): AsyncIterable<ZipEntry>; openReadStreamPromise(entry: ZipEntry): Promise<Readable>; close(): void };
const { fromBufferPromise }: {
  fromBufferPromise(buffer: Buffer, options: { strictFileNames: boolean; validateEntrySizes: boolean; lazyEntries: boolean }): Promise<Zip>;
} = require('yauzl');

function setting(raw: string | undefined, fallback: number, maximum: number) {
  const value = Number(raw);
  return Number.isSafeInteger(value) && value > 0 ? Math.min(value, maximum) : fallback;
}

export function fabricImportLimits() {
  return {
    maxBytes: setting(process.env.FABRIC_IMPORT_MAX_BYTES, fabricImportDefaults.maxBytes, 4_000_000),
    rows: setting(process.env.FABRIC_IMPORT_MAX_ROWS, fabricImportDefaults.rows, 500),
  };
}

async function checkArchive(bytes: Buffer) {
  const zip = await fromBufferPromise(bytes, { lazyEntries: true, validateEntrySizes: true, strictFileNames: true });
  const names = new Set<string>();
  const limit = 25_000_000;
  let declared = 0, expanded = 0;
  try {
    if (zip.entryCount > 1000) throw new HttpError(413, 'The workbook contains too many internal files.');
    for await (const entry of zip.eachEntry()) {
      const name = entry.fileName.toLowerCase();
      if (entry.isEncrypted() || names.has(name) || /vbaproject|macrosheets|activex|embeddings/.test(name)) {
        throw new HttpError(400, 'Use a standard .xlsx workbook without macros, embedded files or encryption.');
      }
      names.add(name);
      declared += entry.uncompressedSize;
      if (declared > limit) throw new HttpError(413, 'The expanded workbook is too large.');
      if (name.endsWith('/')) continue;
      const stream = await zip.openReadStreamPromise(entry);
      for await (const chunk of stream) {
        expanded += chunk.length;
        if (expanded > limit) throw new HttpError(413, 'The expanded workbook is too large.');
      }
    }
    if (!names.has('[content_types].xml') || !names.has('xl/workbook.xml')) throw new HttpError(400, 'Choose a valid .xlsx workbook.');
  } finally { zip.close(); }
}

function valueOf(cell: Cell): SheetCell {
  const value = cell.value;
  if (value == null) return null;
  if (typeof value === 'object' && ('formula' in value || 'sharedFormula' in value)) return { formula: true };
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && /^0{2,60}$/.test(cell.numFmt)) return String(value).padStart(cell.numFmt.length, '0');
  if (typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string') return value;
  if (typeof value === 'object' && 'hyperlink' in value) return value.hyperlink.trim();
  return cell.text.trim();
}

function readSheet(worksheet: Worksheet, rowLimit: number, csv: boolean): FabricSheet {
  const result: FabricSheet = { headers: [], rows: [] };
  let headerRow = 0, textSize = 0;
  worksheet.eachRow((row, rowNumber) => {
    if (row.cellCount > 160) throw new HttpError(413, 'Use at most 160 columns in the fabric worksheet.');
    const cells: SheetCell[] = Array.from({ length: row.cellCount }, (_, i) => {
      const cell = row.getCell(i + 1);
      return csv && typeof cell.value === 'string' ? cell.value : valueOf(cell);
    });
    if (!cells.some(value => typeof value === 'string' ? value.trim() : value !== null)) return;
    for (const value of cells) {
      if (typeof value !== 'string') continue;
      if (value.length > (csv ? 64000 : 32767)) throw new HttpError(413, 'A spreadsheet field exceeds the supported text limit.');
      textSize += value.length;
    }
    if (textSize > 4_000_000) throw new HttpError(413, 'There is too much text in the fabric worksheet.');
    if (!headerRow) {
      headerRow = rowNumber;
      if (cells.some(value => value && typeof value === 'object')) throw new HttpError(400, 'Column headers must be plain text.');
      result.headers = cells.map((value, i) => String(value || 'Column ' + (i + 1)).replace(/^\uFEFF/, '').trim());
      return;
    }
    while (result.headers.length < cells.length) result.headers.push('Column ' + (result.headers.length + 1));
    if (result.rows.length >= rowLimit) throw new HttpError(413, 'This import accepts up to ' + rowLimit + ' fabric records.');
    result.rows.push({ row: rowNumber, cells, generatedId: randomUUID() });
  });
  if (!result.rows.length) throw new HttpError(400, 'Add column headers and at least one fabric row.');
  return result;
}

export async function parseFabricWorkbook(bytes: Buffer, extension: string) {
  const workbook = new Workbook();
  try {
    if (extension === 'xlsx') {
      await checkArchive(bytes);
      await workbook.xlsx.load(bytes as unknown as Parameters<typeof workbook.xlsx.load>[0], {
        ignoreNodes: ['dataValidations', 'conditionalFormatting', 'extLst'],
      });
    } else {
      const csv = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      if (csv.includes('\0')) throw new HttpError(400, 'Save your CSV as UTF-8.');
      await workbook.csv.read(Readable.from([csv]), { map: value => value, parserOptions: { ignoreEmpty: false } });
    }
    const worksheet = workbook.getWorksheet('Fabrics') || workbook.worksheets.find(sheet => sheet.state === 'visible');
    if (!worksheet) throw new HttpError(400, 'This file has no visible fabric worksheet.');
    const sheet = readSheet(worksheet, fabricImportLimits().rows, extension === 'csv');
    if (extension === 'csv') return decodeFabricCsv(sheet);
    if (workbook.creator === catalogueWorkbook) {
      sheet.preserveText = true;
      const continued = workbook.getWorksheet(textSheetName);
      if (continued) {
        const idColumn = sheet.headers.indexOf('Fabric ID');
        const rows = new Map(sheet.rows.map(row => [row.cells[idColumn], row]));
        const columns = new Map(fabricColumns.map(column => [column.key, sheet.headers.indexOf(column.label)]));
        continued.eachRow((entry, row) => {
          if (row === 1) return;
          const target = rows.get(entry.getCell(1).text), index = columns.get(entry.getCell(2).text);
          if (!target || index === undefined || index < 0 || target.cells[index]) return;
          const parts = [3, 4, 5].map(column => entry.getCell(column).value);
          if (parts.some(part => part != null && typeof part !== 'string')) throw new HttpError(400, 'Long Fields must contain plain text.');
          const value = parts.join('');
          if (value.length > fabricRecordBytes) throw new HttpError(413, 'A long fabric field exceeds the supported size.');
          target.cells[index] = value;
        });
      }
    }
    const indexed = workbook.getWorksheet(imageSheetName);
    if (indexed?.getCell('A1').text === 'Fabric ID' && indexed.getCell('B1').text === 'Image Reference') {
      const images: NonNullable<FabricSheet['images']> = [];
      let bytes = 0;
      for (const embedded of indexed.getImages()) {
        const { nativeCol, nativeRow } = embedded.range.tl;
        if (nativeCol !== 2 || nativeRow < 1) continue;
        const id = indexed.getCell(nativeRow + 1, 1).text, path = indexed.getCell(nativeRow + 1, 2).text;
        if (!fabricIdPattern.test(id) || !draftImageName(path) || images.some(image => image.id === id && image.path === path)) continue;
        const asset = workbook.getImage(Number(embedded.imageId));
        if (!asset?.buffer || !['jpeg', 'png'].includes(asset.extension)) continue;
        const buffer = Buffer.from(asset.buffer);
        bytes += buffer.length;
        if (images.length === 100 || bytes > 2_500_000) throw new HttpError(413, 'The workbook contains too many embedded fabric images. Import smaller groups.');
        images.push({ id, path, type: 'image/' + asset.extension, data: buffer.toString('base64') });
      }
      if (images.length) sheet.images = images;
    }
    return sheet;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, 'The spreadsheet could not be read. Save it as a valid .xlsx file or UTF-8 CSV and try again.');
  }
}

function styleHeader(worksheet: Worksheet) {
  worksheet.views = [{ state: 'frozen', ySplit: 1 }];
  worksheet.getRow(1).eachCell(cell => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF20372E' } };
  });
}

const sample: Record<string, string> = {
  id: 'example-linen', name: 'Example Linen – replace this row', category: 'Linen', categoryId: 'linen',
  description: 'Example values for formatting. Replace with your verified data.', source: 'demo', usage: 'main',
  composition: 'Linen blend', pattern: 'Plain', 'colors.id': 'ivory', 'colors.name': 'Ivory', 'colors.colorCode': 'IV',
  'colors.family': 'White', 'colors.hexPreview': '#EFE7D8', 'colors.available': 'unknown',
  compatibleHeadingStyles: 'Wave Pleat', images: '/images/living-drapery.jpg',
};

function columnNote(key: string, rule: (typeof fabricColumns)[number]['rule']) {
  if (key === 'id') return ['Optional for new fabrics', 'Use an existing Fabric ID to update a record. A blank ID creates a new unique ID.'];
  if (key === 'displayId' || key === 'publicationStatus') return ['Read-only', 'Shown in exports. Imports preserve the existing display ID and save privately.'];
  if (key === 'clearFields') return ['Optional on updates', 'List optional field names separated by semicolons, e.g. brand; weightGsm. Blank cells preserve existing values.'];
  if (key === 'name') return ['Required', 'Fabric name, 2–100 characters.'];
  if (key === 'category' || key === 'categoryId') return ['Required together or resolved', 'Supply a valid Category ID or an exact existing Category name.'];
  if (key === 'sku' || key === 'colors.variantSku') return ['For supplier records', 'Use the verified fabric or shade SKU.'];
  if (key === 'slug') return ['Optional', 'Defaults to Fabric ID and must match it if supplied.'];
  if (key === 'colors') return ['Required alternative', 'JSON array of shade objects. Use this for multiple shades, or fill the Shade columns for one shade.'];
  if (key.startsWith('colors.') && ['id', 'name', 'colorCode', 'family'].includes(key.split('.')[1])) return ['For individual shade columns', 'Required when using the individual Shade columns.'];
  if (key === 'colors.available') return ['Optional', 'True, false or unknown. True requires an approved shade image.'];
  if (key === 'source') return ['Optional', 'supplier (default) or demo.'];
  if (key === 'description') return ['Optional', 'Text. Defaults to an empty description.'];
  if (key === 'currency') return ['If Price Per Metre is set', 'Use the actual price currency.'];
  if (/image/i.test(key)) return ['Optional', 'Existing /images/ path, same-site absolute URL or existing private fabric image reference. Separate lists with semicolons.'];
  if (rule.enum || rule.items?.enum) return ['Optional', (rule.enum || rule.items?.enum)!.join('; ')];
  if (rule.type === 'object' || rule.items?.type === 'object') return ['Optional', 'JSON using the schema field names.'];
  if (rule.type === 'array') return ['Optional', 'Separate values with semicolons or use a JSON array.'];
  if (rule.type === 'number') return ['Optional', 'Enter a number without a unit or currency symbol.'];
  if (rule.type === 'boolean') return ['Optional', 'True/false or yes/no.'];
  return ['Optional', 'Text.'];
}

export async function fabricWorkbookTemplate() {
  const workbook = new Workbook();
  const fabrics = workbook.addWorksheet('Fabrics');
  fabrics.columns = workbookColumns();
  fabrics.addRow(sample);
  styleHeader(fabrics);
  const help = workbook.addWorksheet('Instructions');
  help.columns = [{ header: 'Column or topic', width: 34 }, { header: 'Requirement', width: 29 }, { header: 'Accepted values and format', width: 96 }];
  help.addRows([
    ['Using this template', 'Replace the sample', 'Use one row per fabric. Keep the first populated row for column headers. Paste values for any formulas.'],
    ['IDs with leading zeroes', 'Enter as text', 'Use Excel’s Text cell format for Fabric ID, shade codes and SKUs that include leading zeroes.'],
    ['Existing categories', 'Choose a current category', catalogueCategories.map(category => category.name + ' (' + category.id + ')').join('; ')],
    ['Image uploads', 'Optional', 'JPG, PNG or WebP, up to 5 MB each. Name images using the fabric ID, e.g. example-linen.jpg or example-linen__detail.jpg. Filenames in the Images column can also be matched during upload.'],
    ['Drafts', 'Private', 'Import saves private drafts. Use the Fabric Catalogue action menu to publish them.'],
    ...fabricColumns.map(({ label, key, rule }) => [label, ...columnNote(key, rule)]),
    ...Object.entries(fabricColumns.find(column => column.key === 'customProperties')?.rule.items?.properties || {})
      .map(([key]) => ['Custom Properties JSON · ' + key, 'Required per property', 'Text, e.g. [{"label":"Origin","value":"India"}].']),
  ]);
  help.getColumn(3).alignment = { wrapText: true, vertical: 'top' };
  help.getRow(2).height = 32;
  help.getRow(3).height = 32;
  help.getRow(4).height = 55;
  help.getRow(5).height = 46;
  styleHeader(help);
  return workbook.xlsx.writeBuffer();
}

function workbookColumns() {
  return fabricColumns.map(({ label, key, rule }) => ({ header: label, key, width: key === 'description' ? 40 : 24,
    style: rule.type === 'string' ? { numFmt: '@' } : undefined }));
}

function splitWorkbookText(value: string) {
  const parts = [];
  for (let start = 0; start < value.length;) {
    let end = Math.min(start + textPartSize, value.length);
    if (end < value.length && /[\uD800-\uDBFF]/.test(value[end - 1])) end--;
    parts.push(value.slice(start, end));
    start = end;
  }
  return parts;
}

export async function fabricWorkbook(records: FabricData[], assets: { id: string; path: string; extension: 'jpeg' | 'png'; bytes: Buffer }[]) {
  const workbook = new Workbook();
  workbook.creator = catalogueWorkbook;
  const sheet = workbook.addWorksheet('Fabrics');
  sheet.columns = workbookColumns();
  const continued: string[][] = [];
  for (const record of records) {
    const row: FabricData = {};
    for (const [key, value] of Object.entries(record)) {
      const cell = value && typeof value === 'object' ? JSON.stringify(value) : value;
      if (typeof cell === 'string' && cell.length > textPartSize) {
        if (cell.length > fabricRecordBytes) throw new HttpError(413, 'A long fabric field exceeds the supported size.');
        continued.push([String(record.id), key, ...splitWorkbookText(cell)]);
      } else row[key] = cell;
    }
    sheet.addRow(row);
  }
  styleHeader(sheet);
  if (continued.length) {
    const longFields = workbook.addWorksheet(textSheetName);
    longFields.columns = ['Fabric ID', 'Field', 'Part 1', 'Part 2', 'Part 3'].map(header => ({ header, style: { numFmt: '@' }, width: 28 }));
    longFields.addRows(continued);
    styleHeader(longFields);
  }
  if (assets.length) {
    const images = workbook.addWorksheet(imageSheetName);
    images.columns = [{ header: 'Fabric ID', width: 38 }, { header: 'Image Reference', width: 72 }, { header: 'Image', width: 17 }];
    for (const asset of assets) {
      const row = images.addRow([asset.id, asset.path]);
      row.height = 58;
      const id = workbook.addImage({ extension: asset.extension, buffer: asset.bytes as unknown as Parameters<typeof workbook.addImage>[0]['buffer'] });
      images.addImage(id, { tl: { col: 2, row: row.number - 1 }, ext: { width: 96, height: 72 } });
    }
    styleHeader(images);
  }
  return workbook.xlsx.writeBuffer();
}

export async function fabricErrorWorkbook(rows: { row: number; id: string; name: string; message: string; payload: string }[]) {
  const workbook = new Workbook();
  const sheet = workbook.addWorksheet('Failed fabrics');
  sheet.columns = [{ header: 'Spreadsheet row', key: 'row', width: 19 }, { header: 'Fabric ID', key: 'id', width: 24 },
    { header: 'Name', key: 'name', width: 28 }, { header: 'Errors', key: 'message', width: 70 }];
  const parts = Math.max(1, ...rows.map(row => Math.ceil(row.payload.length / 30000)));
  for (let part = 0; part < parts; part++) {
    const column = sheet.getColumn(5 + part);
    column.header = 'Mapped fabric data' + (parts > 1 ? ' (' + (part + 1) + ')' : '');
    column.width = 60;
  }
  for (const row of rows) sheet.addRow([row.row, row.id, row.name, row.message,
    ...Array.from({ length: parts }, (_, i) => row.payload.slice(i * 30000, (i + 1) * 30000))]);
  styleHeader(sheet);
  return workbook.xlsx.writeBuffer();
}
