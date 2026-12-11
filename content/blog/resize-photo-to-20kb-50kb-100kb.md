---
{
  "title": "Resize Image to 20 KB, 50 KB or 100 KB (Free, No Upload)",
  "description": "Shrink a phone photo under 20 KB, 50 KB or 100 KB for a form, in your browser. Real results, and what really decides a JPEG's size: pixels, quality and detail.",
  "date": "2026-12-11",
  "updated": "2026-12-11",
  "tag": "forms",
  "tools": ["image-form-size", "image-compress"],
  "faqs": [
    ["Why did my photo get so small in pixels at 20 KB?", "A detailed phone photo needs many bytes per pixel to look clean. To fit 20 KB without turning blocky, the tool keeps the quality up and removes pixels instead. In my test a 4128×2322 street photo came out at 424×238. A plain picture such as a signature keeps far more pixels at the same size."],
    ["The form says 20-50 KB. Which page should I use?", "If the form also gives a pixel size, use Photo and Signature for Forms, enter both and set Minimum size (KB) to 20. If it only gives the KB range, the Photo under 50 KB page fits under the top of the range, and you can raise the minimum in the settings."],
    ["Will the result be a JPG?", "Yes. The Photo under 20, 50, 100 and 200 KB pages always save a JPG. Compress Image keeps the format of the file you add unless you change Output format, so a PNG or WebP photo stays PNG or WebP. Set Output format to JPG if your form only accepts JPG."],
    ["Can I resize a PNG or WebP to 20 KB?", "Yes. JPG, PNG, WebP, AVIF and BMP are read, and the result is a JPG. Transparent parts of a PNG become white."],
    ["Is my photo uploaded?", "No. The photo is resized in your browser and saved straight to your device. In my test runs the page made no request that carried the file."]
  ],
  "related": ["resize-photo-and-signature-for-ssc-forms", "ibps-photo-signature-thumb-impression-size"]
}
---

To resize a photo to 20 KB, open [Photo under 20 KB](/image/photo-under-20kb), select the photo and tap **Photo and Signature for Forms**.
You get a JPG under the limit with the same shape as your photo, and the matching pages for [50 KB](/image/photo-under-50kb), [100 KB](/image/photo-under-100kb) and [200 KB](/image/photo-under-200kb) work the same way.
Everything happens in your browser, so the photo is never uploaded.

## How to resize a photo to 20 KB, 50 KB or 100 KB

1. Open the page for your limit: [20 KB](/image/photo-under-20kb), [50 KB](/image/photo-under-50kb), [100 KB](/image/photo-under-100kb) or [200 KB](/image/photo-under-200kb).
2. Tap **Select files** and pick your photo.
   JPG, PNG, WebP, AVIF and BMP work.
3. Under **Make it yours**, the **Form preset** box shows the limit, for example **Under 20 KB, keeps the shape**.
   **Width (px)** and **Height (px)** are 0, which means the shape of your photo is kept.
4. To use a different limit, change **Maximum size (KB)**.
   If the form also has a minimum, set **Minimum size (KB)**.
5. Tap **Photo and Signature for Forms**.
6. When **All done. All yours.** appears, tap **Download**, or **Save As** to choose the folder.

The new file name includes its pixel size, such as `phone-photo-685x385.jpg`.

If your form gives an exact pixel size as well as a KB limit, use [Photo and Signature for Forms](/image/form-photo) instead and type both.
With a width and height set, the photo is cropped to that shape rather than keeping its own.

## Real results

I ran the four pages on ohmyfiles.com in a desktop browser.
The main input was a 4128×2322 street photo of a house, 3.9 MB, which is the kind of file a phone camera saves.

| Page | Result | File size |
| --- | --- | --- |
| [Photo under 20 KB](/image/photo-under-20kb) | 424×238 | 19.5 KB |
| [Photo under 50 KB](/image/photo-under-50kb) | 685×385 | 48.2 KB |
| [Photo under 100 KB](/image/photo-under-100kb) | 981×552 | 96.3 KB |
| [Photo under 200 KB](/image/photo-under-200kb) | 1401×789 | 193.1 KB |

Each run took under a second and a half.
Every result was inside its limit and sharp at its own size: none of them had the blocky look of a heavily compressed JPEG.

Look at the pixel sizes, though.
At 20 KB this photo kept only 424×238 pixels.
That is fine for a form that shows the photo in a small box, and too small for anything you want to print.

## What actually decides a JPEG's file size

Three things set the size of a JPEG: how many pixels it has, the quality it is saved at, and how much detail is in the picture.
I measured each one with [Compress Image](/image/compress), saving the same street photo as JPG.

### Pixels

| Width | Quality | File size |
| --- | --- | --- |
| 1920 | 82% | 546.7 KB |
| 1000 | 82% | 186.1 KB |
| 500 | 82% | 54 KB |

Halving the width also halves the height, so the picture has a quarter of the pixels.
Going from 1000 to 500 pixels wide made the file 3.4 times smaller.
Pixels are the biggest lever you have.

### Quality

| Width | Quality | File size |
| --- | --- | --- |
| 1000 | 82% | 186.1 KB |
| 1000 | 60% | 116.4 KB |
| 1000 | 30% | 68.4 KB |

Lowering quality helps too, but every step costs more in looks.
At low quality a JPEG shows blocks and smears around edges, which is exactly what makes a face hard to recognise.
That is why the Photo under pages keep the quality at 50% or above for as long as they can and take away pixels instead.

### Detail

Detail is the one most people do not expect.
A JPEG stores changes in colour and brightness, so a busy picture costs far more than a plain one of the same size.

| Picture | Pixels | Quality | File size |
| --- | --- | --- | --- |
| Street photo | 1000×563 | 82% | 186.1 KB |
| Signature on paper | 1000×750 | 82% | 50.5 KB |

The signature has a third more pixels and is still 3.7 times smaller.
The same effect showed up on the Photo under 20 KB page:

| Picture under 20 KB | Pixels kept |
| --- | --- |
| Street photo | 424×238 |
| Portrait photo | 380×474 |
| Handwritten-style declaration | 787×591 |
| Signature on paper | 852×639 |

A signature fits in 20 KB with five times the pixels of the street photo.
Noise counts as detail too.
A photo taken in dim light is grainy, and grain makes a JPEG bigger, so a well-lit photo fits a limit with more pixels to spare.

## Photo under pages or Compress Image?

Both make JPGs smaller, but they answer different questions.

| | Photo under 20/50/100/200 KB | [Compress Image](/image/compress) |
| --- | --- | --- |
| You choose | A size limit in KB | Quality and maximum width |
| Result size | Always under the limit | Whatever those settings produce |
| Output format | Always JPG | Same as the file you add, unless you choose JPG, PNG or WebP |
| Best for | Forms with a KB limit | Making photos lighter for sharing or a website |

For a form, use the Photo under pages, because they hit the number for you.
If you do use Compress Image for a form, check **Output format**: it starts on "Same as input", so a JPG stays a JPG, but a PNG or WebP photo stays in that format, which a form that asks for JPG will refuse. Set it to **JPG** for those.

## Tips for a better result

- **Crop first.** Cut away anything the form does not need with [Crop Image](/image/crop).
  Every pixel you remove leaves more bytes for the part that matters.
- **Use good light.** Less grain means more pixels survive at the same size.
- **Start from the original.** A photo that has already been squeezed through a chat app has lost detail you cannot get back.
- **KB is counted two ways.** Some portals count 1000 bytes as 1 KB and others 1024.
  The form presets keep the result under the limit in both counts, so 50 KB means at most 50,000 bytes.
  The page itself shows sizes with 1024 bytes per KB, so a 50 KB result can show as 48.8 KB.

## Limits

The tool cannot read HEIC, the format many iPhones use, so export or share the photo as JPG first.
It will not shrink a photo below 48 pixels on its longest side; if a limit would need that, the page says the image cannot get under the limit at a usable size.
It also does not improve a photo: a dark or blurred picture stays dark or blurred, only smaller.

For exam forms with fixed sizes, the preset pages do the whole job: see the guides for [SSC photo and signature](/blog/resize-photo-and-signature-for-ssc-forms) and [IBPS photo, signature, thumb impression and declaration](/blog/ibps-photo-signature-thumb-impression-size).
