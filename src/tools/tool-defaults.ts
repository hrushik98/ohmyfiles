// Option values each tool page starts with, so a field never shows (or sends) a value that belongs to another tool.
export const TOOL_DEFAULTS: Record<string, Record<string, string | number | boolean>> = {
  'pdf-split': { splitMode: 'range', pages: '', chunkSize: 2 },
  'pdf-rotate': { angle: '90', pages: '' },
  'pdf-sign': { signatureImage: '', signPage: 'last', page: 1, signPosition: 'bottom-right', signWidth: 30 },
  'pdf-crop': { marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0 },
  'pdf-from-images': { pageSize: 'a4', fit: 'contain', margin: '18', bgColor: '#ffffff', targetKb: '0' },
  'pdf-add-blank-pages': { position: 'end', afterPage: 1, count: 1, blankSize: 'match' },
  'pdf-annotate': { type: 'text', text: '', image: '', pages: '', x: 50, y: 50, size: 14, imageWidth: 150 },
  'pdf-headers-footers': { headerText: '', footerText: 'Page {n} of {total}', align: 'center', fontSize: 10 },
  'pdf-export-options': { exportMode: 'flatten' },
  'pdf-protect': { password: '', confirmPassword: '' },
  'pdf-unlock': { password: '' },
  'pdf-compress': { level: 'balanced' },
  'pdf-metadata': { action: 'view' },
  'pdf-organize': { pages: '' },
  'pdf-page-numbers': { position: 'bottom-center', format: 'Page {n} of {total}', size: 12 },
  'pdf-watermark': { watermarkText: 'CONFIDENTIAL', opacity: 30, angle: 45 },
  'pdf-to-jpg': { dpi: 150 },
  'pdf-redact': { dpi: 150, areas: '[]' },
  'pdf-extract-text': { outputMode: 'single' },
  'pdf-ocr': { language: 'eng' },
};
export const toolDefaults = (id: string) => TOOL_DEFAULTS[id] ?? {};
