import fs from 'fs';

const registry = JSON.parse(fs.readFileSync('src/tools/registry.json', 'utf8'));

registry.push({
    "id": "video-mix-audio",
    "slug": "video/mix-audio",
    "category": "video",
    "name": "Add Audio to Video",
    "shortDescription": "Replace or mix audio tracks.",
    "longDescription": "Add an audio track to a video. You can replace the original audio entirely or mix them together.",
    "acceptedMimeTypes": ["video/mp4", "video/webm", "video/quicktime", "audio/mpeg", "audio/wav", "audio/mp4", "audio/flac", "audio/ogg", "audio/webm", "audio/aac"],
    "acceptedExtensions": [".mp4", ".webm", ".mov", ".mkv", ".avi", ".m4v", ".mp3", ".wav", ".m4a", ".aac", ".flac", ".ogg", ".opus"],
    "supportsMultipleFiles": true,
    "outputMimeTypes": ["video/mp4", "video/webm"],
    "outputExtensions": [".mp4", ".webm"],
    "engine": "webcodecs",
    "workerRequired": true,
    "offlineSupported": true,
    "relatedTools": ["video-convert", "video-extract-audio"],
    "formats": "MP4, WebM",
    "instructions": ["Select one video file and one audio file.", "Choose to replace the video's audio or mix them.", "Save the result."],
    "faqs": [["How do I ensure they sync?", "The audio starts at the beginning of the video."]]
});

fs.writeFileSync('src/tools/registry.json', JSON.stringify(registry, null, 2));
console.log('Added video-mix-audio');
