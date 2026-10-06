import fs from 'fs';

const registry = JSON.parse(fs.readFileSync('src/tools/registry.json', 'utf8'));

registry.push({
    "id": "audio-merge",
    "slug": "audio/merge",
    "category": "audio",
    "name": "Merge Audio",
    "shortDescription": "Combine multiple tracks into one.",
    "longDescription": "Merge several audio files together. Optionally apply a crossfade between tracks for a smooth transition.",
    "acceptedMimeTypes": ["audio/mpeg", "audio/wav", "audio/mp4", "audio/flac", "audio/ogg", "audio/webm", "audio/aac"],
    "acceptedExtensions": [".mp3", ".wav", ".m4a", ".aac", ".flac", ".ogg", ".opus", ".webm"],
    "supportsMultipleFiles": true,
    "outputMimeTypes": ["audio/wav", "audio/mpeg", "audio/webm"],
    "outputExtensions": [".wav", ".mp3", ".webm"],
    "engine": "webcodecs",
    "workerRequired": true,
    "offlineSupported": true,
    "relatedTools": ["audio-trim", "audio-convert"],
    "formats": "MP3, WAV, M4A, AAC, FLAC, OGG, Opus",
    "instructions": ["Select multiple audio files.", "Reorder them as needed.", "Merge and save the combined track."],
    "faqs": [["Are my files uploaded?", "No. The merging is performed locally."]]
});

registry.push({
    "id": "audio-normalize",
    "slug": "audio/normalize",
    "category": "audio",
    "name": "Normalize Audio",
    "shortDescription": "Boost volume safely.",
    "longDescription": "Apply peak normalization to your audio with clipping protection to make quiet tracks louder without distortion.",
    "acceptedMimeTypes": ["audio/mpeg", "audio/wav", "audio/mp4", "audio/flac", "audio/ogg", "audio/webm", "audio/aac"],
    "acceptedExtensions": [".mp3", ".wav", ".m4a", ".aac", ".flac", ".ogg", ".opus", ".webm"],
    "supportsMultipleFiles": false,
    "outputMimeTypes": ["audio/wav", "audio/mpeg", "audio/webm"],
    "outputExtensions": [".wav", ".mp3", ".webm"],
    "engine": "webcodecs",
    "workerRequired": true,
    "offlineSupported": true,
    "relatedTools": ["audio-compress"],
    "formats": "MP3, WAV, M4A, AAC, FLAC, OGG, Opus",
    "instructions": ["Select an audio file.", "Choose the normalization level.", "Save the normalized file."],
    "faqs": [["Will this cause distortion?", "No, it uses clipping protection."]]
});

registry.push({
    "id": "audio-speed",
    "slug": "audio/speed",
    "category": "audio",
    "name": "Change Audio Speed",
    "shortDescription": "Speed up or slow down playback.",
    "longDescription": "Change the speed of an audio track. You can choose to preserve the original pitch or let it shift naturally.",
    "acceptedMimeTypes": ["audio/mpeg", "audio/wav", "audio/mp4", "audio/flac", "audio/ogg", "audio/webm", "audio/aac"],
    "acceptedExtensions": [".mp3", ".wav", ".m4a", ".aac", ".flac", ".ogg", ".opus", ".webm"],
    "supportsMultipleFiles": false,
    "outputMimeTypes": ["audio/wav", "audio/mpeg", "audio/webm"],
    "outputExtensions": [".wav", ".mp3", ".webm"],
    "engine": "webcodecs",
    "workerRequired": true,
    "offlineSupported": true,
    "relatedTools": ["audio-trim", "audio-convert"],
    "formats": "MP3, WAV, M4A, AAC, FLAC, OGG, Opus",
    "instructions": ["Select an audio file.", "Set the new speed.", "Save the modified file."],
    "faqs": [["What is pitch preservation?", "It keeps voices sounding normal instead of like chipmunks when sped up."]]
});

fs.writeFileSync('src/tools/registry.json', JSON.stringify(registry, null, 2));
console.log('Patched registry with audio tools');
