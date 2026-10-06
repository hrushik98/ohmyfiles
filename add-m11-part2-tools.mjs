import fs from 'fs';

const registry = JSON.parse(fs.readFileSync('src/tools/registry.json', 'utf-8'));

const newTools = [
  {
    id: "image-palette",
    slug: "image/palette",
    category: "image",
    name: "Palette Extraction",
    shortDescription: "Extract color palettes from images.",
    longDescription: "Analyze an image to extract its dominant color palette completely offline.",
    acceptedMimeTypes: ["image/jpeg", "image/png", "image/webp", "image/avif", "image/bmp"],
    acceptedExtensions: [".jpg", ".jpeg", ".png", ".webp", ".avif", ".bmp"]
  },
  {
    id: "image-svg-rasterizer",
    slug: "image/svg-rasterizer",
    category: "image",
    name: "SVG Rasterizer",
    shortDescription: "Convert SVG to PNG or JPG.",
    longDescription: "Rasterize vector SVG files into standard image formats at any resolution.",
    acceptedMimeTypes: ["image/svg+xml"],
    acceptedExtensions: [".svg"]
  },
  {
    id: "media-gif-extract",
    slug: "image/gif-extract",
    category: "image",
    name: "Extract GIF Frames",
    shortDescription: "Extract individual frames from a GIF.",
    longDescription: "Split an animated GIF into its constituent image frames.",
    acceptedMimeTypes: ["image/gif"],
    acceptedExtensions: [".gif"]
  },
  {
    id: "media-create-gif",
    slug: "image/create-gif",
    category: "image",
    name: "Create GIF",
    shortDescription: "Create a GIF from images or video.",
    longDescription: "Combine multiple images or convert a video into an animated GIF.",
    acceptedMimeTypes: ["image/jpeg", "image/png", "image/webp", "video/mp4", "video/webm"],
    acceptedExtensions: [".jpg", ".jpeg", ".png", ".webp", ".mp4", ".webm"]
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
