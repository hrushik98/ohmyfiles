// Works out what a file really is from its first bytes, and compares that with its extension.
import { looksLikeTar } from './archive';

export interface FileType { label: string; mime: string; extensions: string[]; }
const type = (label: string, mime: string, ...extensions: string[]): FileType => ({ label, mime, extensions });

const ascii = (bytes: Uint8Array, start: number, length: number) => String.fromCharCode(...bytes.subarray(start, start + length));
const starts = (bytes: Uint8Array, magic: number[], offset = 0) => bytes.length >= offset + magic.length && magic.every((b, i) => bytes[offset + i] === b);

const ZIP = type('ZIP archive', 'application/zip', '.zip');
const TEXT_EXTENSIONS = ['.txt', '.text', '.log', '.md', '.markdown', '.csv', '.tsv', '.ini', '.cfg', '.conf', '.yml', '.yaml', '.toml', '.env', '.srt', '.vtt', '.sql', '.sh', '.bat', '.ps1', '.py', '.js', '.mjs', '.ts', '.tsx', '.jsx', '.css', '.c', '.h', '.cpp', '.java', '.go', '.rs', '.rb', '.php', '.tex', '.rst', '.properties', '.gitignore', '.diff', '.patch'];

/** Looks inside a ZIP for the parts that make it an Office document, an EPUB, an APK and so on. */
function zipFlavor(bytes: Uint8Array): FileType {
  // File names are stored as plain bytes in the ZIP, so a scan is enough: no unpacking needed.
  const text = bytes.length > 4_000_000 ? new TextDecoder('latin1').decode(bytes.subarray(0, 2_000_000)) + new TextDecoder('latin1').decode(bytes.subarray(bytes.length - 2_000_000)) : new TextDecoder('latin1').decode(bytes);
  const has = (needle: string) => text.includes(needle);
  if (has('[Content_Types].xml')) {
    if (has('word/document')) return type('Word document (DOCX)', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.docx', '.docm', '.dotx');
    if (has('xl/workbook')) return type('Excel workbook (XLSX)', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.xlsx', '.xlsm', '.xltx');
    if (has('ppt/presentation')) return type('PowerPoint presentation (PPTX)', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', '.pptx', '.pptm', '.ppsx');
    return type('Office Open XML package (ZIP based)', 'application/zip', '.zip', '.docx', '.xlsx', '.pptx', '.vsdx', '.xps');
  }
  if (has('mimetypeapplication/epub+zip')) return type('EPUB e-book (ZIP based)', 'application/epub+zip', '.epub');
  if (has('mimetypeapplication/vnd.oasis.opendocument.text')) return type('OpenDocument text (ZIP based)', 'application/vnd.oasis.opendocument.text', '.odt');
  if (has('mimetypeapplication/vnd.oasis.opendocument.spreadsheet')) return type('OpenDocument spreadsheet (ZIP based)', 'application/vnd.oasis.opendocument.spreadsheet', '.ods');
  if (has('mimetypeapplication/vnd.oasis.opendocument.presentation')) return type('OpenDocument presentation (ZIP based)', 'application/vnd.oasis.opendocument.presentation', '.odp');
  if (has('AndroidManifest.xml') && has('classes.dex')) return type('Android app package (APK, ZIP based)', 'application/vnd.android.package-archive', '.apk');
  if (has('META-INF/MANIFEST.MF')) return type('Java archive (JAR, ZIP based)', 'application/java-archive', '.jar', '.war', '.ear');
  return ZIP;
}

function binaryType(b: Uint8Array): FileType | null {
  if (starts(b, [0x25, 0x50, 0x44, 0x46, 0x2d])) return type('PDF document', 'application/pdf', '.pdf');
  if (starts(b, [0x50, 0x4b, 0x03, 0x04]) || starts(b, [0x50, 0x4b, 0x05, 0x06]) || starts(b, [0x50, 0x4b, 0x07, 0x08])) return zipFlavor(b);
  if (starts(b, [0xff, 0xd8, 0xff])) return type('JPEG image', 'image/jpeg', '.jpg', '.jpeg', '.jfif');
  if (starts(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return type('PNG image', 'image/png', '.png', '.apng');
  if (starts(b, [0x47, 0x49, 0x46, 0x38])) return type('GIF image', 'image/gif', '.gif');
  if (starts(b, [0x52, 0x49, 0x46, 0x46]) && b.length >= 12) {
    const kind = ascii(b, 8, 4);
    if (kind === 'WEBP') return type('WebP image', 'image/webp', '.webp');
    if (kind === 'WAVE') return type('WAV audio', 'audio/wav', '.wav');
    if (kind === 'AVI ') return type('AVI video', 'video/x-msvideo', '.avi');
    return type('RIFF container', 'application/octet-stream', '.riff', '.wav', '.avi', '.webp');
  }
  if (b.length >= 12 && ascii(b, 4, 4) === 'ftyp') {
    const brand = ascii(b, 8, 4);
    if (/^(avif|avis)$/.test(brand)) return type('AVIF image', 'image/avif', '.avif');
    if (/^(heic|heix|hevc|mif1|msf1)$/.test(brand)) return type('HEIC image', 'image/heic', '.heic', '.heif');
    if (/^M4A /.test(brand)) return type('M4A audio (MPEG-4)', 'audio/mp4', '.m4a', '.mp4');
    if (/^qt {2}$/.test(brand)) return type('QuickTime video', 'video/quicktime', '.mov', '.qt');
    if (/^3g/.test(brand)) return type('3GP video', 'video/3gpp', '.3gp', '.3g2');
    return type('MP4 video (MPEG-4)', 'video/mp4', '.mp4', '.m4v', '.m4a', '.mov');
  }
  if (starts(b, [0x1a, 0x45, 0xdf, 0xa3])) {
    const head = new TextDecoder('latin1').decode(b.subarray(0, 64));
    return head.includes('webm') ? type('WebM video', 'video/webm', '.webm') : type('Matroska video', 'video/x-matroska', '.mkv', '.mka', '.webm');
  }
  if (starts(b, [0x4f, 0x67, 0x67, 0x53])) return type('Ogg audio or video', 'audio/ogg', '.ogg', '.oga', '.ogv', '.opus');
  if (starts(b, [0x66, 0x4c, 0x61, 0x43])) return type('FLAC audio', 'audio/flac', '.flac');
  if (starts(b, [0x49, 0x44, 0x33])) return type('MP3 audio', 'audio/mpeg', '.mp3');
  if (b.length >= 2 && b[0] === 0xff && (b[1] & 0xe0) === 0xe0 && (b[1] & 0x06) !== 0 && (b[1] & 0x18) !== 0x08) return (b[1] & 0x06) === 0x02 ? type('MP3 audio', 'audio/mpeg', '.mp3') : type('MPEG or AAC audio', 'audio/mpeg', '.mp3', '.mp2', '.aac');
  if (starts(b, [0x42, 0x4d]) && b.length >= 14 && b[6] === 0 && b[7] === 0 && b[8] === 0 && b[9] === 0) return type('BMP image', 'image/bmp', '.bmp', '.dib');
  if (starts(b, [0x49, 0x49, 0x2a, 0x00]) || starts(b, [0x4d, 0x4d, 0x00, 0x2a])) return type('TIFF image', 'image/tiff', '.tif', '.tiff', '.dng', '.nef', '.cr2', '.arw');
  if (starts(b, [0x00, 0x00, 0x01, 0x00]) && b.length >= 6 && b[4] > 0 && b[5] === 0) return type('Windows icon', 'image/x-icon', '.ico');
  if (starts(b, [0x38, 0x42, 0x50, 0x53])) return type('Photoshop document', 'image/vnd.adobe.photoshop', '.psd');
  if (starts(b, [0x1f, 0x8b])) return type('GZIP compressed file', 'application/gzip', '.gz', '.tgz', '.gzip', '.svgz');
  if (starts(b, [0x42, 0x5a, 0x68])) return type('BZIP2 compressed file', 'application/x-bzip2', '.bz2', '.tbz2');
  if (starts(b, [0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00])) return type('XZ compressed file', 'application/x-xz', '.xz', '.txz');
  if (starts(b, [0x28, 0xb5, 0x2f, 0xfd])) return type('Zstandard compressed file', 'application/zstd', '.zst');
  if (starts(b, [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c])) return type('7z archive', 'application/x-7z-compressed', '.7z');
  if (starts(b, [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07])) return type('RAR archive', 'application/vnd.rar', '.rar');
  if (starts(b, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return type('Legacy Microsoft Office file (DOC, XLS, PPT, MSI)', 'application/x-ole-storage', '.doc', '.xls', '.ppt', '.msi', '.msg', '.dot', '.xlt');
  if (starts(b, [0x4d, 0x5a])) return type('Windows program (EXE or DLL)', 'application/vnd.microsoft.portable-executable', '.exe', '.dll', '.sys', '.scr', '.com');
  if (starts(b, [0x7f, 0x45, 0x4c, 0x46])) return type('Linux program (ELF)', 'application/x-elf', '.elf', '.so', '.bin', '.o', '');
  if (starts(b, [0xcf, 0xfa, 0xed, 0xfe]) || starts(b, [0xce, 0xfa, 0xed, 0xfe]) || starts(b, [0xca, 0xfe, 0xba, 0xbe])) return type('macOS program (Mach-O) or Java class', 'application/octet-stream', '.dylib', '.class', '.o', '');
  if (starts(b, [0x00, 0x61, 0x73, 0x6d])) return type('WebAssembly module', 'application/wasm', '.wasm');
  if (b.length >= 16 && ascii(b, 0, 15) === 'SQLite format 3') return type('SQLite database', 'application/vnd.sqlite3', '.sqlite', '.sqlite3', '.db');
  if (starts(b, [0x77, 0x4f, 0x46, 0x46])) return type('WOFF font', 'font/woff', '.woff');
  if (starts(b, [0x77, 0x4f, 0x46, 0x32])) return type('WOFF2 font', 'font/woff2', '.woff2');
  if (starts(b, [0x00, 0x01, 0x00, 0x00, 0x00]) || starts(b, [0x4f, 0x54, 0x54, 0x4f])) return type('TrueType or OpenType font', 'font/ttf', '.ttf', '.otf');
  if (starts(b, [0x25, 0x21, 0x50, 0x53])) return type('PostScript', 'application/postscript', '.ps', '.eps', '.ai');
  if (starts(b, [0x7b, 0x5c, 0x72, 0x74, 0x66])) return type('Rich Text Format document', 'application/rtf', '.rtf');
  if (looksLikeTar(b)) return type('TAR archive', 'application/x-tar', '.tar');
  return null;
}

function textType(bytes: Uint8Array, size: number): FileType | null {
  const sample = bytes.subarray(0, 65536);
  let body = sample; let encoding = 'UTF-8';
  if (starts(sample, [0xff, 0xfe]) || starts(sample, [0xfe, 0xff])) encoding = starts(sample, [0xff, 0xfe]) ? 'utf-16le' : 'utf-16be';
  else if (starts(sample, [0xef, 0xbb, 0xbf])) body = sample.subarray(3);
  let text: string;
  try {
    // A multi-byte character may be cut at the end of the sample, so allow a few trailing bytes to be dropped.
    text = encoding === 'UTF-8' ? new TextDecoder('utf-8', { fatal: true }).decode(body, { stream: bytes.length > sample.length }) : new TextDecoder(encoding).decode(body);
  } catch { return null; }
  // Control characters other than tab, line breaks and form feed do not appear in text files.
  if (/[\u0000-\u0008\u000E-\u001A\u001C-\u001F]/.test(text)) return null;
  const start = text.trimStart().slice(0, 2000);
  const label = (name: string) => `${name}${encoding === 'UTF-8' ? '' : ' (UTF-16)'}`;
  if (/^<\?xml/i.test(start) || /^<svg[\s>]/i.test(start)) {
    if (/<svg[\s>]/i.test(start)) return type(label('SVG image (XML text)'), 'image/svg+xml', '.svg');
    return type(label('XML text'), 'application/xml', '.xml', '.svg', '.xhtml', '.rss', '.atom', '.plist', '.gpx', '.kml', '.xsd', '.xsl');
  }
  if (/^<!doctype html/i.test(start) || /^<html[\s>]/i.test(start)) return type(label('HTML page'), 'text/html', '.html', '.htm', '.xhtml');
  if (/^[[{]/.test(start) && size <= 20 * 1024 * 1024) {
    try { JSON.parse(new TextDecoder(encoding).decode(encoding === 'UTF-8' && starts(bytes, [0xef, 0xbb, 0xbf]) ? bytes.subarray(3) : bytes)); return type(label('JSON text'), 'application/json', '.json', '.geojson', '.map', '.webmanifest', '.ipynb'); } catch { /* not JSON, plain text then */ }
  }
  if (/^#!/.test(start)) return type(label('Script (plain text)'), 'text/plain', '.sh', '.bash', '.py', '.pl', '.rb', '.js', '.mjs', '');
  return type(label('Plain text'), 'text/plain', ...TEXT_EXTENSIONS, '');
}

export function inspectSignature(bytes: Uint8Array, fileName: string, size: number) {
  const dot = fileName.lastIndexOf('.');
  const extension = dot > 0 ? fileName.slice(dot).toLowerCase() : '';
  const binary = binaryType(bytes);
  const detected = binary ?? textType(bytes, size);
  const head = bytes.subarray(0, 16);
  const hex = Array.from(head, b => b.toString(16).padStart(2, '0')).join(' ');
  let matches: boolean | null = null;
  let verdict: string;
  if (!detected) {
    verdict = `UNKNOWN: the first bytes do not match any format this tool knows. ${extension ? `The ${extension} extension could not be confirmed.` : 'The file has no extension either.'}`;
  } else if (!extension) {
    verdict = `NO EXTENSION: the content is ${detected.label}.${detected.extensions.filter(Boolean).length ? ` A fitting extension would be ${detected.extensions.filter(Boolean)[0]}.` : ''}`;
  } else if (detected.extensions.includes(extension) || (!binary && detected.mime === 'text/plain' && !KNOWN_BINARY_EXTENSIONS.has(extension))) {
    matches = true;
    verdict = `MATCH: the content is ${detected.label}, which fits the ${extension} extension.`;
  } else {
    matches = false;
    verdict = `MISMATCH: the name ends in ${extension}, but the content is ${detected.label}.${detected.extensions.filter(Boolean).length ? ` The usual extension for that is ${detected.extensions.filter(Boolean)[0]}.` : ''}`;
  }
  return {
    file: fileName,
    size,
    extension: extension || '(none)',
    detected: detected ? [{ label: detected.label, mimeType: detected.mime, expectedExtensions: detected.extensions.filter(Boolean) }] : [],
    extensionMatches: matches,
    verdict,
    firstBytesHex: hex,
    note: 'Decided from the content of the file, on this device. The file was read, never run.',
  };
}

const KNOWN_BINARY_EXTENSIONS = new Set(['.pdf', '.zip', '.docx', '.xlsx', '.pptx', '.doc', '.xls', '.ppt', '.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.tif', '.tiff', '.ico', '.avif', '.heic', '.psd', '.mp3', '.wav', '.flac', '.ogg', '.m4a', '.aac', '.mp4', '.mov', '.mkv', '.webm', '.avi', '.gz', '.tgz', '.bz2', '.xz', '.7z', '.rar', '.tar', '.exe', '.dll', '.wasm', '.sqlite', '.db', '.woff', '.woff2', '.ttf', '.otf', '.epub', '.apk', '.jar', '.svg', '.json', '.xml', '.html', '.htm', '.rtf']);
