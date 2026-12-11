---
{
  "title": "Compress Video for WhatsApp and Email Without Uploading",
  "description": "Make a video small enough to send on WhatsApp or by email. What decides video size, settings that work, and real output sizes from a 43.5 MB test clip.",
  "date": "2026-12-11",
  "updated": "2026-12-11",
  "tag": "audio-video",
  "tools": ["video-compress", "video-trim"],
  "faqs": [
    ["What is the size limit for video on WhatsApp or email?", "It depends on the app, the provider and sometimes the account, and these limits change. Check the current help page of the service you are sending through, then aim a little under that number."],
    ["Is my video uploaded to a server to be compressed?", "No. The video is re-encoded by your own browser on your own device. Nothing is sent to OhMyFiles."],
    ["What does 720p mean for a portrait video?", "The Maximum resolution setting limits the short side of the picture. A portrait 1080 x 1920 clip set to 720p came out 720 x 1280 in my test, the upright version of the usual 1280 x 720. Clips that are already smaller are not enlarged."],
    ["Will the compressed video play on any phone?", "Choose MP4 (H.264) as the output format. It is the most widely supported choice for phones, messaging apps and email previews. WebM is not as widely supported in messaging apps."],
    ["Can I compress a long 4K video on my phone?", "It may run out of memory or take a long time. Long or 4K videos are better done in a desktop browser. Trimming the clip first also helps a lot."],
    ["Does compressing reduce quality?", "Yes, always a little, because detail is thrown away to save space. Play the result before you send it and keep the original file."]
  ],
  "related": ["extract-audio-from-video-to-mp3"]
}
---

To send a video on WhatsApp or by email, make it shorter, lower its resolution and lower its bitrate, in that order.
Open [Compress Video](/video/compress), keep the default of 720p at 2000 kbps, and a typical phone clip drops to a fraction of its size.
In my test a 30-second 1080p clip went from 43.5 MB to 7.3 MB with those defaults, and the file never left the computer.

## How to compress a video for sending

These steps use the real names on the page.

1. Open [Compress Video](/video/compress) and choose your video.
   MP4, WebM, MOV, MKV, AVI and M4V files are accepted.
2. Under "Make it yours", leave "Output format" on "MP4 (H.264)".
   This is the format messaging apps and mail apps handle best.
3. Set "Maximum resolution".
   The default is 720p.
   Pick 480p or 360p if the file must be very small.
4. Set "Video bitrate (kbps)".
   The default is 2000.
   Lower numbers mean smaller files and softer pictures.
5. Set "Audio bitrate".
   The default is 128 kbps.
   For speech, 96 or 64 kbps is enough.
6. Press "Compress Video".
   When "All done. All yours." appears, the page shows the original size, the output size and the reduction.
7. Press "Download", play the result once, then send it.

If the result is still too big, do not just keep lowering the bitrate.
Cut the length first with [Trim Video](/video/trim), which is covered below.

## What the limits are, and why you must check them

I am not going to print a size limit for WhatsApp, Gmail, Outlook or any other service here.
Those limits differ between services, between the app and the web version, and sometimes between accounts.
They also change without much notice.

Before you compress, look up the current limit on the help page of the service you are using.
Then aim for a file comfortably under it, because email encodes attachments for sending in a way that makes them larger than the file on your disk.

Two things are worth knowing whatever the number is.
Email is usually the strict one: attachment limits tend to be far lower than what messaging apps allow, so only short clips fit.
Messaging apps often compress video again on their side, so sending a carefully compressed file "as a document" (where the app offers that) keeps your quality.

## What decides the size of a video

A video file is, to a close approximation, bitrate multiplied by time.
Everything else changes size only by changing one of those two.

### Length

Twice as long is twice as large at the same settings.
This is why trimming is the most effective step.
Nobody loses quality when you cut ten seconds of pointing the camera at the floor.

### Bitrate

Bitrate is how many bits are spent on each second of video, written in kbps.
You can predict the output size before you run anything:

Add the video and audio bitrates, multiply by the length in seconds, and divide by 8 to get kilobytes.

With the defaults that is 2000 + 128 = 2128 kbps.
Over 30 seconds that comes to 7980 kilobytes.
My real output at those settings was 7.3 MB on the result page, a little under the estimate because the encoder did not need the full budget.

### Resolution

Resolution is the number of pixels in each frame.
It does not set the size on its own, but it decides how much bitrate a picture needs to look clean.
A 1080p frame has more than twice the pixels of a 720p frame, so at the same low bitrate the 1080p version looks blockier.
If you need a very small file, drop the resolution and the bitrate together.

### Codec

The codec is the method used to squeeze the frames.
Compress Video offers "MP4 (H.264)" and "WebM (VP9)".
In my test both landed close to each other at the same bitrate: 7.3 MB for MP4 and 7.6 MB for WebM at 720p and 2000 kbps.
That is expected, because you are setting the bitrate directly.
Choose MP4 for sharing, since it plays almost everywhere.

### Audio

Audio is a small part of most videos but it adds up in very small files.
At 128 kbps the sound of a 30-second clip takes about 480 kilobytes by the same arithmetic.
In a 1.9 MB result that is a quarter of the file, which is why the smallest row in the table below uses 64 kbps.

## Sizes I measured

The input was a 30-second, 1920 x 1080, 30 frames per second MP4 with H.264 video at about 12 Mbps and stereo AAC sound.
The tool reported it as 43.5 MB.
I made it as a test clip with a slow pan and added grain, at a bitrate in the range a phone camera would use.
Each row is one run of Compress Video on ohmyfiles.com in Chrome on an Apple M4 laptop, with MP4 (H.264) as the output.

| Maximum resolution | Video bitrate | Audio bitrate | Output size | Reduction |
| --- | --- | --- | --- | --- |
| 1080p | 4000 kbps | 128 kbps | 14.7 MB | 66.1% |
| 720p (default) | 2000 kbps (default) | 128 kbps | 7.3 MB | 83.2% |
| 720p | 1500 kbps | 128 kbps | 5.6 MB | 87.1% |
| 480p | 1000 kbps | 96 kbps | 3.7 MB | 91.5% |
| 360p | 500 kbps | 64 kbps | 1.9 MB | 95.6% |

Each run took between 2.5 and 4.1 seconds on that machine, using the browser's own video codecs.
A phone or an older laptop will be slower.

Because size follows length, you can scale these rows.
A one-minute clip at the default settings will be about twice the 7.3 MB above.

Files that are already low in bitrate do not shrink this way.
I ran a 30-second vertical clip, 1080 x 1920, that was already only 5.2 MB.
With the defaults it came out at 7.4 MB, and the result page said "Size change +2.2 MB", because 2000 kbps was more than the clip had to begin with.
If the output is not smaller, set "Video bitrate (kbps)" below the bitrate of the original, or keep the original.

## Settings to start from

These are starting points drawn from the runs above, not rules.
Play the result and adjust.

- **Sending on a messaging app, good quality:** 720p, 2000 kbps video, 128 kbps audio.
  About 7.3 MB per 30 seconds in my test.
- **Sending on a messaging app, small:** 480p, 1000 kbps video, 96 kbps audio.
  About 3.7 MB per 30 seconds.
- **Email attachment:** 360p or 480p, 500 to 1000 kbps video, 64 kbps audio, and trim hard.
  About 1.9 MB per 30 seconds at the lowest row.
- **Screen recording with text:** keep 720p or 1080p so the text stays readable, and lower the bitrate instead.
  Text falls apart quickly at 360p.

## Portrait videos use the same settings

Most phone videos are taller than they are wide.
"Maximum resolution" limits the short side of the picture, so the names mean what you expect whichever way the phone was held.
For a landscape clip, 720p gives the familiar 1280 x 720.
For a portrait clip, 720p gives 720 x 1280.

I tested a 30-second 1080 x 1920 portrait clip of 44.3 MB.
At the default 720p and 2000 kbps the output was 720 x 1280 and 7.4 MB, close to the landscape result in the table.
At 480p the output was 480 x 854.
A clip stored sideways and marked as rotated, which is how many phones save portrait video, also came out 720 x 1280 at 720p.

A video is never enlarged.
If the short side is already at or under the setting, the size stays as it is and only the bitrate changes.

## Trim first: the cheapest megabytes

[Trim Video](/video/trim) cuts a section out of a video.
Set "Start (seconds)" and "End (seconds)", then press "Trim Video".
It has two modes and they behave very differently.

**Accurate mode** is the default.
It cuts exactly where you asked and re-encodes the clip with the resolution and bitrate settings on the page.
That means it trims and compresses in one step.
Cutting seconds 5 to 15 out of my 43.5 MB test clip gave a 10.1-second file of 2.5 MB at the original 1080p resolution and the default 2000 kbps, in 1.6 seconds.

**Fast mode** is the checkbox "Fast mode (cut at nearest keyframe, no re-encoding)".
It copies the original video data, so there is no quality loss and it finished in 0.1 seconds.
It can only cut at keyframes, the full pictures a video stores every so often.
My test clip had a keyframe only every 8.3 seconds, so asking for seconds 5 to 15 gave me a 15-second file that started at 0 and weighed 21.4 MB.
The same clip saved with a keyframe every second gave a 10.2-second file of 14.2 MB.

Fast mode keeps the original bitrate, so the result is still large for its length.
For sending, accurate mode is usually the one you want.

## Limits and when to use something else

- Compression here is driven by bitrate, not by a target file size.
  There is no "make it exactly 16 MB" box.
  Use the arithmetic above to choose a bitrate, then check the result.
- Very large files are heavy for a browser.
  The page notes that files over 128 MB need the browser's native codecs, and long 4K clips can exceed the memory of a phone.
  Use a desktop browser for those.
- If the video is long and must stay watchable, do not attach it at all.
  Share a link from a cloud drive you already trust, or send only the part that matters.
- If the picture does not matter, send the sound.
  [Extract Audio From Video](/audio/extract-audio) turned my 43.5 MB clip into a 469.9 KB MP3.
- If you need a different container rather than a smaller file, use [Convert Video](/video/convert).

The whole job runs on your device.
The result page for every run above ended with "No uploads", and the original file is never changed.
