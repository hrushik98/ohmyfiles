import fs from 'fs';

const registry = JSON.parse(fs.readFileSync('src/tools/registry.json', 'utf8'));

registry.push({
    "id": "video-convert",
    "slug": "video/convert",
    "category": "video",
    "name": "Convert Video",
    "shortDescription": "Change video formats.",
    "longDescription": "Convert videos to MP4 or WebM. Supports fast remuxing (copying streams without re-encoding) when the output container supports the input codecs.",
    "acceptedMimeTypes": ["video/mp4", "video/webm", "video/quicktime", "video/x-matroska", "video/x-msvideo"],
    "acceptedExtensions": [".mp4", ".webm", ".mov", ".mkv", ".avi", ".m4v"],
    "supportsMultipleFiles": false,
    "outputMimeTypes": ["video/mp4", "video/webm"],
    "outputExtensions": [".mp4", ".webm"],
    "engine": "webcodecs",
    "workerRequired": true,
    "offlineSupported": true,
    "relatedTools": ["video-compress", "video-trim"],
    "formats": "MP4, WebM",
    "instructions": ["Select a video file.", "Choose the output format and whether to attempt fast remuxing.", "Save the converted video."],
    "faqs": [["What is remuxing?", "It changes the file container (like MKV to MP4) without altering the video quality, making it much faster."]]
});

registry.push({
    "id": "video-trim",
    "slug": "video/trim",
    "category": "video",
    "name": "Trim Video",
    "shortDescription": "Cut out the parts you want.",
    "longDescription": "Select a start and end time to trim your video. Use fast mode to cut at keyframes without losing quality, or accurate mode for frame-perfect cuts.",
    "acceptedMimeTypes": ["video/mp4", "video/webm", "video/quicktime", "video/x-matroska", "video/x-msvideo"],
    "acceptedExtensions": [".mp4", ".webm", ".mov", ".mkv", ".avi", ".m4v"],
    "supportsMultipleFiles": false,
    "outputMimeTypes": ["video/mp4", "video/webm"],
    "outputExtensions": [".mp4", ".webm"],
    "engine": "webcodecs",
    "workerRequired": true,
    "offlineSupported": true,
    "relatedTools": ["video-compress", "video-convert"],
    "formats": "MP4, WebM",
    "instructions": ["Select a video file.", "Set the start and end times.", "Choose fast or accurate mode, then trim."],
    "faqs": [["Why is fast mode not perfectly accurate?", "It cuts at the nearest keyframe, which might be a few seconds off depending on the video."]]
});

fs.writeFileSync('src/tools/registry.json', JSON.stringify(registry, null, 2));
console.log('Patched registry with video tools');
