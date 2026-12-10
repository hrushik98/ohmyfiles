import type { ToolDefinition } from '../tools/registry';

const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.avif'];
export async function validateFiles(files: File[], tool: ToolDefinition) {
 if (!files.length) throw new Error('Choose at least one file.');
 if (!tool.supportsMultipleFiles && files.length !== 1) throw new Error('This tool processes one file at a time.');
 if (files.length > 100) throw new Error('Choose up to 100 files per batch.');
  const total = files.reduce((sum, f) => sum + f.size, 0);
  const aiImageTool = tool.id === 'ai-upscale' || tool.id === 'ai-object-remove';
  const limit = tool.category === 'image' || aiImageTool ? 256 : tool.category === 'pdf' ? 150 : tool.category === 'document' || tool.category === 'archive' || tool.category === 'text' || tool.category === 'dev' || tool.category === 'ai' ? 100 : 1024;
 if (total > limit * 1024 ** 2) throw new Error(`INSUFFICIENT_MEMORY: This tool currently supports up to ${limit} MB per job. Try smaller files.`);
  for (const file of files) {
   if (!file.size) throw new Error('CORRUPTED_FILE: An empty file cannot be processed.');
   if (tool.category === 'ai') {
     const name = file.name.toLowerCase();
     const extOk = tool.acceptedExtensions.some(e => e === '.*' || name.endsWith(e.toLowerCase()));
     if (!extOk) throw new Error('UNSUPPORTED_FORMAT: Choose a valid ' + tool.formats + ' file.');
     const bytes = new Uint8Array(await file.slice(0, 8).arrayBuffer());
     const isPng = bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71;
     if (tool.id === 'ai-upscale' && !isPng) throw new Error('UNSUPPORTED_FORMAT: Upscale accepts PNG only in this build. Convert locally and retry.');
     if (tool.id === 'ai-object-remove') {
       const looksImage = isPng || (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255);
       if (!looksImage) throw new Error('UNSUPPORTED_FORMAT: Object removal needs a PNG image plus an optional PNG mask.');
     }
     continue;
   }
   if (tool.category === 'document' || tool.category === 'archive' || tool.category === 'text' || tool.category === 'dev') {
    const name = file.name.toLowerCase();
    const extOk = tool.acceptedExtensions.some(e => e === '.*' || name.endsWith(e.toLowerCase()));
    if (!extOk) throw new Error('UNSUPPORTED_FORMAT: Choose a valid ' + tool.formats + ' file.');
    // Light signature guard for office/zip inputs; text/dev accept any bytes (inspected, never executed).
    if (tool.id.startsWith('docx-') || tool.id.startsWith('doc-') || tool.id === 'sheet-inspect' || tool.id === 'xlsx-to-csv') {
      const bytes = new Uint8Array(await file.slice(0, 4).arrayBuffer());
      if (!(bytes[0] === 0x50 && bytes[1] === 0x4b)) throw new Error('UNSUPPORTED_FORMAT: This does not look like a DOCX/XLSX (ZIP) file. Choose a valid ' + tool.formats + ' file.');
    }
    if (tool.id.startsWith('archive-')) {
      const bytes = new Uint8Array(await file.slice(0, 4).arrayBuffer());
      const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
      const isGzip = bytes[0] === 0x1f && bytes[1] === 0x8b;
      const looksTar = /\.tar$/i.test(name) || /\.tgz$/i.test(name) || /\.tar\.gz$/i.test(name);
      if (!(isZip || isGzip || looksTar)) throw new Error('UNSUPPORTED_FORMAT: Only .zip, .tar, .gz and .tgz are supported. 7z/RAR are intentionally not claimed.');
    }
    continue;
  }
  if (tool.id === 'image-svg-rasterizer') {
   // SVG is text, so it has no magic bytes. The root element can sit after a long XML prolog or comment.
   if (!/<svg[\s>]/i.test(await file.slice(0, 262144).text())) throw new Error('UNSUPPORTED_FORMAT: This does not look like an SVG file. Choose a valid SVG file.');
   continue;
  }
  const bytes = new Uint8Array(await file.slice(0, 512).arrayBuffer());
  const text = new TextDecoder('latin1').decode(bytes);
  const pdf = text.includes('%PDF-');
  const image = (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) || (bytes[0] === 137 && text.slice(1, 4) === 'PNG') || text.startsWith('GIF8') || (text.startsWith('RIFF') && text.slice(8, 12) === 'WEBP') || text.startsWith('BM') || (text.slice(4, 8) === 'ftyp' && /avif|avis/.test(text.slice(8, 32)));
  const media = text.startsWith('RIFF') || text.startsWith('ID3') || text.startsWith('fLaC') || text.startsWith('OggS') || text.slice(4, 8) === 'ftyp' || (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) || (bytes[0] === 255 && (bytes[1] & 224) === 224);
  // A tool may take a different kind of input than its category suggests (Image to PDF takes images).
  const extension = file.name.toLowerCase().match(/\.[a-z0-9]+$/)?.[0] ?? '';
  const imageInput = IMAGE_EXTENSIONS.includes(extension) && tool.acceptedExtensions.includes(extension);
  // Create GIF is an image tool that also takes a video.
  const videoInput = tool.category === 'image' && ['.mp4', '.webm'].includes(extension) && tool.acceptedExtensions.includes(extension);
  const kind = imageInput ? 'image' : videoInput ? 'media' : tool.category === 'pdf' ? (tool.acceptedExtensions.includes('.pdf') ? 'pdf' : 'image') : tool.category === 'image' ? 'image' : 'media';
  if (!(kind === 'pdf' ? pdf : kind === 'image' ? image : media)) throw new Error('UNSUPPORTED_FORMAT: The file signature does not match a supported format. Choose a valid ' + tool.formats + ' file.');
 }
}
