export const TOOL_DEFAULTS: Record<string, Record<string, string | number | boolean>> = {
  'audio-convert': { sampleRate: 0, channels: 0 },
  'audio-compress': { sampleRate: 0, channels: 0 },
  'audio-trim': { sampleRate: 0, channels: 0 },
  'audio-merge': { sampleRate: 0, channels: 0, crossfade: false, crossfadeSeconds: 2 },
  'audio-normalize': { sampleRate: 0, channels: 0, normalizeLevel: 'peak' },
  'audio-speed': { sampleRate: 0, channels: 0, speed: 1.5, preservePitch: true },
  'audio-fade': { sampleRate: 0, channels: 0, fadeIn: 2, fadeOut: 2 },
  'audio-pitch': { sampleRate: 0, channels: 0, semitones: 2 },
  'audio-reverse': { sampleRate: 0, channels: 0 },
  'video-extract-audio': { sampleRate: 0, channels: 0 },
  'audio-transcribe': { outputFormat: 'txt', language: 'en' },
};
export const toolDefaults = (id: string) => TOOL_DEFAULTS[id] ?? {};
