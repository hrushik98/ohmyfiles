---
{
  "title": "JPG vs PNG vs WebP: Which Image Format Should You Use?",
  "description": "JPG for photos that open anywhere, PNG for exact pixels, WebP for the smallest file. Compared with sizes measured on a real photo and screenshot.",
  "date": "2026-12-11",
  "updated": "2026-12-11",
  "tag": "images",
  "tools": ["image-convert", "image-compress"],
  "faqs": [
    ["Is WebP always smaller than JPG?", "At quality settings of 60%, 82% and 95% it was smaller in every test I ran. At 82% the gap was about 30% on a photo and about 46% on a screenshot. The gap changes from image to image, so convert your own file and compare."],
    ["Does converting a JPG to PNG improve its quality?", "No. The detail that JPG removed is gone. Converting to PNG only stores the same damaged pixels in a much larger file."],
    ["Which format keeps a transparent background?", "PNG and WebP both keep transparency. JPG cannot. When I converted a transparent logo to JPG the clear areas became white."],
    ["Can a PNG be made smaller without losing quality?", "A little. PNG is lossless, so the quality slider has nothing to remove, but the tool stores the same pixels more tightly. In my tests a photo shrank by 4.5% and a simple logo by 59%. With Same as input, Compress Image never returns a bigger file: if it cannot beat the original it gives the original back and says so. For a large saving, convert to WebP or JPG."],
    ["Which format should I use for an online form?", "Use what the form asks for, which is usually JPG. Many upload forms still reject WebP. Check the notice for the exact format and size before you upload."],
    ["Are my images uploaded when I convert them?", "No. The conversion runs in your browser on your device. The result page for each run shows No uploads."]
  ],
  "related": ["remove-image-background-without-uploading"]
}
---

Use JPG for photos that must open everywhere, PNG when every pixel must be exact or the background must be transparent, and WebP when you want the smallest file and the place you are sending it accepts WebP.
That one sentence covers most decisions.
The rest of this page explains why, with file sizes I measured by converting a real photo and a real screenshot in the [Image Converter](/image/convert).

## The short comparison

| | JPG | PNG | WebP |
| --- | --- | --- | --- |
| Compression | Lossy | Lossless | Lossy or lossless |
| Transparency | No | Yes | Yes |
| Best for | Photos | Screenshots, logos, line art, editing | Photos and graphics on the web |
| Weak at | Text, sharp edges, repeated saving | Photos (huge files) | Old software and strict upload forms |
| Opens everywhere | Yes | Yes | In current browsers and most current apps |
| Photo test, 512 x 512 | 56.0 KB | 449.5 KB | 39.0 KB |
| Screenshot test, 1280 x 800 | 74.6 KB | 115.4 KB | 40.1 KB |

The JPG and WebP sizes are at the converter's default quality of 82%.
The details of both tests are below.

## Lossy and lossless, in plain words

Every image format has to answer one question: may it change the picture to save space?

**Lossless** formats may not.
They pack the pixels more tightly, the way a ZIP file packs a document, and unpack them exactly.
PNG works this way.
Open a PNG a thousand times and save it a thousand times and the pixels do not change.

**Lossy** formats may.
They throw away detail the eye is unlikely to miss, such as tiny variations in colour, and keep an approximation.
JPG works this way, and so does WebP in its normal mode.
The "Quality" slider decides how much is thrown away.

The trade is simple.
Lossy files are far smaller, and the loss is permanent.
Each time a JPG is opened, edited and saved again as a JPG, it loses a little more.

Photos suit lossy compression because they are full of soft, noisy detail where small changes hide.
Flat graphics suit lossless compression because they are made of large areas of identical colour, which pack down well, and sharp edges, where any change shows.

## What I measured

All conversions were done on ohmyfiles.com in Chrome with the [Image Converter](/image/convert).
Sizes are the ones shown on the result page.
I also compared each output with its source pixel by pixel.

### A real photo

The photo was a 512 x 512 close-up of a zebra against blurred grass, saved as a 470.6 KB PNG so the starting point had no JPG damage.

| Output | Quality | Size |
| --- | --- | --- |
| PNG | lossless | 449.5 KB |
| JPG | 95% | 108.6 KB |
| JPG | 82% | 56.0 KB |
| JPG | 60% | 36.1 KB |
| WebP | 95% | 89.6 KB |
| WebP | 82% | 39.0 KB |
| WebP | 60% | 24.9 KB |
| WebP | 100% | 354.3 KB |

At 82% the JPG was about an eighth of the PNG, and the WebP was about 30% smaller than the JPG.
A similarity score against the original (SSIM, where 1 is identical) put the two almost level at that setting: 0.957 for JPG and 0.958 for WebP.
So WebP gave the same measured fidelity in a smaller file.

For a photo, PNG is the wrong choice unless you are going to edit it further.
It was eight times the size of a JPG that looks the same at normal viewing size.

### A real flat graphic

The graphic was a 1280 x 800 screenshot of a web page: large text, flat colours, a few soft shadows.
The browser saved it as a 118.8 KB PNG.

| Output | Quality | Size |
| --- | --- | --- |
| PNG | lossless | 115.4 KB |
| JPG | 95% | 117.9 KB |
| JPG | 82% | 74.6 KB |
| JPG | 60% | 52.6 KB |
| WebP | 95% | 64.0 KB |
| WebP | 82% | 40.1 KB |
| WebP | 60% | 29.9 KB |
| WebP | 100% | 177.6 KB |

This result surprised me a little, and it is worth being honest about.
The common advice says PNG is smaller than JPG for screenshots.
Here it was not: the JPG at 82% was smaller than the PNG.

What PNG gave was exactness, not size.
The PNG output matched the source pixel for pixel.
The JPG at 82% scored 0.988 on the same similarity measure and the WebP at 82% scored 0.995.
JPG was the least faithful of the three and the larger of the two lossy files, which is the real reason not to use it for text and interface images.
JPG works in small blocks, and hard edges such as letters pick up faint smudges that grow worse each time the file is saved again.

For a simpler graphic the picture changes again.
A 600 x 600 logo with a transparent background started as a 5.1 KB PNG.
Converted to JPG it grew to 10.8 KB and its transparent area turned white.
Converted to WebP it was 2.4 KB and stayed transparent.

### Two things the numbers revealed

**WebP at 100% is lossless.**
In both tests the WebP made at quality 100 matched the source pixel for pixel.
It was smaller than the tool's PNG for the photo and larger for the screenshot.

**Saving a PNG as PNG made it a little smaller, never bigger.**
The photo went from 470.6 KB to 449.5 KB, the screenshot from 118.8 KB to 115.4 KB, and the logo from 5.1 KB to 2.1 KB.
The pixels were identical each time.
The tool stores only what the picture needs: a short colour list for a logo with few colours, and no transparency channel for a picture that has none.
On a photo or a busy screenshot that gains only a few percent, because PNG is lossless.
If you have a PNG and want a much smaller file, convert it to WebP, or to JPG if it is a photo.

## When each format wins

### Choose JPG when

- The image is a photograph.
- It has to open on anything: old phones, printers, office software, any upload form.
- A form or website asks for JPG or JPEG by name.
- You do not need transparency.

### Choose PNG when

- The image is a screenshot, diagram, chart, logo or scan of text and you want it exact.
- You need a transparent background and the destination may not accept WebP.
- You will keep editing the file, so repeated saving must not wear it down.
- The file is small anyway, so size is not the concern.

### Choose WebP when

- The image is going on a website and loading speed matters.
- You want transparency and a small file together.
- You are sending many photos and want to save space, and the person receiving them uses a current phone or browser.

### When WebP is the wrong choice

WebP is newer than the other two.
Current browsers show it, but some older programs, some printers' software and many upload forms do not accept it.
If a job portal, exam form or government site says "JPG only", a WebP will be rejected however small it is.
For those, use [Photo and Signature for Forms](/image/form-photo), which works to exact pixel and kilobyte limits, and confirm the limits against the current official notice.

## How to convert between JPG, PNG and WebP

1. Open the [Image Converter](/image/convert).
2. Choose one or more images.
   JPG, PNG, WebP, AVIF, BMP and GIF files are accepted.
3. Under "Make it yours", set "Output format" to WebP, JPG or PNG.
   WebP is selected at first.
4. Set "Quality".
   It starts at 82%.
   The slider affects JPG and WebP.
   PNG is always lossless.
5. Press "Image Converter".
6. The result shows the original and output sizes.
   Press "Download".

Two things to know before you convert.
Transparent areas become white in a JPG.
An animated GIF is converted to a single still frame, and re-encoding removes the original metadata.

## How to make an image smaller without changing its format

Sometimes you already have the right format and only need fewer kilobytes.
[Compress Image](/image/compress) has an "Output format" setting with "Same as input" as a choice, a "Quality" slider that starts at 82%, and a "Maximum width (px)" box that starts at 1920.

"Output format" starts on "Same as input", so a JPG stays a JPG and a PNG stays a PNG unless you choose otherwise.

I ran the photo saved as a 95% JPG, 108.6 KB, through it with "Same as input".
It came out as a 57.6 KB JPG, a reduction of 47.0%.

The same step saves much less on a PNG, for the reason given above.
My screenshot went from 118.8 KB to 115.4 KB when compressed as PNG.
Switching the output to WebP took it to 40.1 KB instead.

With "Same as input" the result is never bigger than what you put in.
If the tool cannot make the file smaller, it gives you the original back and the result line reads "Already compact, original kept".

If the image is much larger than it will ever be shown, shrinking its dimensions with [Resize Image](/image/resize) saves more than any quality setting.

## What to remember

- A photo: JPG if it must work everywhere, WebP if smaller matters and the destination accepts it.
- A screenshot, logo or diagram: PNG for exact pixels, WebP for a much smaller file that is still very close.
- Transparency: PNG or WebP, never JPG.
- Never convert a JPG to PNG hoping to restore quality.
  It cannot come back.
- Keep your original.
  Convert copies.

Format choice is only half of the size question, and the numbers above come from two test images.
Your own files will differ, so run the conversion and read the sizes on the result page before you decide.
Nothing is uploaded, so trying all three costs a few seconds.
