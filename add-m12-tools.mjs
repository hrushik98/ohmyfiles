import fs from 'fs';

const registry = JSON.parse(fs.readFileSync('src/tools/registry.json', 'utf-8'));

const newTools = [
  {
    id: "audio-pitch",
    slug: "audio/pitch",
    category: "audio",
    name: "Change Pitch",
    shortDescription: "Adjust audio pitch.",
    longDescription: "Change the pitch of your audio without affecting speed.",
    acceptedMimeTypes: ["audio/*"],
    acceptedExtensions: [".mp3", ".wav", ".m4a", ".ogg", ".aac", ".flac"]
  },
  {
    id: "audio-reverse",
    slug: "audio/reverse",
    category: "audio",
    name: "Reverse Audio",
    shortDescription: "Play audio backwards.",
    longDescription: "Reverse your audio files locally.",
    acceptedMimeTypes: ["audio/*"],
    acceptedExtensions: [".mp3", ".wav", ".m4a", ".ogg", ".aac", ".flac"]
  },
  {
    id: "video-merge",
    slug: "video/merge",
    category: "video",
    name: "Merge Videos",
    shortDescription: "Combine multiple videos.",
    longDescription: "Join multiple video clips into one seamlessly.",
    acceptedMimeTypes: ["video/*"],
    acceptedExtensions: [".mp4", ".mov", ".webm", ".mkv", ".avi"]
  },
  {
    id: "video-loop",
    slug: "video/loop",
    category: "video",
    name: "Loop Video",
    shortDescription: "Repeat a video multiple times.",
    longDescription: "Loop a short clip to create a longer video.",
    acceptedMimeTypes: ["video/*"],
    acceptedExtensions: [".mp4", ".mov", ".webm", ".mkv", ".avi"]
  },
  {
    id: "video-reverse",
    slug: "video/reverse",
    category: "video",
    name: "Reverse Video",
    shortDescription: "Play video backwards.",
    longDescription: "Reverse the video and audio tracks.",
    acceptedMimeTypes: ["video/*"],
    acceptedExtensions: [".mp4", ".mov", ".webm", ".mkv", ".avi"]
  },
  {
    id: "video-metadata",
    slug: "video/metadata",
    category: "video",
    name: "Video Metadata",
    shortDescription: "View and strip video metadata.",
    longDescription: "Analyze video streams, duration, codecs and easily strip tracking metadata.",
    acceptedMimeTypes: ["video/*"],
    acceptedExtensions: [".mp4", ".mov", ".webm", ".mkv", ".avi"]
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
