---
{
  "title": "Extract Audio From Video to MP3 Without Uploading",
  "description": "Pull the sound out of an MP4, MOV or MKV and save it as MP3, WAV or Opus in your browser. Steps, bitrate advice and file sizes measured on real clips.",
  "date": "2026-12-11",
  "tag": "audio-video",
  "tools": ["video-extract-audio", "audio-convert", "audio-trim"],
  "faqs": [
    ["Which bitrate should I choose for the MP3?", "128 kbps is a sensible default for speech and casual listening. Choose 192 kbps for music. For voice only, 64 kbps in mono is clear and half the size again."],
    ["Does extracting the audio lose quality?", "Saving as WAV does not add any loss. Saving as MP3 or WebM re-encodes the sound, which loses a little. At 128 kbps and above most people will not hear it."],
    ["Can I get the original audio track without re-encoding it?", "Not with this tool. It saves WAV, MP3 or WebM (Opus), so the track is always decoded and written again. Choose WAV if you need an exact copy of the decoded sound."],
    ["Why does the page mention a compatibility engine for MP3?", "Browsers can decode MP3 but do not include an MP3 encoder. The page loads a local engine to write the MP3. It runs on your device and is kept for later use."],
    ["What happens if the video has no sound?", "The tool stops and says: This video has no audio track to extract. Nothing is saved."],
    ["Is the video uploaded?", "No. The video is read and the audio is written inside your browser. The file does not leave your device."]
  ],
  "related": ["transcribe-audio-to-text-offline", "compress-video-for-whatsapp-and-email"]
}
---

To turn a video into an MP3, open [Extract Audio From Video](/audio/extract-audio), choose the video, set "Output format" to "MP3 (compatibility engine)" and press "Extract Audio From Video".
The sound is pulled out on your own device and saved as a separate file.
A 35-second clip took under a second in my test and produced a 549.8 KB MP3.

## How to extract audio from a video

1. Open [Extract Audio From Video](/audio/extract-audio).
2. Choose a video.
   MP4, WebM, MOV, MKV and AVI files are accepted.
3. Under "Make it yours", set "Output format".
   The choices are "WAV (uncompressed)", "MP3 (compatibility engine)" and "WebM (Opus)".
   WAV is selected at first, so change it if you want an MP3.
4. For MP3 or WebM, set "Audio bitrate".
   It starts at 128 kbps.
5. Leave "Sample rate" and "Channels" on "Same as source" unless you have a reason to change them.
   Choosing "Mono" is useful for speech.
6. Keep "Use local compatibility engine if needed" ticked.
   MP3 output depends on it.
7. Press "Extract Audio From Video".
8. When "All done. All yours." appears, press "Download".
   The file is named after the video with "-extract-audio" added.

The original video is not changed.

## Which format to pick

The three output formats suit different jobs.

| Output format | What it is | Good for | Size of my 35-second test |
| --- | --- | --- | --- |
| MP3 at 128 kbps | Lossy, plays on everything | Sharing, podcasts, phones, car stereos | 549.8 KB |
| MP3 at 192 kbps | Lossy, higher quality | Music | 824.7 KB |
| MP3 at 64 kbps, mono | Lossy, small | Voice notes, lectures | 274.9 KB |
| WebM (Opus) at 128 kbps | Lossy, modern and efficient | Web use, browsers | 567.9 KB |
| WAV (uncompressed) | No compression at all | Editing, archiving, further processing | 6.4 MB |

The test input was a real 35.1-second vertical promo video with a voiceover and music, 5.2 MB, with stereo AAC sound at 48 kHz.
All sizes are the ones shown on the result page.
With "Same as source" the outputs stayed at 48 kHz stereo.

Notice the WAV.
The audio alone, uncompressed, is larger than the entire video it came from.
That is normal: WAV stores every sample, while the video held a compressed track.
Pick WAV only when you plan to edit the sound or feed it to another tool.

I also extracted the sound from a much larger file, a 30-second 1080p clip of 43.5 MB.
The MP3 at 128 kbps was 469.9 KB.
The size of the video does not matter, only the length of the audio and the bitrate you choose.

## How audio size works

Compressed audio size is bitrate multiplied by time.
Multiply the bitrate in kbps by the length in seconds and divide by 8 to get kilobytes.

At 128 kbps, 35.1 seconds comes to about 562 kilobytes.
The file I measured was 562,989 bytes, which the page shows as 549.8 KB because it counts 1024 bytes to a kilobyte.

This gives you a quick way to plan.
Halving the bitrate halves the file.
Switching from stereo to mono does not shrink an MP3 by itself, because the bitrate still sets the size, but it lets you use a lower bitrate without the sound falling apart.
That is why 64 kbps mono is a good choice for speech.

### Why MP3 is not a perfect copy

The sound in most videos is already compressed, usually as AAC.
Extracting to MP3 decodes that track and compresses it again with a different method.
Each lossy step removes a little more detail.

At 128 kbps and above this is hard to hear on a single pass.
It becomes a problem when the file is converted again and again, or when you choose a very low bitrate for music.
If you will edit the audio first, extract to WAV, do your editing, and make the MP3 at the end.

## If you already have an audio file

Sometimes the sound is not inside a video at all.
A phone voice memo is usually an M4A file, and some players and upload forms want MP3.

[Convert Audio](/audio/convert) handles that.
It accepts MP3, WAV, M4A, AAC, FLAC, OGG and Opus files and writes WAV, MP3 or WebM (Opus), with the same settings as the extract page.

Two conversions I ran:

- A 33.8-second mono voice memo in M4A, 547.9 KB, became a 529.8 KB MP3 at 128 kbps.
- The 6.4 MB WAV from the table above became an 824.7 KB MP3 at 192 kbps, the same size as extracting at 192 kbps directly.

The first one barely changed size.
Converting between two lossy formats at a similar bitrate does not save space, it only changes what can play the file.
Do it when you need compatibility, not when you need a smaller file.
For a smaller file, [Compress Audio](/audio/compress) is the better page.

## Keep only the part you need

A recording of a whole event is rarely what you want to share.
[Trim Audio](/audio/trim) saves one section of a recording.

1. Open [Trim Audio](/audio/trim) and choose the audio file.
2. A waveform appears under "Choose your moment." Adjust "Selection start" and "Selection end", or click the waveform to move the nearest edge of the selection.
3. For exact times, type them into "Start (seconds)" and "End (seconds)".
4. Choose the "Output format" and press "Trim Audio".

I trimmed the 549.8 KB MP3 from seconds 5 to 20.
The result was exactly 15.0 seconds long and 235.2 KB.

Trimming re-encodes the selection.
If you trim an MP3 and save as MP3, that is one more lossy step.
To avoid stacking losses, extract to WAV first, trim the WAV, and choose MP3 as the output of the trim.
That way the sound is compressed only once.

## What I checked, and what can go wrong

Every run above was done on ohmyfiles.com in Chrome on an Apple M4 laptop.
I opened each output with a media inspector to confirm the format, length and bitrate.

- **MP3 output used a local engine.**
  The result page showed "FFmpeg WASM" for MP3 and "Mediabunny + browser codecs" for WAV and WebM.
  The page says compatibility mode downloads about 32 MB the first time it is needed.
  After that it is stored on the device.
- **A video with no sound is refused.**
  A silent test video gave the message "This video has no audio track to extract." and no file.
- **Only the main track is extracted.**
  If a video carries several audio tracks, such as two languages, you get the primary one.
- **Protected videos will not work.**
  Streams with copy protection cannot be read by a browser tool.
  This is for your own files.
- **Very large videos are heavy.**
  The page notes that files over 128 MB need the browser's native codecs.
  A desktop browser copes better than a phone with long recordings.

## When to use something else

If you want the words rather than the sound, skip the MP3.
[Transcribe Audio](/audio/transcribe) accepts video files directly and writes text or subtitles on your device.

If the goal is to send a video that is too large, and the picture matters, read about how to [compress a video for WhatsApp and email](/blog/compress-video-for-whatsapp-and-email) instead.

If you need the untouched original audio stream, bit for bit, in its original format, a desktop media tool that can copy streams without re-encoding is the right choice.
This tool always decodes and writes the sound again.

For everything else, extracting in the browser is the quick path.
There is no upload, no account and no wait for a server, and it keeps working offline once the page and its engine are stored on your device.
