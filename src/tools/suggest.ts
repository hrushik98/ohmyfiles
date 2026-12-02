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
 * `from` boosts that tool's related tools and excludes the tool itself.
 */
export function suggestTools(files: File[], from?: ToolDefinition): ToolDefinition[] {
  if (!files.length) return [];
  const rank = (tool: ToolDefinition) => {
    if (files.length === 1 && NEEDS_SEVERAL.includes(tool.id)) return 10_000 + tools.indexOf(tool);
    const related = from?.relatedTools.indexOf(tool.id) ?? -1;
    if (related >= 0) return related;
    const popular = POPULAR.indexOf(tool.id);
    if (popular >= 0) return 100 + popular;
    return 1000 + tools.indexOf(tool);
  };
  const specific = tools.filter(tool => tool.id !== from?.id && !isGeneric(tool) && accepts(tool, files));
  const generic = files.length === 1 ? tools.filter(tool => tool.id !== from?.id && isGeneric(tool)) : [];
  return [...specific.sort((a, b) => rank(a) - rank(b)), ...generic];
}
