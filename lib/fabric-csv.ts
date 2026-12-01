import { fabricColumns, type FabricData, type FabricSheet } from './fabric-import';

const encodingHeader = 'Dcorhome CSV Text Encoding';
const encodingVersion = 'apostrophe-v1';
const protect = /^[\s]*[=+\-@]|^[\t\r\n]|^'/u;
const columns = fabricColumns.filter(column => !column.key.includes('.'));
const quote = (value: string) => '"' + value.replaceAll('"', '""') + '"';

export function fabricCsv(records: readonly FabricData[]) {
  return '\uFEFF' + [
    [...columns.map(column => column.key === 'category' ? 'Category Name' : column.label), encodingHeader],
    ...records.map(record => [...columns.map(({ key }) => {
      const value = record[key];
      const text = value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
      return protect.test(text) ? "'" + text : text;
    }), encodingVersion]),
  ].map(row => row.map(quote).join(',')).join('\r\n') + '\r\n';
}

export function decodeFabricCsv(sheet: FabricSheet): FabricSheet {
  const index = sheet.headers.indexOf(encodingHeader);
  if (index === -1 || !sheet.rows.every(row => row.cells[index] === encodingVersion)) return sheet;
  return {
    preserveText: true,
    headers: sheet.headers.filter((_, i) => i !== index),
    rows: sheet.rows.map(({ row, cells }) => ({
      row,
      cells: cells.filter((_, i) => i !== index).map(cell =>
        typeof cell === 'string' && cell.startsWith("'") && protect.test(cell.slice(1)) ? cell.slice(1) : cell),
    })),
  };
}

export function fabricCsvTemplate() {
  return fabricCsv(['Linen', 'Velvet'].map(name => ({
    id: 'example-' + name.toLowerCase(), name: 'Example ' + name, categoryId: name.toLowerCase(), category: name,
    source: 'demo', description: 'Replace this example with your verified fabric details.',
    usage: ['main'], compatibleHeadingStyles: ['Wave Pleat'], images: [],
    colors: [{ id: 'ivory', name: 'Ivory', colorCode: 'IV', family: 'White', hexPreview: '#EFE7D8', available: null }],
  })));
}
