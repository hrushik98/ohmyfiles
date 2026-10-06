import fs from 'fs';

const registry = JSON.parse(fs.readFileSync('src/tools/registry.json', 'utf-8'));

const newTools = [
  {
    id: "image-blur-pixelate",
    slug: "image/blur-pixelate",
    category: "image",
    name: "Blur and Pixelate",
    shortDescription: "Obscure sensitive regions in an image.",
    longDescription: "Apply blur or pixelation to specific rectangular areas. Works entirely offline.",
    acceptedMimeTypes: ["image/jpeg", "image/png", "image/webp", "image/avif", "image/bmp"],
    acceptedExtensions: [".jpg", ".jpeg", ".png", ".webp", ".avif", ".bmp"]
  },
  {
    id: "image-borders",
    slug: "image/borders",
    category: "image",
    name: "Borders & Rounded Corners",
    shortDescription: "Add borders or rounded corners.",
    longDescription: "Customize the border color, width, and corner radius of your image.",
    acceptedMimeTypes: ["image/jpeg", "image/png", "image/webp", "image/avif", "image/bmp"],
    acceptedExtensions: [".jpg", ".jpeg", ".png", ".webp", ".avif", ".bmp"]
  },
  {
    id: "image-collage",
    slug: "image/collage",
    category: "image",
    name: "Image Collage",
    shortDescription: "Combine multiple images into a grid.",
    longDescription: "Create a grid layout with customized padding and gaps without leaving your browser.",
    acceptedMimeTypes: ["image/jpeg", "image/png", "image/webp", "image/avif", "image/bmp"],
    acceptedExtensions: [".jpg", ".jpeg", ".png", ".webp", ".avif", ".bmp"]
  },
  {
    id: "image-sprite-sheet",
    slug: "image/sprite-sheet",
    category: "image",
    name: "Sprite Sheet Generator",
    shortDescription: "Create sprite sheets for games.",
    longDescription: "Merge frames into a sprite sheet with customizable columns and gaps.",
    acceptedMimeTypes: ["image/jpeg", "image/png", "image/webp", "image/avif", "image/bmp"],
    acceptedExtensions: [".jpg", ".jpeg", ".png", ".webp", ".avif", ".bmp"]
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
