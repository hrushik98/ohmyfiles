---
{
  "title": "Compare Two PDF Files and Find Every Difference",
  "description": "Find what changed between two versions of a PDF: changed words highlighted, page differences marked in colour, and a report to share. No upload needed.",
  "date": "2026-12-11",
  "updated": "2026-12-11",
  "tag": "pdf",
  "tools": ["pdf-compare", "pdf-extract-text"],
  "faqs": [
    ["Can it compare two scanned PDFs?", "The Differences view works on scans, because it compares how pages look. Text changes needs selectable text, so run OCR PDF on both scans first if you want a word-by-word comparison."],
    ["Why does one small edit make the whole rest of the page red and blue?", "When a line is added or removed, everything below it moves. The Differences view compares positions, so moved lines count as changed. Use Text changes to see the actual edit."],
    ["Does Compare PDF change my files?", "No. Both PDFs are only read. The report is a new PDF, and your files stay as they were."],
    ["Can I compare more than two PDFs at once?", "No. Only the first two PDFs in the list are compared. Use the arrow buttons next to the files to choose which two."],
    ["Are my documents uploaded?", "No. Both PDFs are rendered and compared in your browser, so they never leave your device."]
  ],
  "related": ["make-a-scanned-pdf-searchable-with-ocr", "merge-pdf-files-without-uploading"]
}
---

To compare two PDF files, open [Compare PDF](/pdf/compare), choose the old version and the new version, and page through them.
Changed words are struck through and highlighted in the Text changes view, and the Differences view marks everything that moved on the page in red and blue.
Press Compare PDF to download a report that lists which pages differ and shows each one marked up.
Both files stay on your device.

## How to compare two PDFs

1. Open [Compare PDF](/pdf/compare).
2. Choose the two PDFs. The first in the list is **A**, the older version, and the second is **B**, the newer one. Use the arrow buttons next to the files to swap them.
3. Read the status line above the pages. It says either "These pages differ" with how much of the page changed, or "No visible differences on these pages."
4. Switch between the three views: **Side by side**, **Differences** and **Text changes**.
5. Use the ‹ and › buttons on each file's card to move through the pages. A and B have their own buttons, so you can line up page 3 of one with page 4 of the other.
6. Press **Compare PDF** if you want a report to save or send, then **Download**.

## A worked example: two versions of an agreement

I made a 2-page service agreement and a revised 3-page version with four edits:

- the price changed from 1,20,000 to 1,35,000 rupees,
- the payment term changed from 30 to 45 days,
- one sentence was deleted from page 2,
- a new page 3, an annexure, was added.

**Page 1.** The status line said "These pages differ: under 0.1% of the page changed."
In Text changes, "1,20,000" and "30" were struck through and "1,35,000" and "45" were highlighted next to them.
That small percentage is worth noticing: a changed price touches a tiny part of the page, so never treat a low number as "nothing important".

**Page 2.** Text changes showed the deleted sentence struck through and nothing else.
The Differences view looked much busier, for a reason explained below.

**Page 3.** The annexure only exists in B, and the report says so.

**The report.** Compare PDF made a 4-page report in 0.8 seconds, 83.5 KB in size.
Its first page names both files with their page counts, says "3 of 3 pages differ.", and then gives one line per page:

- Page 1: Differences found (under 0.1% of the page changed)
- Page 2: Differences found (0.6% of the page changed)
- Page 3: Only in agreement-v2.pdf

The next pages show each page pair with the differences marked.
I also compared the agreement with an identical copy of itself, and the status read "No visible differences on these pages."

## The three views, and when to use each

| View | What it shows | Best for |
| --- | --- | --- |
| Side by side | Page A and page B next to each other | Reading both versions in full |
| Differences | Both pages laid over each other: red is only in A, blue is only in B, grey is the same | Spotting any change, including images, stamps and signatures |
| Text changes | The page's text, with removed words struck through and added words highlighted | Finding exactly which words changed |

### How the Differences view works

Both pages are drawn as pictures at the same size, then compared pixel by pixel.
Where a pixel is dark only in A, it is painted red.
Where it is dark only in B, it is painted blue.
Where both agree, it is grey.

This catches changes that text comparison cannot see: a new signature, a different logo, a moved stamp, a changed chart.
It also works on scanned documents, which have no text at all.

Its weak point is movement.
When a line is added or deleted, every line below it shifts up or down.
On my page 2, deleting one sentence made all the lines under it show as red and blue, even though their words were unchanged.
When you see a block of overlapping red and blue text, switch to Text changes to find the real edit.

### How Text changes works

Text changes reads the selectable text of the two pages and lines up the words, the same way a document editor's track changes does.
Words that are only in A are struck through, and words that are only in B are highlighted.
Because it compares words, not positions, lines that only moved do not show as changed.

It needs text to compare.
On two scanned pages it says "Neither page has selectable text. Scanned pages can only be compared visually."
Run both files through [OCR PDF](/pdf/ocr) first, then compare the searchable copies.

## Comparing the full text of long documents

Compare PDF works page by page.
For a long contract where one added paragraph pushes everything onto later pages, it is often easier to compare the whole text at once.

Open [Extract PDF Text](/pdf/extract-text), choose both PDFs, and press **Extract PDF Text**.
You get one text file per PDF, with every page marked, such as `--- Page 1 ---`.
For my two agreements this took 0.8 seconds.
Any text comparison program, or the compare feature of a code editor, can then show the changes across the whole document.
For the agreements, a line-by-line comparison of the two text files listed exactly the four edits and nothing else.

## Limits to know

- **Two files at a time.** If you select more, only the first two are compared, and the page tells you so.
- **Pages are matched by number in the report.** If B has an extra page in the middle, every later page in the report is compared with the wrong partner. In the page viewer you can line pages up yourself with the ‹ and › buttons.
- **Moved content counts as changed.** A paragraph moved to another place shows as removed in one spot and added in another.
- **Locked files need unlocking first.** A password-protected PDF cannot be read until you remove the password with [Unlock PDF](/pdf/unlock).

## Why compare on your own device

The documents people compare are usually the ones that matter most: a contract before signing, a revised offer letter, an updated policy.
Upload-based comparison services need both versions on their servers to do the work.
Compare PDF draws and compares the pages in your browser, and the report is built there too.
With the PDF tools downloaded from **Offline ready**, it works with no internet connection at all.
