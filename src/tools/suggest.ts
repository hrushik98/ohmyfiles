import { tools, type ToolDefinition } from './registry';

// Most useful first. Tools not listed keep registry order after these.
const POPULAR = [
  'pdf-merge', 'pdf-compress', 'pdf-compress-size', 'pdf-split', 'pdf-to-jpg', 'pdf-organize', 'pdf-rotate', 'pdf-sign', 'pdf-protect', 'pdf-unlock', 'pdf-unlock-aadhaar',
  'pdf-ocr', 'pdf-watermark', 'pdf-page-numbers', 'pdf-redact', 'pdf-extract-text',
  'image-compress', 'image-resize', 'image-form-size', 'image-convert', 'image-remove-background', 'image-crop', 'pdf-from-images', 'image-metadata',
  'audio-convert', 'audio-compress', 'audio-trim', 'audio-transcribe', 'audio-merge', 'audio-normalize',
  'video-compress', 'video-convert', 'video-trim', 'video-extract-audio', 'media-create-gif', 'video-crop', 'video-rotate',
  'docx-to-text', 'docx-to-markdown', 'doc-preview-print', 'xlsx-to-csv', 'csv-to-xlsx', 'csv-filter',
  'archive-extract', 'archive-inspect', 'text-search',
];

// Only useful with two or more files, so they sink to the bottom for a single file.
const NEEDS_SEVERAL = ['pdf-merge', 'pdf-compare', 'audio-merge', 'video-merge', 'text-diff', 'image-collage'];

const WILDCARD = '.*';

// Tools whose text output describes the input file: a metadata report, a checksum, a list of differences.
// There is nothing useful to do next with such a report, so no follow-on tool is offered for it.
const REPORT_TOOLS = [
  'image-exif', 'pdf-metadata', 'media-metadata', 'video-metadata', 'doc-metadata', 'sheet-inspect', 'archive-inspect', 'mime-inspect',
  'hash-file', 'hex-view', 'base64-tool', 'text-diff', 'ai-doc-search', 'ai-doc-classify', 'image-palette', 'image-sprite-sheet',
];
const REPORT_EXTENSIONS = ['.txt', '.json', '.css'];

// Tools that read a .txt file as rows and columns. A .txt written by another tool is prose (a transcript, extracted
// text), so these are only offered for it when the tool that wrote it names them as related.
const TABLE_TOOLS = ['csv-to-xlsx', 'csv-filter'];

export function extensionOf(name: string): string {
  const lower = name.toLowerCase();
  if (lower.endsWith('.tar.gz')) return '.tar.gz';
  const dot = lower.lastIndexOf('.');
  return dot > 0 ? lower.slice(dot) : '';
}

function accepts(tool: ToolDefinition, files: File[]): boolean {
  if (files.length > 1 && !tool.supportsMultipleFiles) return false;
  return files.every(file => tool.acceptedExtensions.includes(extensionOf(file.name)));
}

const isGeneric = (tool: ToolDefinition) => tool.acceptedExtensions.includes(WILDCARD);

/**
 * Tools that can open these files, best first.
 * Specific tools come before generic inspectors that accept any file.
 * `from` is the tool that produced the files. Its related tools come first, the tool itself is left out,
 * and only tools that make sense for what it wrote are returned.
 */
export function suggestTools(files: File[], from?: ToolDefinition): ToolDefinition[] {
  if (!files.length) return [];
  const extensions = files.map(file => extensionOf(file.name));
  if (from && REPORT_TOOLS.includes(from.id) && extensions.some(extension => REPORT_EXTENSIONS.includes(extension))) return [];
  const fits = (tool: ToolDefinition) => !from || !TABLE_TOOLS.includes(tool.id) || from.relatedTools.includes(tool.id) || !extensions.includes('.txt');
  const rank = (tool: ToolDefinition) => {
    if (files.length === 1 && NEEDS_SEVERAL.includes(tool.id)) return 10_000 + tools.indexOf(tool);
    const related = from?.relatedTools.indexOf(tool.id) ?? -1;
    if (related >= 0) return related;
    const popular = POPULAR.indexOf(tool.id);
    if (popular >= 0) return 100 + popular;
    return 1000 + tools.indexOf(tool);
  };
  const specific = tools.filter(tool => tool.id !== from?.id && !isGeneric(tool) && accepts(tool, files) && fits(tool));
  const generic = files.length === 1 ? tools.filter(tool => tool.id !== from?.id && isGeneric(tool)) : [];
  return [...specific.sort((a, b) => rank(a) - rank(b)), ...generic];
}
