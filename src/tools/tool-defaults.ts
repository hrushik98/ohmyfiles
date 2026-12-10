export const TOOL_DEFAULTS: Record<string, Record<string, string | number | boolean>> = {
  'pdf-protect': { password: '', confirmPassword: '' },
  'pdf-unlock': { password: '' },
  'pdf-compress': { level: 'balanced' },
  'pdf-metadata': { action: 'view' },
  'pdf-organize': { pages: '' },
  'pdf-page-numbers': { position: 'bottom-center', format: 'Page {n} of {total}', size: 12 },
  'pdf-watermark': { watermarkText: 'CONFIDENTIAL', opacity: 30, angle: 45 },
};
export const toolDefaults = (id: string) => TOOL_DEFAULTS[id] ?? {};
