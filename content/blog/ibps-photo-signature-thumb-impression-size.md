---
{
  "title": "IBPS Photo, Signature, Thumb and Declaration Size Guide",
  "description": "Resize your IBPS photo, signature, left thumb impression and handwritten declaration to the exact pixels and KB in your browser, with real test results.",
  "date": "2026-12-11",
  "tag": "forms",
  "tools": ["image-form-size", "image-crop"],
  "faqs": [
    ["Do SBI and RRB forms use the same sizes?", "The preset pages use the same four sizes for IBPS, SBI and RRB bank exam forms. Each body sets its own rules and changes them, so check the notice for the exam you are applying to and type its numbers in if they differ."],
    ["Should the thumb impression photo be square?", "The result has to be 240×240 pixels, so the tool cuts a square from the middle of your photo. Keep the impression in the centre and crop close around it first, so it fills the square instead of sitting small in the middle."],
    ["Will my handwritten declaration be readable at 800×400 pixels?", "Yes, if the writing fills most of the picture. Crop away the empty paper around the text before resizing. In my test, five lines of handwriting-style text stayed clear at 800×400 and 51 KB."],
    ["Why are some of my files exactly 11 KB or 21 KB?", "Small, simple pictures can stay below the minimum size even at high quality. The tool then adds padding inside the JPG to reach the minimum. The picture is not changed, and viewers and portals ignore the padding."],
    ["Can I sign in capital letters?", "Bank exam notifications usually reject signatures in capital letters. Use your normal running signature, and follow what your notice says."]
  ],
  "related": ["resize-photo-and-signature-for-ssc-forms"]
}
---

IBPS bank exam forms ask for four uploads: a photo, a signature, a left thumb impression and a handwritten declaration, each with its own pixel size and KB range.
OhMyFiles has a preset page for each one: [IBPS photo](/image/ibps-photo), [IBPS signature](/image/ibps-signature), [IBPS left thumb impression](/image/ibps-thumb-impression) and [IBPS handwritten declaration](/image/ibps-declaration).
Pick your picture on the matching page and you get a JPG at the exact size, made in your browser without uploading anything.

## IBPS photo, signature, thumb and declaration sizes

These are the sizes the four preset pages use.
Notifications change from year to year and between IBPS, SBI and RRB exams, so confirm the numbers against the current official notice before you upload.

| Document | Pixels | File size | Preset name in the settings |
| --- | --- | --- | --- |
| Photo | 200×230 | 20 to 50 KB | Bank exam photo |
| Signature | 140×60 | 10 to 20 KB | Bank exam signature |
| Left thumb impression | 240×240 | 20 to 50 KB | Bank exam left thumb |
| Handwritten declaration | 800×400 | 50 to 100 KB | Bank exam declaration |

All four are JPG files.
If your notice gives different numbers, you can type them into the settings, as the steps below show.

## Prepare the four pictures

A phone camera is enough for all four.
Take each picture straight on, in daylight or under a bright lamp, with no shadow from your hand or phone across the paper.

- **Photo.** A recent photo of you that follows the rules in your notice.
  A phone photo works.
- **Signature.** Sign on plain white paper in black ink, in your normal running signature.
- **Left thumb impression.** Press your left thumb on blue or black ink, then press it on white paper.
  Photograph the print with the camera close to it.
- **Handwritten declaration.** Write the declaration text from your notification, in English, on white paper.
  Copy it word for word from the notice, because the wording is set by the exam body.

## Crop each picture close first

The resizer does not look for your face, your thumb or your writing.
It cuts the same amount from opposite edges until the picture has the right shape, then scales it to the exact pixel size.
Anything that is not in the middle of the photo can be cut off, and anything small in the frame stays small.

So open [Crop Image](/image/crop) first and crop close around each subject.
You can type **Left (px)**, **Top (px)**, **Crop width (px)** and **Crop height (px)**, or choose a **Crop shape** such as **Square (1:1)** for the thumb impression.

Here is what cropping did in my thumb impression test.
The input was a 4032×3024 test photo with the impression in the middle of the frame.

| Input | Result at 240×240 | File size |
| --- | --- | --- |
| Whole photo | Impression is a small oval in the middle of a lot of paper | 49.7 KB |
| Cropped to 1300×1300 around the impression | Impression fills the square, ridges clearly visible | 21 KB |

The uncropped version only just fitted under 50 KB, and most of its pixels showed paper.
The cropped version is what a verifier wants to see.

## How to resize each document

The steps are the same on all four pages.

1. Open the page for the document: [photo](/image/ibps-photo), [signature](/image/ibps-signature), [left thumb impression](/image/ibps-thumb-impression) or [declaration](/image/ibps-declaration).
2. Tap **Select files** and pick your cropped picture.
3. Under **Make it yours**, check that **Form preset** shows the right preset, for example **Bank exam signature: 140×60 px, 10-20 KB**.
4. If your notice differs, change **Width (px)**, **Height (px)**, **Minimum size (KB)** or **Maximum size (KB)**.
   The preset switches to **Custom size**.
5. Tap **Photo and Signature for Forms**.
6. When **All done. All yours.** appears, tap **Download**, or **Save As** to choose the folder.

Each file is named after your picture with its pixel size added, such as `signature-140x60.jpg`, which makes the four uploads easy to tell apart.

## What I got when I ran it

I ran all four pages on ohmyfiles.com in a desktop browser.
The photo was a public-domain portrait photo, 2687×3356 pixels and 1.2 MB.
The signature, thumb impression and declaration were 4032×3024 test photos of blue ink on off-white paper, between 2.7 MB and 3.9 MB each, the size a typical phone camera produces.

| Document | Input | Result | File size |
| --- | --- | --- | --- |
| Photo | Portrait, 1.2 MB | 200×230 JPG | 21 KB |
| Signature | Signature photo, 2.7 MB | 140×60 JPG | 11 KB |
| Left thumb | Thumb photo cropped with Crop Image, 383 KB | 240×240 JPG | 21 KB |
| Declaration | Five lines in a handwriting-style font, 3.0 MB | 800×400 JPG | 51 KB |

Every run finished in under a second, and every result opened normally and was inside its range.

All four results sit just above their minimum size.
That is on purpose.
At these small pixel sizes a picture can come out below the minimum even at high quality: the 140×60 signature was about 9 KB and the 200×230 photo about 17 KB before padding.
The tool then adds padding in a comment section of the JPG to reach the minimum.
Viewers and portals ignore that section, and the picture is not changed.

## How the tool hits the KB range

The pixel size is fixed by the preset, so quality is the only thing left to adjust.

1. The picture is cut to shape, scaled to the exact pixels and placed on white.
2. It is saved as a JPG at 92% quality.
   If that fits under the maximum, it is kept.
3. If not, the quality is lowered step by step to the highest value that fits.
4. If the result is below the minimum, the quality is raised, and padding is added if that is still not enough.

If a picture cannot get under the maximum even at the lowest quality, the page says so and tells you the smallest size it reached at those pixels.
That does not happen with the four bank presets and normal phone photos, because the pixel sizes are small.

## Common reasons a bank form rejects an upload

- **Wrong pixel size.** The form checks width and height.
  The presets make them exact.
- **File too large or too small.** The presets land inside the range.
- **KB counted differently.** OhMyFiles counts 1024 bytes as 1 KB. A file shown as 49.7 KB is 50,878 bytes, which is 50.9 KB to a portal that counts 1000 bytes per KB. If a result near the top of a range is refused, lower **Maximum size (KB)** by one or two and run it again.
- **Unreadable content.** A faint thumb impression or a blurred declaration stays faint or blurred.
  Retake the photo with more light.
- **Wrong file type.** HEIC photos from iPhones are not read by the tool.
  Export them as JPG first.
  The result is always JPG.

## When to use something else

For a different bank or exam with its own sizes, use [Photo and Signature for Forms](/image/form-photo) and enter the numbers from that notice.
For SSC forms, the [SSC photo](/image/ssc-photo) and [SSC signature](/image/ssc-signature) pages have their own presets.

The tool does not straighten, brighten or clean up a picture.
If a picture came out sideways, turn it with the **Rotate** setting in [Crop Image](/image/crop) before you resize it, and retake any photo that is tilted.
