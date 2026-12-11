---
{
  "title": "Compress PDF to 200 KB or 100 KB for Online Forms",
  "description": "Get a scanned PDF under 200 KB or 100 KB for an exam or job portal, with no upload. Real results from a 7 MB scan, and what to do if it will not fit.",
  "date": "2026-12-11",
  "updated": "2026-12-11",
  "tag": "forms",
  "tools": ["pdf-compress-size", "pdf-compress", "pdf-from-images", "pdf-split"],
  "faqs": [
    ["Will the text in my PDF still be selectable?", "Yes, unless the result line says the text layer was removed. Lossless compression and Images recompressed, text kept both leave text as text. When pages are converted to images, the result line says whether the PDF had any text to lose. Untick the box about turning pages into images if you need selectable text, and the tool will tell you if the size cannot be reached without it."],
    ["Why can't my PDF reach 50 KB?", "Every page needs some pixels to stay readable. A two-page scan in my test could not go below 64 KB, and the page said so. Remove pages you do not need, or split the PDF and upload the parts separately if the form allows it."],
    ["Is 200 KB counted as 200,000 or 204,800 bytes?", "OhMyFiles counts 1024 bytes per KB, so a 200 KB target means at most 204,800 bytes. If a portal counts 1000 bytes per KB, type a slightly lower target such as 195."],
    ["Can Compress PDF make my scan smaller?", "Yes, on its Strong level. It scales photos and scans down to 2400 pixels on the long side and saves them again as JPEG: my 7.0 MB certificate scan became 1.4 MB. Light and Balanced are lossless and returned it unchanged. Strong does not aim for a number, so for a form limit use Compress PDF to Size."],
    ["Is my PDF uploaded anywhere?", "No. The PDF is compressed in your browser and saved straight to your device. In my test runs the page made no request that carried the file."]
  ]
}
---

To compress a PDF to 200 KB, open [Compress PDF to 200 KB](/pdf/compress-to-200kb), select your PDF and tap **Compress PDF to Size**.
The tool tries lossless compression first, then recompresses the scanned images inside the PDF, and only turns pages into images as a last resort.
For a 100 KB limit use [Compress PDF to 100 KB](/pdf/compress-to-100kb) instead; everything runs in your browser, so the PDF is never uploaded.

## How to compress a PDF to 200 KB or 100 KB

1. Open [Compress PDF to Size](/pdf/compress-to-size), or one of the ready pages: [100 KB](/pdf/compress-to-100kb), [200 KB](/pdf/compress-to-200kb), [300 KB](/pdf/compress-to-300kb) or [500 KB](/pdf/compress-to-500kb).
2. Tap **Select files** and pick your PDF.
3. Check **Target size (KB)**.
   Tap one of the common sizes (**100 KB**, **200 KB**, **300 KB**, **500 KB**, **1 MB**, **2 MB**) or type the exact limit from your form.
4. Leave **If needed, turn pages into images to reach the size (text will no longer be selectable)** ticked unless you need the text to stay selectable.
5. Tap **Compress PDF to Size**.
6. When you see **All done. All yours.**, read the line under the file name.
   It says which method was used.
   Then tap **Download**.

The new file is named with the target, such as `certificate-scan-under-200kb.pdf`.

## Real results

I ran the live tool in a desktop browser on three PDFs.

- **Certificate scan, 7.0 MB.** A two-page typed letter scanned at 300 DPI with visible paper grain, made into a PDF with [Image to PDF](/pdf/image-to-pdf).
  This is what a phone or scanner scan of a certificate looks like.
- **Catalogue scan, 2.4 MB.** Two public-domain scanned pages from old printed catalogues, mostly pictures.
- **Typed letter, 24.5 KB.** A three-page letter saved as PDF from a browser, with real selectable text and no images.

| Input | Target | Result | Method shown | Time |
| --- | --- | --- | --- | --- |
| Certificate scan, 7.0 MB | 200 KB | 196.9 KB | Images recompressed, text kept | 1.2 s |
| Certificate scan, 7.0 MB | 100 KB | 99.3 KB | Pages converted to images, no text lost | 1.3 s |
| Certificate scan, 7.0 MB | 50 KB | Not possible, smallest was 64 KB | - | under 1 s |
| Catalogue scan, 2.4 MB | 500 KB | 484.8 KB | Images recompressed, text kept | 1.1 s |
| Catalogue scan, 2.4 MB | 200 KB | 197.1 KB | Images recompressed, text kept | 1.0 s |
| Catalogue scan, 2.4 MB | 100 KB | 97.8 KB | Images recompressed, text kept | 0.9 s |
| Typed letter, 24.5 KB | 200 KB | 24.5 KB, unchanged | Already under 200 KB, returned unchanged | under 1 s |

Each result lands just under its target instead of far below it.
That matters, because every kilobyte you are allowed to use goes into sharper pages.

## Will it still be readable?

The size of a scanned PDF is mostly the size of its page pictures, so the useful question is how many pixels each page keeps.

| Certificate scan | Pixels per page | About |
| --- | --- | --- |
| Original, 7.0 MB | 2509×3532 | 323 pixels per inch |
| Under 200 KB | 753×1060 | 97 pixels per inch |
| Under 100 KB | 521×737 | 63 pixels per inch |

At 200 KB the 12 point text of the letter was crisp on screen.
At 100 KB it was softer but every word was still easy to read.
Smaller print, such as a seal or the fine print on a mark sheet, suffers first, so zoom in on the result before you upload it.

## Why PDFs are so large, and what shrinks them

A PDF made from a scan or a phone photo is a set of pictures.
A page scanned at 300 DPI is about 2500×3500 pixels, and paper grain is detail that a JPEG has to store.
In my test, each scanned page was about 3.5 MB, so two pages made a 7 MB PDF.

A PDF saved from a word processor or a browser is different.
Its letters are stored as text with a font, not as pixels, so the three-page letter in my test was only 24.5 KB.

That is why the tool works in three steps, from gentlest to strongest:

1. **Lossless compression.** The PDF's structure is stored more efficiently.
   Nothing on the page changes.
   Text-only PDFs usually need nothing more.
2. **Recompress the images.** The pictures inside the PDF are saved again at lower quality and, if needed, fewer pixels.
   Text, if the PDF has any, stays text.
3. **Turn pages into images.** Each page is drawn as a picture at the resolution that fits.
   This reaches small targets, but text in a PDF that had real text is no longer selectable or searchable.

For a scan, step 3 loses nothing you had, because the pages were already pictures.
The result line says so: "Pages converted to images. The PDF had no selectable text, so none was lost."
For a PDF with real text, or a scan with an OCR text layer, it says "The text layer was removed, so text is no longer selectable or searchable."
Untick the box before you start and the tool will stop after step 2.

A password-protected PDF cannot be rewritten without its password.
If it is already under the target, it comes back unchanged with a note that it is still protected, because some portals refuse protected files.
If it is over the target, the tool asks you to remove the protection with [Unlock PDF](/pdf/unlock) first.

## Compress PDF or Compress PDF to Size?

OhMyFiles has two PDF compressors, and they suit different jobs.

| | [Compress PDF](/pdf/compress) | [Compress PDF to Size](/pdf/compress-to-size) |
| --- | --- | --- |
| You choose | A level: Light, Balanced or Strong | A size in KB |
| Changes the pictures | Only Strong, which scales them to 2400 pixels on the long side | Yes, as much as the target needs |
| Certificate scan, 7.0 MB | 1.4 MB with Strong, unchanged with Light and Balanced | 196.9 KB at a 200 KB target |
| Typed letter, 24.5 KB | 22.2 KB with Balanced | Returned unchanged, already under the target |

Use Compress PDF when you want a smaller file with no visible change.
Use Compress PDF to Size when a form gives you a hard limit.

## When the PDF will not fit

If the target cannot be reached, nothing broken is returned.
The page tells you the smallest size it managed, for example: "The smallest we could make this PDF is 64 KB, which is still above 50 KB. Split it into smaller parts or remove pages you do not need."
With page conversion turned off, the same scan stopped at 108 KB, and the message suggested allowing it.

Your options, from best to worst:

- **Remove pages you do not need** with [Organize PDF](/pdf/organize).
  Fewer pages leave more KB for each one.
- **Split the PDF** with [Split PDF](/pdf/split) if the form lets you upload parts separately.
- **Allow pages to become images**, if the box is unticked.
- **Rescan with less around the document.** Margins of desk or table are pixels too.

The tool reads PDFs only.
If you have phone photos of the pages, combine them first with [Image to PDF](/pdf/image-to-pdf); its **Size limit** setting can fit the new PDF to a target in one step.
