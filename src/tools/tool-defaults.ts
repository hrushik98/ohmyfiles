export const TOOL_DEFAULTS: Record<string, Record<string, string | number | boolean>> = {
  'image-blur-pixelate': { effect: 'blur', strength: 16, regions: '[]', format: 'same', quality: 90 },
  'image-borders': { borderWidth: 16, borderColor: '#000000', radius: 24, transparentCorners: true, bgColor: '#ffffff' },
  'image-collage': { cols: 0, cellWidth: 800, cellHeight: 800, fit: 'cover', gap: 16, padding: 16, bgColor: '#ffffff', format: 'jpg', quality: 90 },
  'image-sprite-sheet': { cols: 0, gap: 0, padding: 0, metadata: 'json' },
  'image-palette': { count: 5, format: 'json' },
  'image-svg-rasterizer': { sizeMode: 'width', width: 1024, height: 1024, scale: 2, format: 'png', transparent: true, bgColor: '#ffffff', quality: 90 },
  'ai-upscale': { scale: '2', method: 'bicubic' },
  'ai-doc-search': { query: '', caseSensitive: false, wholeWord: false },
  'ai-doc-summarize': { sentences: 5 },
};
export const toolDefaults = (id: string) => TOOL_DEFAULTS[id] ?? {};
