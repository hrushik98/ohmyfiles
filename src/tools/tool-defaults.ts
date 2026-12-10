export const TOOL_DEFAULTS: Record<string, Record<string, string | number | boolean>> = {
  'image-resize': { format: 'original', quality: 92 },
  'image-metadata': { format: 'original', quality: 95 },
  'image-batch': { resizeMode: 'none' },
  'image-crop': { format: 'original', quality: 92, cropAspect: 'free', rotate: '0', flipH: false, flipV: false, cropX: 0, cropY: 0, cropWidth: 0, cropHeight: 0 },
  'image-remove-background': { background: 'transparent', feather: 0 },
};
export const toolDefaults = (id: string) => TOOL_DEFAULTS[id] ?? {};
