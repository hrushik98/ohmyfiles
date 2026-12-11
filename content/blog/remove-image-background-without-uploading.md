---
{
  "title": "Remove Background From an Image Free, Without Uploading",
  "description": "Cut the background out of a photo in your browser, offline after one model download. What worked and what failed when I tested it on seven real photos.",
  "date": "2026-12-11",
  "updated": "2026-12-11",
  "tag": "images",
  "tools": ["image-remove-background", "image-convert", "image-compress"],
  "faqs": [
    ["Is the photo uploaded to remove the background?", "No. A model runs inside your browser on your own device. The only download is the model itself, 96.3 MB when I checked, the first time you use the tool. The page shows the size next to the button before you start."],
    ["Does it work offline?", "Yes, after the first use. I switched the browser to offline mode after one run and removed a background again without a connection."],
    ["Why is part of my subject see-through?", "The model was unsure whether that area was subject or background, so it made it partly transparent. It happened in my tests where a dark body met a dark background and where the subject ran out of focus. A background with more contrast gives a cleaner cut."],
    ["Can I get a white background instead of a transparent one?", "Yes. Set Background to White, Black or Studio green before you press Remove Background. Transparent is the default. On a solid background the picture has no transparency left, and you can save it as JPG under File format."],
    ["Why is the result so much larger than my photo?", "A transparent result is always a PNG, which is lossless. A 90.2 KB JPG became a 325.9 KB PNG in my test. Converting the cutout to WebP brought it to 49.3 KB and kept the transparency."],
    ["Can I fix the edges by hand?", "Not in this tool. You can soften the edge by up to 4 pixels, but there is no brush to add or remove areas. For a cutout that must be perfect, finish it in an image editor."]
  ],
  "related": ["jpg-vs-png-vs-webp"]
}
---

To remove the background from an image without uploading it, open [Remove Background](/image/remove-background), choose the picture and press "Remove Background".
A model on your own device finds the main subject and saves it as a PNG with a transparent background.
The first use downloads the model, about 96 MB, and after that the tool works with no internet connection.

It handled a clear subject on a soft background well in my tests, and it failed badly on close-ups with no clear subject.
Both are shown below, so you know what to expect before you spend the download.

## How to remove a background

1. Open [Remove Background](/image/remove-background).
2. Choose one image.
   JPG, PNG, WebP and AVIF files are accepted.
3. Under "Make it yours", set "Background".
   The choices are "Transparent", "White", "Black" and "Studio green".
   Transparent is selected at first.
   With a solid colour a "File format" setting appears: "PNG (lossless)" or "JPG (smaller file)".
4. Leave "Edge softening (px)" at 0 for a crisp edge, or raise it, up to 4, to blur the edge slightly.
5. Check the note above the button.
   Before the first run it says "One-time download: 96.3 MB".
   Once the model is on your device it says "Nothing to download".
6. Press "Remove Background".
   The first time, the model is downloaded before the work starts.
   Later runs go straight to work.
7. When "All done. All yours." appears, press "Download".

A transparent result is always a PNG, and its file name ends in "-nobg".
With a solid colour the name ends in "-foreground", and the file is a PNG or a JPG, whichever you chose.
It has no transparency left in it.
On white, the 512 x 512 zebra test photo came out as a 277.0 KB PNG or a 68.3 KB JPG.

Your original picture is not changed, and the page itself reminds you to keep it: "The cutout is an estimate.
Check hair, glass and shadows, and keep your original."

## The model download, and working offline

Background removal needs a model that is too big to load with the page.
So the page tells you the size before you commit to it: the note above the button read "One-time download: 96.3 MB" on my first visit.
The [Model manager](/models) page listed it as 96.3 MB in 5 files when I checked, and says the tool needs about 1024 MB of memory while it runs.

That memory figure matters on phones.
The Model manager notes that large pictures are slow on phones, and an older phone may not manage it at all.

After my first run the Model manager showed "Downloaded (96.3 MB).
Ready offline."
I then switched the browser to offline mode and ran the tool again.
It worked, and a repeat of an earlier photo gave a file of exactly the same size as the online run.

You can download the model in advance from the Model manager, and delete it there when you want the space back.

## What I saw on seven real photos

I ran seven real photographs through the tool on ohmyfiles.com, in Chrome on an Apple M4 laptop.
Each was a 512 x 512 JPG.
I looked at each cutout over a bright magenta background, which shows every flaw, and at the transparency mask on its own.

| Photo | Result |
| --- | --- |
| Zebra head and neck against blurred grass and sky | Clean. The outline, ears and muzzle were cut accurately. |
| Eagle, white head and dark brown body on a black background | Head clean. The dark body was left partly see-through. |
| Parrot head against blurred green leaves | Head and beak clean. Out-of-focus red feathers at the edge of the frame faded out. |
| Owl face filling the frame on white | Almost all kept. A band of pale chest at the bottom went partly see-through. |
| Dandelion seed head on blurred green | Poor. Only the centre and the thicker stalks survived. The fine fluff was lost. |
| Guitar body filling the frame on black | Failed. Only the bright trim lines were kept. The wooden body was removed. |
| Sunflower close-up filling the frame | Failed. Nearly the whole picture was removed. |

### Where it did well

The zebra was the best case, and it is the kind of photo most people have: one subject, in focus, in front of a background that is blurred and a different colour.
The edge followed the animal closely, including the gaps around the ears.
The short, stiff mane came out as a slightly simplified shape, with the tufts kept but individual hairs smoothed together.

The white head of the eagle against black was also sharp, down to the hooked tip of the beak.
Strong contrast between subject and background is what the model wants.

### Where it struggled

**Low contrast.**
The eagle's dark brown body sat on a black background, and the model could not decide where one ended and the other began.
It did not cut the body off cleanly.
It left it half transparent, so the magenta showed through the feathers.
This is the most common way a result goes wrong: not a missing piece, but a ghostly one.

**Fine, wispy detail.**
The dandelion is a fair stand-in for flyaway hair.
The solid centre was kept and the thin, pale filaments mostly disappeared.
Expect the same from loose strands of hair, fur against a similar colour, veils, netting and smoke.

**Soft focus at the edges.**
On the parrot, the sharp head was kept and the blurred feathers further back faded away.
The model treats blur as a hint that something is background.

**No clear subject.**
The guitar and the sunflower were both tight close-ups that filled the frame and ran off every edge.
There was no "object in front of a background" for the model to find, and it removed almost everything.
This tool separates a subject from its surroundings.
It is not for cutting an arbitrary shape out of a texture.

I did not test glass, shadows, groups of people or busy street scenes.
The tool's own description lists fine hair, semi-transparent edges, low contrast, multiple subjects and small objects as hard cases, and my results agree with the ones I tried.

## How to get a cleaner cutout

Most of the quality is decided when the photo is taken.

- **Use a plain background that contrasts with the subject.**
  A dark jacket against a dark wall is the eagle problem again.
- **Keep the whole subject in the frame.**
  Leave some background visible on all sides so there is something to separate from.
- **Keep the subject in focus from front to back.**
  Blurred parts tend to fade out.
- **Light it evenly.**
  Deep shadow on one side of a face lowers the contrast at that edge.
- **Use "Edge softening (px)" lightly.**
  I ran the zebra with a value of 2.
  It takes the hard, cut-out look off the edge, which helps when you place the subject on a new background.
  It does not bring back missing detail.
- **Check on a strong colour.**
  Choose "Studio green" or "Black" as the background for a test run.
  Flaws that hide on white show up at once.

If the background is transparent and you see faint ghosting, a solid "White" background can make the result usable, because half-transparent areas blend into the white instead of showing whatever is behind them.

## Speed and file size

The first run took 4.5 seconds, which included fetching the model on a fast connection.
On a slow connection the download will dominate.
After that each 512 x 512 photo took 2.2 to 2.4 seconds.
A 4000 x 4000 version of the zebra photo took about 60% longer than the small one when I measured both again.

Size changes the time less than you might expect, because the model always studies a copy of the picture at one fixed size, 1024 x 1024, and then applies the mask to the full-size image.
The extra time on a large photo goes into writing the larger PNG.
The side effect is that on a very large photo the edge is less precise, pixel for pixel, than on a small one.

The output is large, because PNG is lossless.

| Input | Cutout PNG | Cutout converted to WebP |
| --- | --- | --- |
| 512 x 512 JPG, 90.2 KB | 325.9 KB | 49.3 KB |
| 4000 x 4000 JPG, 911.1 KB | 6.5 MB | 557.6 KB |

The WebP column is the same cutout run through the [Image Converter](/image/convert) at its default quality of 82%.
The transparency was kept in both.
WebP is a good choice for a cutout going on a website.
Keep the PNG if you will edit it further, or if the place you are sending it does not accept WebP.
There is more on that choice in [JPG vs PNG vs WebP](/blog/jpg-vs-png-vs-webp).

If the cutout is bigger than you need, [Compress Image](/image/compress) also limits the width.
With "Output format" set to WebP, quality at 82% and maximum width at 1920, it turned the 6.5 MB cutout into a 221.1 KB WebP at 1920 x 1920, still transparent.

Do not convert a transparent cutout to JPG.
JPG has no transparency, so the clear area becomes white.

## Why doing this on your device matters

Photos that need a background removed are often personal: a portrait for an ID or a profile, a child, a product you have not launched, a document held in a hand.
Upload-based background removers have to receive the whole picture to do the job.
What happens to it afterwards depends on their policy, not on you.

Here the picture is opened by your browser and processed by a model stored on your device.
The line under each of my results read "No uploads", and the tool kept working with the network switched off.
That is something you can check for yourself, which is more than a privacy policy can offer.
The [privacy page](/privacy) explains what the site does and does not see.

## When to use something else

- **The cutout must be perfect.**
  For a printed advert or a product catalogue, use an image editor where you can paint the mask by hand.
  Use this tool for the first pass if you like.
- **Long loose hair or fur is the main feature.**
  The dandelion result is the warning.
  Dedicated matting tools and manual retouching do better.
- **You have hundreds of images.**
  This tool takes one picture at a time.
- **You want to remove an object, not the background.**
  That is a different job.
  [Remove Object](/ai/object-remove) fills in a painted area from its surroundings.
- **The photo is for an official form.**
  Requirements for background colour and size vary and change.
  Read the current official notice, and use [Photo and Signature for Forms](/image/form-photo) for the exact pixel and file size.

For a clear subject on a reasonably plain background, which covers most profile pictures and product shots, the result is ready in a few seconds and never leaves your device.
