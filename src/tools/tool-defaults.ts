export const TOOL_DEFAULTS: Record<string, Record<string, string | number | boolean>> = {
  'pdf-to-jpg': { dpi: 150 },
  'pdf-redact': { dpi: 150, areas: '[]' },
  'pdf-extract-text': { outputMode: 'single' },
  'pdf-ocr': { language: 'eng' },
};
export const toolDefaults = (id: string) => TOOL_DEFAULTS[id] ?? {};
