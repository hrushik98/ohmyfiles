import fs from 'fs';
const registry = JSON.parse(fs.readFileSync('src/tools/registry.json', 'utf8'));

registry.push({
    "id": "pdf-protect",
    "slug": "pdf/protect",
    "category": "pdf",
    "name": "Protect PDF",
    "shortDescription": "Add a password to secure your document.",
    "longDescription": "Encrypt your PDF with a password entirely in your browser. The file is never uploaded.",
    "acceptedMimeTypes": ["application/pdf"],
    "acceptedExtensions": [".pdf"],
    "supportsMultipleFiles": false,
    "outputMimeTypes": ["application/pdf"],
    "outputExtensions": [".pdf"],
    "engine": "qpdf",
    "workerRequired": true,
    "offlineSupported": true,
    "relatedTools": ["pdf-unlock", "pdf-compress"],
    "formats": "PDF",
    "instructions": ["Choose a PDF file.", "Enter a strong password.", "Save the protected document."],
    "faqs": [["Is my password safe?", "Yes. The encryption happens locally and the password is never transmitted."]]
});

registry.push({
    "id": "pdf-unlock",
    "slug": "pdf/unlock",
    "category": "pdf",
    "name": "Unlock PDF",
    "shortDescription": "Remove password protection from a PDF.",
    "longDescription": "Decrypt a PDF locally in your browser. You must know the password to remove it.",
    "acceptedMimeTypes": ["application/pdf"],
    "acceptedExtensions": [".pdf"],
    "supportsMultipleFiles": false,
    "outputMimeTypes": ["application/pdf"],
    "outputExtensions": [".pdf"],
    "engine": "qpdf",
    "workerRequired": true,
    "offlineSupported": true,
    "relatedTools": ["pdf-protect", "pdf-compress"],
    "formats": "PDF",
    "instructions": ["Choose a protected PDF.", "Enter the password to unlock it.", "Save the unprotected document."],
    "faqs": [["Can you unlock it if I forgot the password?", "No. The file is encrypted and requires the original password."]]
});

registry.push({
    "id": "pdf-compress",
    "slug": "pdf/compress",
    "category": "pdf",
    "name": "Compress PDF",
    "shortDescription": "Reduce PDF file size by compressing structure and data.",
    "longDescription": "Optimize PDF structure and compress streams locally. This may not reduce the size of documents that are already heavily compressed or mostly made of images.",
    "acceptedMimeTypes": ["application/pdf"],
    "acceptedExtensions": [".pdf"],
    "supportsMultipleFiles": false,
    "outputMimeTypes": ["application/pdf"],
    "outputExtensions": [".pdf"],
    "engine": "qpdf",
    "workerRequired": true,
    "offlineSupported": true,
    "relatedTools": ["pdf-protect", "pdf-to-jpg"],
    "formats": "PDF",
    "instructions": ["Choose a PDF.", "Select a compression level.", "Compare the sizes and download the optimized PDF."],
    "faqs": [["Why did my file get larger?", "Some already-compressed PDFs may grow slightly during structural optimization. We will show you the exact size before you download."]]
});

fs.writeFileSync('src/tools/registry.json', JSON.stringify(registry, null, 2));
console.log('Added tools to registry');
