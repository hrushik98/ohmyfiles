import fs from 'fs';

const registry = JSON.parse(fs.readFileSync('src/tools/registry.json', 'utf8'));
registry.push({
    "id": "pdf-ocr",
    "slug": "pdf/ocr",
    "category": "pdf",
    "name": "OCR PDF",
    "shortDescription": "Make text in images searchable.",
    "longDescription": "Extract text from your document locally and create a searchable PDF. The language model is downloaded to your device once.",
    "acceptedMimeTypes": ["application/pdf", "image/jpeg", "image/png", "image/webp"],
    "acceptedExtensions": [".pdf", ".jpg", ".jpeg", ".png", ".webp"],
    "supportsMultipleFiles": false,
    "outputMimeTypes": ["application/pdf"],
    "outputExtensions": [".pdf"],
    "engine": "tesseract",
    "workerRequired": true,
    "offlineSupported": true,
    "relatedTools": ["pdf-to-jpg"],
    "formats": "PDF, JPG, PNG",
    "instructions": ["Choose an image or PDF.", "Select the language.", "Wait for local processing and save the searchable document."],
    "faqs": [["Is my document uploaded?", "No. The OCR engine runs inside your browser."]]
});
fs.writeFileSync('src/tools/registry.json', JSON.stringify(registry, null, 2));
