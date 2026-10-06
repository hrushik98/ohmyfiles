import fs from 'fs';

const registry = JSON.parse(fs.readFileSync('src/tools/registry.json', 'utf-8'));

const newTools = [
  {
    id: "pdf-annotate",
    slug: "pdf/add-text-images",
    category: "pdf",
    name: "Add Text/Images to PDF",
    shortDescription: "Insert custom text and images into your PDF.",
    longDescription: "Place custom text labels or image stamps anywhere on your PDF pages completely offline.",
    acceptedMimeTypes: ["application/pdf"],
    acceptedExtensions: [".pdf"]
  },
  {
    id: "pdf-headers-footers",
    slug: "pdf/headers-footers",
    category: "pdf",
    name: "Headers and Footers",
    shortDescription: "Add headers and footers to your PDF pages.",
    longDescription: "Apply consistent headers and footers across your entire PDF document, perfectly aligned and localized.",
    acceptedMimeTypes: ["application/pdf"],
    acceptedExtensions: [".pdf"]
  },
  {
    id: "pdf-export-options",
    slug: "pdf/export-options",
    category: "pdf",
    name: "PDF Export Options",
    shortDescription: "Export PDF to specific standards.",
    longDescription: "Export your PDF as flattened, grayscale, or specific standards to ensure compatibility.",
    acceptedMimeTypes: ["application/pdf"],
    acceptedExtensions: [".pdf"]
  }
];

const existingIds = registry.map(t => t.id);
for (const tool of newTools) {
  if (!existingIds.includes(tool.id)) {
    registry.push(tool);
  }
}

fs.writeFileSync('src/tools/registry.json', JSON.stringify(registry, null, 2), 'utf-8');
console.log("Updated registry.json");
