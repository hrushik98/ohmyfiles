---
{
  "title": "SSC Photo and Signature Size: Resize Both Without Uploading",
  "description": "Make your SSC photo 20-50 KB and your signature 10-20 KB at the right shape, in your browser. Exact steps, real results and why uploads get rejected.",
  "date": "2026-12-11",
  "updated": "2026-12-11",
  "tag": "forms",
  "tools": ["image-form-size", "image-crop"],
  "faqs": [
    ["Why is my photo rejected even though it shows under 50 KB?", "Portals can count a kilobyte as 1000 or 1024 bytes, and some also check the pixel size or the file type. OhMyFiles keeps every result under the maximum in both counts, so a 50 KB limit means at most 50,000 bytes. If a result is still refused, check the pixel size and file type the notice asks for."],
    ["What does 3.5×4.5 cm mean for a digital photo?", "A file has pixels, not centimetres. The size in cm describes the shape of the photo and how big it prints. The SSC photo preset makes 350×450 pixels, which has the same shape as 3.5×4.5 cm."],
    ["My signature came out at exactly 11 KB. Is something wrong?", "No. A plain signature at 300×100 pixels is smaller than the 10 KB minimum even at high quality, so the tool adds padding inside the JPG to reach it. The picture itself is not changed, and image viewers ignore the padding."],
    ["Can I resize the photo and the signature in one go?", "Not in one run, because they need different presets. Do the photo on the SSC photo page and the signature on the SSC signature page. Each takes under a second."],
    ["Is my photo uploaded to a server?", "No. The photo is resized in your browser and saved straight to your device. In my test runs the page made no request that carried the file."]
  ]
}
---

To resize your photo and signature for an SSC form, open [SSC Photo Resizer](/image/ssc-photo) for the photo and [SSC Signature Resizer](/image/ssc-signature) for the signature.
Each page crops your picture to the right shape and saves a JPG inside the KB range: 20 to 50 KB for the photo and 10 to 20 KB for the signature.
Both run in your browser, so your photo never leaves your phone or computer.

## SSC photo and signature size at a glance

These are the sizes the two preset pages use.
SSC has changed its rules before and different exams can ask for different things, so confirm the numbers against the current official notice for your exam before you upload.

| | Photo | Signature |
| --- | --- | --- |
| Shape on paper | About 3.5×4.5 cm | About 6×2 cm |
| Pixels the preset makes | 350×450 | 300×100 |
| File size | 20 to 50 KB | 10 to 20 KB |
| File type | JPG | JPG |

The photo preset is labelled **SSC photo** in the settings.
If your notice gives a different pixel size or KB range, type the numbers in yourself, as shown in the steps below.

Some SSC applications now take a live photo with your camera during the form instead of asking for an upload.
The steps here are for forms that ask you to upload a file.

## How to resize your SSC photo

1. Open [SSC Photo Resizer](/image/ssc-photo) and tap **Select files**.
2. Pick your photo.
   JPG, PNG, WebP, AVIF and BMP files work.
3. Check the settings under **Make it yours**.
   The **Form preset** box shows **SSC photo: 3.5×4.5 cm, 20-50 KB**, with **Width (px)** 350, **Height (px)** 450, **Minimum size (KB)** 20 and **Maximum size (KB)** 50.
4. If your notice asks for something else, change those four numbers.
   The preset switches to **Custom size** and your numbers are used.
5. Tap **Photo and Signature for Forms**.
6. When you see **All done. All yours.**, tap **Download**, or **Save As** to choose where the file goes.

The new file is named after your photo with its pixel size added, such as `portrait-350x450.jpg`, so you will not mix it up with the original.

## How to resize your SSC signature

1. Sign on plain white paper in black or blue ink.
2. Photograph the signature straight on, in good light, without shadows across it.
3. Open [Crop Image](/image/crop) and crop close around the signature.
   This step matters, and the next section explains why.
4. Open [SSC Signature Resizer](/image/ssc-signature) and tap **Select files** to pick the cropped picture.
5. Check that **Form preset** shows **SSC signature: 6×2 cm, 10-20 KB**, with **Width (px)** 300 and **Height (px)** 100.
6. Tap **Photo and Signature for Forms**, then **Download**.

## Why you should crop first

The resizer does not look for your face or your signature.
It takes the whole picture, cuts the same amount off opposite edges until the shape matches, and then scales it to the exact pixel size.

That works well when the subject is in the middle and fills most of the frame.
It works badly when it does not.
A signature photographed in the corner of a page can lose its first or last letters.
A photo taken from far away keeps a lot of background, and your face ends up small.

Cropping close with [Crop Image](/image/crop) first fixes both.
Type the **Left (px)**, **Top (px)**, **Crop width (px)** and **Crop height (px)** values, or pick a **Crop shape**, then save the result and use that file in the resizer.

## What I got when I ran it

I ran both pages on ohmyfiles.com in a desktop browser with two inputs.
The photo was a public-domain portrait photo, 2687×3356 pixels and 1.2 MB.
The signature was a 4032×3024 test photo of a blue-ink signature on off-white paper, 2.7 MB, which is the size a typical phone camera produces.

| Input | Page | Result | File size |
| --- | --- | --- | --- |
| Portrait, 1.2 MB | SSC Photo Resizer | 350×450 JPG | 41.3 KB |
| Signature photo, 2.7 MB | SSC Signature Resizer | 300×100 JPG | 11 KB |

Both finished in under a second.
Both results were inside their ranges and opened normally in an image viewer.

The signature result shows something useful to know.
At 300×100 pixels, a dark signature on plain paper is a very simple picture, and it came out at about 6 KB even at high quality.
That is below the 10 KB minimum, so the tool added about 5 KB of padding to bring the file to 11 KB.
The padding sits in a comment section of the JPG that viewers and portals ignore, and the picture itself is not touched.

## What the tool does to your file

Knowing the steps helps you predict the result.

1. It crops the picture evenly from opposite edges to the shape of the requested pixel size.
2. It scales the crop to the exact width and height, for example 350×450.
3. It places the picture on a white background, so any transparent parts become white.
4. It saves a JPG at the highest quality that stays under the maximum size, starting from 92% and lowering it only as far as needed.
5. If the file is still below the minimum size, it raises the quality, and then adds padding if that is not enough.

Because the pixel size is fixed, quality is the only thing it can lower to fit a size limit.
For a normal photo at 350×450, 50 KB leaves plenty of room, so you get a sharp result.

## Why SSC uploads get rejected

Most rejections come from one of these.

- **The file is too big.** A phone photo is usually several megabytes.
  The preset brings it inside the range.
- **The file is too small.** Simple pictures, especially signatures, can fall below the minimum.
  The padding step handles this.
- **The pixel size is wrong.** Some portals check width and height as well as KB. The preset makes the exact pixel size.
- **The file type is wrong.** Forms usually want JPG. The result is always a JPG, whatever you started with.
- **The KB count differs.** Some portals count 1000 bytes as 1 KB and others 1024.
  OhMyFiles keeps the result under the maximum in both counts, so a 50 KB limit gives at most 50,000 bytes, and above the minimum in both counts where the range allows it.
- **The photo itself is not acceptable.** A dark, blurred or tilted photo stays dark, blurred or tilted.
  Check the photo rules in your notice and retake the photo if needed.

## Limits and what to use instead

The resizer changes size and shape.
It does not fix lighting, straighten a tilted photo or change the background.

If you need a plain background, [Remove Background](/image/remove-background) can cut you out of the photo first.
It downloads a model of about 96 MB the first time you use it, and shows the size next to the button before you start.
When you then run the cut-out through the SSC photo page, the empty background becomes white.

The tool cannot read HEIC, the format many iPhones save photos in.
Export or share the photo as JPG first, then select it.

For any other exam or job form, use [Photo and Signature for Forms](/image/form-photo) and enter the pixel size and KB range from that form's notice.
If the form only gives a KB limit and no pixel size, the [Photo under 50 KB](/image/photo-under-50kb) page keeps the shape of your photo and only shrinks it as much as the limit needs.
