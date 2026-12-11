---
{
  "title": "Make a Scanned PDF Searchable With OCR, Even Offline",
  "description": "Turn a scanned PDF or a photo of a page into a PDF you can search and copy from. What OCR adds, how accurate it is, and how to run it without uploading.",
  "date": "2026-12-11",
  "updated": "2026-12-11",
  "tag": "pdf",
  "tools": ["pdf-ocr", "pdf-extract-text"],
  "faqs": [
    ["Does OCR change how my scanned pages look?", "No. The original page images are kept as they are. OCR adds an invisible layer of text on top, so the file grows only a little. A one-page letter went from 80.7 KB to 84.9 KB."],
    ["Which languages can OCR PDF read?", "English, Spanish and French. Pick the language of the document before you start. With the wrong language, accented letters are often read wrongly."],
    ["Can it read handwriting?", "It is built for printed text. A neat handwriting-style typeface came back with 14 of 15 words right in my test, but real handwriting varies far more, so check the result before you rely on it."],
    ["Is there a page limit?", "Yes. One job can handle up to 50 pages. Split a longer scan with Split PDF, run OCR on each part, then join the results with Merge PDF."],
    ["Do I need the internet for OCR?", "Only the first time, to download the language data. After you download the OCR pack from Offline ready, OCR works with no connection at all."]
  ],
  "related": ["compare-two-pdf-files", "why-are-pdf-files-so-large"]
}
---

To make a scanned PDF searchable, run it through OCR (optical character recognition), which reads the text in the page images and adds it to the PDF as an invisible layer.
Open [OCR PDF](/pdf/ocr), choose your scan, pick the document's language and press OCR PDF.
You get a new PDF that looks exactly like the scan, but you can search it, select words and copy them.
Everything runs in your browser, so the document is never uploaded.

## How to make a scanned PDF searchable

1. Open [OCR PDF](/pdf/ocr).
2. Choose your file. It can be a scanned PDF, or a photo or scan saved as JPG, PNG or WebP.
3. Under **Language**, pick English, Spanish or French to match the document.
4. Press **OCR PDF** and wait for the pages to be read.
5. Press **Download** to save the new file. Its name ends in `-searchable.pdf`, and your original file is left untouched.

The first time you use OCR, the browser downloads the language data it needs.
For English that is about 10 MB, plus about 3.7 MB for the OCR engine itself.
The page says so before you start: a note above the button read "One-time download: 14.2 MB" for English on my first visit.
After that, the files are cached and later runs start straight away.

In my tests, a one-page letter scanned at 150 DPI took 1.9 seconds on the first run, including that download.
Later runs on one- and two-page scans took between 1.3 and 1.5 seconds.

## What OCR actually adds to a PDF

A scanner or a phone camera does not record words.
It records a picture of the page, made of pixels.
A PDF made from a scan is a set of those pictures, one per page, so to the computer there is no text in it at all.
That is why you cannot search a scanned PDF, select a sentence, or copy a number out of it.

OCR looks at the picture, finds the shapes of letters, and works out which words they are.
OCR PDF then writes those words into the PDF as an invisible text layer, placed exactly over the words in the image.
You still see the original scan, but when you search or drag across a line, you are working with the hidden text.

This has two useful results.
The page keeps its original look, signatures and stamps included, because the image is not redrawn.
And the file barely grows: my one-page letter went from 80.7 KB to 84.9 KB, an extra 4.1 KB for the whole text layer.

To check whether a PDF already has text, try [Extract PDF Text](/pdf/extract-text) on it.
On my scanned letter it stopped with a clear message: "This PDF has no selectable text. It may be a scan or a photo of a page - use OCR PDF to read the text in it."
On the OCR result it saved all 71 words of the letter, line by line, in 0.3 seconds.

## Why the language setting matters

The language data is what lets OCR guess the right word when a letter is unclear.
It knows which letters exist in that language, which accents are used, and which words are common.

I scanned a French line, "Le château est très élégant. Où est la forêt?", and ran it twice.
With English selected, every word was found, but 4 of the 5 accented words came out wrong: "chateau", "trés", "Ou" and "forét".
With French selected, the whole line came back exactly right.

So always pick the language the document is written in.
If a document mixes languages, pick the main one and check the other parts by eye.

## How accurate is OCR?

On clean printed text, very accurate.
Here is what I measured, using documents where I knew every word in advance.

| Test document | Words read correctly | What went wrong |
| --- | --- | --- |
| Printed letter, scanned at 150 DPI | 71 of 71 | Nothing |
| Same letter at 75 DPI, low quality JPEG, slightly blurred | 70 of 71 | "year" read as "vear" |
| Two-page scan with large bold headings | 12 of 13 | "Signed" read as "Sighed" |
| A neat handwriting-style typeface | 14 of 15 | "milk" read as "mili" |

The mistakes look like this: one letter swapped for a similar shape.
A search for "year" would miss the page where OCR wrote "vear".
For a contract, an invoice or anything you will quote, read the numbers and names in the result against the scan.

What helps accuracy:

- **Scan at 300 DPI if you can.** OCR PDF reads each page at up to 300 DPI, but it cannot add detail the scan never had.
- **Keep the page straight and flat.** Text that runs sideways on the page is not turned upright, so it comes back as nonsense.
- **Avoid heavy JPEG compression.** Blocky edges around letters cause most single-letter mistakes.
- **Use good light for phone photos.** Shadows across the page hide letters. OCR PDF does turn a phone photo the right way up when the photo says it was taken sideways.

## When to use something else

OCR is the right tool when the text is only in the pictures.
Some situations need a different tool or a different expectation.

- **The PDF already has text.** If you can select words in it, OCR adds nothing. Use [Extract PDF Text](/pdf/extract-text) to get the text out.
- **More than 50 pages.** Split the scan with [Split PDF](/pdf/split), run OCR on each part, then join the parts with [Merge PDF](/pdf/merge).
- **The file is too large to send.** OCR keeps the original images, so it will not make a scan smaller. Run the result through [Compress PDF to Size](/pdf/compress-to-size) afterwards. It recompresses the images and keeps the invisible text: my OCR'd letter went from 84.9 KB to 43.2 KB with all 71 words still searchable.
- **A very small size target.** If a target can only be reached by turning pages into plain images, the text layer is lost. Untick "If needed, turn pages into images to reach the size" before you start, and the tool tells you the smallest size it can reach with the text kept.
- **You want to find what changed between two scans.** Run OCR on both, then use [Compare PDF](/pdf/compare) and its Text changes view.
- **Tables and layouts.** OCR keeps the words in their places on the page, but it does not turn a scanned table into a spreadsheet.

## Using OCR without an internet connection

OCR PDF runs completely on your device, and nothing is sent anywhere while it works.
The only thing it needs from the internet is the language data and engine, which are downloaded the first time.

To use it offline, for example on a flight or in an office with no Wi-Fi, open **Offline ready** at the top of any page.
Download **PDF tools** and **OCR Language Packs**.
The panel shows the size of each download before you start.
Once both say they are cached, OCR PDF works with the connection switched off.

Because the files stay on your device, this is also the safer choice for documents like bank statements, ID scans and medical letters, which should not go to an upload service.
