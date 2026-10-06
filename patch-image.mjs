import fs from 'fs';

const registry = JSON.parse(fs.readFileSync('src/tools/registry.json', 'utf8'));

// Update accepted extensions and mimetypes for image tools to include AVIF, HEIC, TIFF
for (const tool of registry) {
  if (tool.category === 'image') {
    if (!tool.acceptedExtensions.includes('.avif')) tool.acceptedExtensions.push('.avif');
    if (!tool.acceptedExtensions.includes('.heic')) tool.acceptedExtensions.push('.heic', '.heif');
    if (!tool.acceptedExtensions.includes('.tiff')) tool.acceptedExtensions.push('.tiff', '.tif');
    
    if (!tool.acceptedMimeTypes.includes('image/heic')) tool.acceptedMimeTypes.push('image/heic', 'image/heif');
    if (!tool.acceptedMimeTypes.includes('image/tiff')) tool.acceptedMimeTypes.push('image/tiff');
    
    if (tool.id !== 'image-metadata') {
      if (!tool.outputExtensions.includes('.avif')) tool.outputExtensions.push('.avif');
      if (!tool.outputMimeTypes.includes('image/avif')) tool.outputMimeTypes.push('image/avif');
    }
  }
}

registry.push({
    "id": "image-batch",
    "slug": "image/batch",
    "category": "image",
    "name": "Batch Processor",
    "shortDescription": "Resize, convert and compress multiple images at once.",
    "longDescription": "Apply a combination of resize, format conversion, metadata removal and compression to a batch of images locally in one step.",
    "acceptedMimeTypes": ["image/jpeg", "image/png", "image/webp", "image/avif", "image/bmp", "image/gif", "image/heic", "image/heif", "image/tiff"],
    "acceptedExtensions": [".jpg", ".jpeg", ".png", ".webp", ".avif", ".bmp", ".gif", ".heic", ".heif", ".tiff", ".tif"],
    "supportsMultipleFiles": true,
    "outputMimeTypes": ["image/jpeg", "image/png", "image/webp", "image/avif"],
    "outputExtensions": [".jpg", ".png", ".webp", ".avif"],
    "engine": "image-codec",
    "workerRequired": true,
    "offlineSupported": true,
    "relatedTools": ["image-compress", "image-convert", "image-resize"],
    "formats": "JPG, PNG, WebP, AVIF",
    "instructions": ["Select multiple images.", "Configure your batch processing settings.", "Download individual files or save as a ZIP archive."],
    "faqs": [["Are failures retried?", "You can retry any failed images directly from the results panel."]]
});

fs.writeFileSync('src/tools/registry.json', JSON.stringify(registry, null, 2));
console.log('Patched registry with image-batch');
