export const TOOL_DEFAULTS: Record<string, Record<string, string | number | boolean>> = {
  'xlsx-to-csv': { sheet: '', safeExport: true },
  'csv-to-xlsx': { delimiter: '' },
  'csv-filter': { query: '', column: '', mode: 'contains', columns: '', delimiter: '', hasHeader: true },
  'text-search': { query: '', regex: false, caseSensitive: false },
  'hex-view': { offset: 0, length: 65536 },
  'base64-tool': { mode: 'encode' },
};
export const toolDefaults = (id: string) => TOOL_DEFAULTS[id] ?? {};
