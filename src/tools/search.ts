import type { ToolDefinition } from './registry';

// Words people type that the tool's own name, description and formats do not contain.
const KEYWORDS: Record<string, string> = {
  'pdf-merge': 'combine join append',
  'pdf-split': 'separate extract pages divide cut',
  'pdf-to-jpg': 'image picture png convert export',
  'pdf-compress': 'reduce shrink smaller size optimize',
  'pdf-compress-size': 'reduce smaller kb mb limit optimize',
  'pdf-protect': 'encrypt lock password secure',
  'pdf-unlock': 'decrypt remove password open',
  'pdf-unlock-aadhaar': 'uidai eaadhaar password decrypt',
  'pdf-ocr': 'scan scanned text recognition searchable',
  'pdf-organize': 'rearrange reorder delete remove pages sort',
  'pdf-page-numbers': 'numbering bates',
  'pdf-watermark': 'stamp confidential draft',
  'pdf-sign': 'signature esign',
  'pdf-redact': 'black out hide censor',
  'pdf-from-images': 'jpg jpeg png photo picture scan convert',
  'pdf-extract-text': 'txt copy convert',
  'pdf-extract-images': 'pictures photos export',
  'pdf-metadata': 'author title properties remove',
  'pdf-annotate': 'write type fill form edit',
  'pdf-flatten': 'form fields',
  'pdf-crop': 'trim margins',
  'image-compress': 'jpg jpeg png webp photo picture reduce shrink smaller size optimize',
  'image-resize': 'jpg jpeg png webp photo picture scale dimensions pixels smaller bigger',
  'image-convert': 'jpg jpeg png webp avif heic bmp gif photo picture change format',
  'image-form-size': 'passport exam ssc upsc ibps resize kb',
  'image-metadata': 'exif gps location strip privacy photo picture',
  'image-exif': 'metadata gps location camera photo picture',
  'image-crop': 'cut trim flip mirror photo picture',
  'image-remove-background': 'bg transparent cutout erase photo picture',
  'image-batch': 'bulk many photo picture',
  'image-blur-pixelate': 'censor hide redact face photo picture',
  'image-collage': 'grid montage photo picture',
  'image-palette': 'colors colours swatches',
  'image-svg-rasterizer': 'vector convert',
  'media-create-gif': 'animation animated convert',
  'media-gif-extract': 'animation animated split',
  'audio-convert': 'change format song music',
  'audio-compress': 'reduce shrink smaller size bitrate song music',
  'audio-trim': 'cut clip shorten ringtone song music',
  'audio-merge': 'join combine concatenate song music',
  'audio-normalize': 'loudness louder volume gain',
  'audio-speed': 'tempo faster slower',
  'audio-transcribe': 'speech text transcript subtitles captions whisper dictation',
  'video-compress': 'reduce shrink smaller size',
  'video-convert': 'change format mov mkv',
  'video-trim': 'cut clip shorten',
  'video-extract-audio': 'mp3 wav sound music convert',
  'video-mix-audio': 'music soundtrack replace sound',
  'video-rotate': 'flip mirror mute silent',
  'video-thumbnails': 'screenshot stills images pictures',
  'video-merge': 'join combine concatenate',
  'docx-extract-text': 'doc document microsoft',
  'docx-to-markdown': 'doc docx document md convert',
  'docx-to-text': 'doc document txt convert',
  'doc-preview-print': 'docx view open read document',
  'doc-metadata': 'author properties word excel',
  'doc-strip-metadata': 'author properties remove word excel privacy',
  'sheet-inspect': 'excel spreadsheet xlsx sheets',
  'xlsx-to-csv': 'excel spreadsheet convert workbook',
  'csv-to-xlsx': 'excel spreadsheet convert',
  'csv-filter': 'excel rows columns',
  'archive-inspect': 'unzip list view open contents',
  'archive-extract': 'unzip unpack decompress open',
  'text-diff': 'difference changes',
  'text-search': 'grep find',
  'hash-file': 'checksum md5 sha verify integrity',
  'hex-view': 'binary bytes dump',
  'base64-tool': 'b64 convert',
  'mime-inspect': 'type detect identify format',
  'ai-upscale': 'ai enlarge enhance bigger resolution',
  'ai-object-remove': 'ai erase inpaint retouch',
  'ai-doc-search': 'ai find',
  'ai-doc-summarize': 'ai summary tldr',
  'ai-doc-classify': 'ai label category',
};

const STOP = new Set(['a', 'an', 'the', 'to', 'into', 'in', 'of', 'for', 'from', 'my', 'this', 'and', 'or', 'file', 'files', 'how', 'do', 'i', 'make', 'it', 'me', 'with', 'on']);
const SYNONYMS: Record<string, string> = { jpeg: 'jpg', photo: 'image', photos: 'image', picture: 'image', pictures: 'image', pic: 'image', pics: 'image', images: 'image', img: 'image', pdfs: 'pdf', videos: 'video', movie: 'video', clip: 'video', sound: 'audio', song: 'audio', music: 'audio', doc: 'word', docx: 'word', xlsx: 'excel', xls: 'excel', spreadsheet: 'excel', bg: 'background', combine: 'merge', join: 'merge', shrink: 'compress', reduce: 'compress', smaller: 'compress' };

const words = (text: string) => text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const normal = (word: string) => SYNONYMS[word] ?? word;

interface Indexed { tool: ToolDefinition; fields: [weight: number, words: string[]][]; }
let index: Indexed[] | undefined;
const build = (tools: ToolDefinition[]): Indexed[] => tools.map(tool => ({
  tool,
  fields: ([[8, tool.name], [5, KEYWORDS[tool.id] ?? ''], [4, tool.formats], [3, tool.id + ' ' + tool.category], [2, tool.shortDescription]] as [number, string][]).map(([weight, text]) => [weight, words(text).flatMap(word => normal(word) === word ? [word] : [word, normal(word)])]),
}));

/** Weight of the best field in which some word equals the query word (full weight) or starts with it (slightly less). */
function wordScore(entry: Indexed, query: string): number {
  let best = 0;
  for (const [weight, list] of entry.fields) {
    for (const word of list) {
      const score = word === query ? weight : word.startsWith(query) ? weight - 0.5 : 0;
      if (score > best) best = score;
    }
  }
  return best;
}

// Formats the converters can write that their registry output list does not spell out.
const CONVERTS_TO: Record<string, string[]> = { 'image-convert': ['jpg', 'png', 'webp', 'avif'], 'audio-convert': ['mp3', 'wav', 'm4a', 'aac', 'flac', 'ogg', 'opus', 'webm'], 'video-convert': ['mp4', 'webm'], 'video-extract-audio': ['mp3', 'wav', 'm4a', 'webm'] };
const extension = (format: string) => '.' + (format === 'jpg' ? 'jpeg' : format);
const hasExtension = (list: string[], format: string) => list.includes('.' + format) || list.includes(extension(format));

/** "png to jpg" style queries: a tool that reads the first format and writes the second is what the person wants. */
function conversionBonus(tool: ToolDefinition, query: string): number {
  const match = /([a-z0-9]+)\s+(?:to|into)\s+([a-z0-9]+)/.exec(query.toLowerCase());
  if (!match) return 0;
  const [from, to] = [normalFormat(match[1]), normalFormat(match[2])];
  const reads = hasExtension(tool.acceptedExtensions, from);
  const writes = hasExtension(tool.outputExtensions, to) || (CONVERTS_TO[tool.id] ?? []).includes(to);
  return reads && writes ? (tool.id in CONVERTS_TO || tool.outputExtensions.length === 1 ? 12 : 6) : 0;
}
const normalFormat = (word: string) => word === 'jpeg' ? 'jpg' : word === 'word' || word === 'doc' ? 'docx' : word === 'excel' ? 'xlsx' : word === 'image' || word === 'photo' ? 'jpg' : word;

/**
 * Tools matching a free-text query, best first.
 * Every meaningful word must match a whole word or the start of one, so "word" no longer finds "password".
 * If no tool matches every word, tools matching most words are returned instead of an empty list.
 */
export function searchTools(tools: ToolDefinition[], query: string): ToolDefinition[] {
  index ??= build(tools);
  const all = words(query);
  const meaningful = all.filter(word => !STOP.has(word));
  const terms = [...new Set((meaningful.length ? meaningful : all).map(normal))];
  if (!terms.length) return tools;
  const scored = index.map((entry, order) => {
    const scores = terms.map(term => wordScore(entry, term));
    return { tool: entry.tool, order, matched: scores.filter(Boolean).length, total: scores.reduce((a, b) => a + b, 0) + conversionBonus(entry.tool, query) };
  }).filter(item => item.matched);
  const most = Math.max(0, ...scored.map(item => item.matched));
  const needed = most === terms.length ? terms.length : Math.max(1, most);
  return scored.filter(item => item.matched >= needed).sort((a, b) => b.total - a.total || a.order - b.order).map(item => item.tool);
}
