---
{
  "title": "Why Is My PDF So Large? What Takes the Space and How to Fix It",
  "description": "A PDF is large because of photos, embedded fonts or uncompressed pages. Measured examples of each, and which fix works for which cause, lossless or lossy.",
  "date": "2026-12-11",
  "updated": "2026-12-11",
  "tag": "pdf",
  "tools": ["pdf-compress", "pdf-compress-size", "pdf-extract-images"],
  "faqs": [
    ["Why is my PDF still large after compressing it?", "Usually because the space is taken by photos stored as JPEG at a high resolution. Lossless compression cannot shrink those. Use the Strong level of Compress PDF, which scales them down, or Compress PDF to Size when you need a specific size."],
    ["Will compressing make the text blurry?", "No. Text is stored as text, not as pixels, and stays sharp at any size. Only photos and scans lose detail when they are recompressed."],
    ["Can I keep the text selectable after compressing?", "Yes. Compress PDF never touches text. Compress PDF to Size keeps text as text unless the target can only be reached by turning pages into images. That option is ticked by default, so untick it if the text matters."],
    ["Why is my scanned PDF so much bigger than a typed one?", "A scan stores every page as a picture. A typed page stores only letters and positions, so it is far smaller."],
    ["Is it safe to compress a confidential PDF online?", "On OhMyFiles the PDF is compressed in your browser and never uploaded, so the file does not leave your device."]
  ],
  "related": ["merge-pdf-files-without-uploading", "make-a-scanned-pdf-searchable-with-ocr"]
}
---

A PDF is almost always large for one of three reasons: high resolution photos or scans inside it, a whole font file embedded in it, or page content that was saved without compression.
Photos are by far the most common cause.
In a 6-page report I built with two phone-sized photos, the photos were 99.9% of the 8.7 MB file.
The fix depends on the cause, so find the cause first, then pick the tool below.

## What is inside a PDF

A PDF is a container.
Each page is a short list of drawing instructions, and the instructions point to resources the page needs: pictures, fonts, and sometimes forms or attachments.
Around them sits the structure: a page list, a table of where every object is, and some metadata.

To see where the bytes go, I measured six PDFs object by object.

| PDF | Size | Images | Fonts | Page content | Structure |
| --- | --- | --- | --- | --- | --- |
| 6-page report with two 12 MP photos | 8.7 MB | 99.9% | 0% | under 0.1% | under 0.1% |
| 4 text pages with the full Arial font embedded | 416.2 KB | 0% | 99.5% | 0.2% | 0.3% |
| 20 text pages saved without compression | 320.8 KB | 0% | 0% | 87.5% | 12.5% |
| One-page letter scanned at 150 DPI | 80.7 KB | 98.4% | 0% | 0.1% | 1.5% |
| The same 4 text pages, standard font, compressed | 4.6 KB | 0% | 0% | 53% | 47% |
| 120 text pages, standard font, compressed | 24.8 KB | 0% | 0% | 49% | 51% |

The last two rows are the baseline.
Plain text is tiny: 120 pages of it took 24.8 KB.
Every large PDF in the table is large because of one heavy ingredient, and in each case that ingredient is more than 87% of the file.

## Cause 1: photos and scans

A photo from a phone camera is around 12 megapixels.
In my report, each photo was 4000 by 3000 pixels and took 4.3 MB.
It was shown about 17 cm wide on the page, which works out to 582 pixels per inch.
Print needs around 300, and a screen far less, so about half of every pixel row was never needed.

Scans work the same way.
Each scanned page is a picture, which is why a scanned document is so much larger than the same document typed.
A scan saved as a lossless image instead of JPEG is larger again: one such page in my tests was 1.7 MB on its own.

**How to tell:** open the PDF in [Extract Images](/pdf/extract-images).
It saves every picture in the file at its original size, so you can see how many there are and how big each one is.
For the report it returned two JPG files of 4.3 MB each, which accounts for nearly the whole file.

## Cause 2: embedded fonts

To show text in the exact typeface on any computer, a PDF can carry the font file with it.
Good exporters embed only the letters the document uses, called a subset, which is small.
Some embed the entire font file.

I made two copies of the same 4 text pages.
With a standard font, which PDF readers already have, the file was 4.6 KB.
With the full Arial font file embedded, it was 416.2 KB, and the font was 99.5% of it.
A font with many languages in it can be many megabytes.

**How to tell:** the PDF has little or no imagery but is still hundreds of KB or more.

## Cause 3: uncompressed pages and structure

Page content and structure can be stored compressed or uncompressed.
Some older tools and some scripts that generate PDFs skip compression.
My 20-page test file stored its page content uncompressed and weighed 320.8 KB for text alone.

**How to tell:** a text-only PDF is far larger than about 1 KB per page, which is what my compressed text pages needed.

## Lossless and lossy compression

There are two kinds of compression, and they fix different causes.

**Lossless compression** stores the same information in fewer bytes, like a ZIP file.
Nothing changes in what you see.
It works very well on text, page content and structure, and on images that were stored without compression.

**Lossy compression** throws away detail you are unlikely to notice: fewer pixels for an oversized photo, or stronger JPEG compression.
It is the only way to make photos much smaller.
Done sensibly, the result still looks the same on screen and prints well.
Text is never affected, because text is not made of pixels.

## Which tool fixes which cause

I ran each test file through both compression tools.

| Test file | [Compress PDF](/pdf/compress) | [Compress PDF to Size](/pdf/compress-to-size) |
| --- | --- | --- |
| Report with photos, 8.7 MB | 1.3 MB with Strong (85.5% smaller), unchanged with Light and Balanced | 183.3 KB with the 200 KB target, text still selectable |
| Uncompressed text, 320.8 KB | 29.1 KB with Balanced (91% smaller) | Not needed |
| Scan stored losslessly, 1.7 MB | 1.7 MB with Balanced, 162.6 KB with Strong | Not needed |
| Full font embedded, 416.2 KB | 416.1 KB (107 bytes saved) | Not needed |

### Compress PDF: lossless first

[Compress PDF](/pdf/compress) has three levels under **Compression level**.
**Light** and **Balanced** are lossless: they recompress page content and rebuild the structure more tightly.
That took my uncompressed 20-page file from 320.8 KB to 29.1 KB, with every word still selectable.

**Strong** also converts images that were stored losslessly into JPEG.
That took the lossless scan from 1.7 MB to 162.6 KB.
It also scales photos that are already JPEG down to at most 2400 pixels on the long side and saves them again as JPEG.
On the photo report that took the 8.7 MB file to 1.3 MB, with each photo stored at 2400 by 1800 pixels.
Light and Balanced kept the original of that report and said "Already compact, original kept".
If a file cannot be made smaller, you get your original back unchanged instead of a bigger file.

### Compress PDF to Size: for photos and size limits

[Compress PDF to Size](/pdf/compress-to-size) asks for a target, such as [200 KB](/pdf/compress-to-200kb) or [1 MB](/pdf/compress-to-1mb), and finds the best quality that still fits.
It resamples oversized photos and recompresses them, and keeps text as text.
The 8.7 MB report came out at 183.3 KB in 1.8 seconds with the 200 KB target, with each photo resized to 1875 by 1406 pixels.
With the 1 MB target it came out at 1012.4 KB, and the photos kept 2938 by 2203 pixels.

Below the target box is the option "If needed, turn pages into images to reach the size (text will no longer be selectable)", and it is ticked when the page opens.
It is only used when recompressing the pictures is not enough.
The result then says "Pages converted to images", and whether a text layer was removed.
If you need the text, untick it before you start.
The tool then stops and tells you the smallest size it could reach, for example "The smallest we could make this PDF is 52 KB, which is still above 30 KB."


### Fonts: fix it where the PDF was made

Neither tool removes an embedded font, because the text needs it to display.
My font test saved only 107 bytes.
The real fix is at the source: export again with font subsetting switched on, or with a standard font.

## A quick way to decide

1. Is the PDF mostly photos or scans? Use Compress PDF on Strong, or [Compress PDF to Size](/pdf/compress-to-size) when a form sets a limit.
2. Is it mostly text but still large? Try [Compress PDF](/pdf/compress) on Balanced first.
3. Was it scanned and saved losslessly, for example as PNG? Try Compress PDF on Strong.
4. Still large with little imagery? Check how it was exported. It probably embeds whole fonts.

All of this runs in your browser, so the PDF is never uploaded, which matters when the large file is a bank statement or a set of signed scans.
