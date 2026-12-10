export const TOOL_DEFAULTS: Record<string, Record<string, string | number | boolean>> = {
  'video-convert': { height: 0 },
  'video-trim': { height: 0 },
  'video-mix-audio': { mixMode: 'replace' },
  'video-crop': { height: 0, cropX: 0, cropY: 0 },
  'video-rotate': { height: 0, rotate: 90 },
  'video-thumbnails': { interval: 1 },
  'video-loop': { count: 2 },
  'video-reverse': { audio: true },
  'video-metadata': { action: 'view' },
  'media-gif-extract': { output: 'zip' },
  'media-create-gif': { fps: 10, width: 480, frameSeconds: 0.5, loop: true },
};
export const toolDefaults = (id: string) => TOOL_DEFAULTS[id] ?? {};
