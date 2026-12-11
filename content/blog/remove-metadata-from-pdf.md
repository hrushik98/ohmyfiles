---
{
  "title": "How to Remove Metadata from a PDF (Author, Dates, XMP)",
  "description": "See the author, software and dates hidden in a PDF, then remove them in your browser. What the Info dictionary and XMP hold, and what stays behind.",
  "date": "2026-12-11",
  "updated": "2026-12-11",
  "tag": "privacy",
  "tools": ["pdf-metadata", "doc-strip-metadata", "image-metadata"],
  "faqs": [
    ["Does removing metadata change how the PDF looks?", "No. The document information, the XMP blocks and the names and dates on comments are dropped, and every page, font and image stays exactly the same. Only if you also tick Also delete comments and attached files do the comment icons and highlights disappear from the pages."],
    ["Why is the modified date still there after I remove metadata?", "The engine behind the tool, qpdf, deliberately keeps the modification date when it removes the document information. It is the one field that survives, and it shows when the file was last saved, not who saved it."],
    ["Can I remove metadata from a password-protected PDF?", "Not directly. The tool says: This PDF is password protected. Unlock it first with Unlock PDF. Unlock it, remove the metadata, then protect the clean copy again if you need to."],
    ["Does a password hide the metadata?", "From outsiders, yes. A PDF protected with AES-256 encrypts its title, author and XMP along with the pages. Anyone who has the password still sees them, so remove metadata before you protect a file you are sending."],
    ["My PDF came from Word. Should I clean the Word file or the PDF?", "Both is safest. Clean the .docx first so comments and tracked-change authors do not reach the PDF, then remove the metadata from the exported PDF."]
  ],
  "related": ["password-protect-a-pdf", "remove-password-from-pdf"]
}
---

To remove metadata from a PDF, open [View PDF Metadata](/pdf/metadata), set **Action** to **Remove metadata (download a clean copy)**, press **Remove PDF Metadata** and download the clean copy.
That removes the title, author, subject, keywords, creation date, the software names, every XMP block and the names and dates on comments, without changing a single page.
Check the report first with **View metadata** to see what your file was carrying, including comments and attached files, and tick **Also delete comments and attached files** if those should go too.

## What PDF metadata is, and where it hides

Every PDF can carry information about itself that you never see on the page.
It is stored in two separate places, and a good cleanup has to deal with both.

### The Info dictionary

This is the original, simple metadata store, a short list of named fields:

| Field | What it usually holds |
| --- | --- |
| Title | Often the first heading, or the name of the Word file it came from |
| Author | The name of the account that made the document |
| Subject and Keywords | Whatever someone typed in the document properties |
| Creator | The program the document was written in |
| Producer | The program or library that turned it into a PDF |
| CreationDate and ModDate | When the PDF was made and last changed, often to the second, with a time zone |
| Custom fields | Anything a program chose to add, such as a company name or a document number |

Custom fields are the ones people forget.
They do not appear in most "document properties" windows, but anyone with a PDF inspector can read them.

### XMP metadata

XMP is a block of XML stored inside the PDF.
It can repeat everything in the Info dictionary, and add more: editing history, internal document IDs, the names of every tool the file passed through.

The two stores are independent.
A program can update one and forget the other, so they can disagree.
In one of our test files the Info dictionary named one author and the XMP block named a different one.
Clearing only the fields you can see in a PDF reader's properties window can therefore leave the other copy in place.

## How to see what a PDF is hiding

1. Open [View PDF Metadata](/pdf/metadata).
2. Select the PDF or drop it on the page.
3. Leave **Action** on **View metadata**.
4. Press **View PDF Metadata**, then **Download**.

You get a text report named after your file, such as `offer-letter-metadata.txt`.
It lists Title, Author, Subject, Keywords, Creator, Producer, Created and Modified, then any custom fields, the page count, the first page size in points and millimetres, the PDF version, whether it is encrypted, and the full XMP block.
It also counts the comments, names each attached file with its size, and says where any other XMP blocks sit, such as "On page 1".
Each comment is listed with its page, its type, who wrote it, when, and its text.
Fields that are empty show "(not set)".
Your PDF is not changed.

If a PDF opens without a password but has print or copy restrictions, the report still shows its real values, and the Encryption line says "Opens without a password, with editing or copying restrictions".

## How to remove metadata from a PDF

1. Open [View PDF Metadata](/pdf/metadata) and select the PDF.
2. Set **Action** to **Remove metadata (download a clean copy)**.
3. To delete the comments and attached files as well, tick **Also delete comments and attached files**.
4. Press **Remove PDF Metadata**.
   The button name follows the action you chose.
5. Press **Download**.
   The clean copy ends in `-no-metadata.pdf`.

The result screen says what was removed and what was kept, for example "Removed document information, all XMP metadata, comment authors and dates · Kept 1 comment and 1 attached file".
Both metadata stores are handled in one step.

The file usually gets smaller.
A 2.8 KB one-page test letter became 1.2 KB, or 0.9 KB with the comments and attachment deleted too, and a 1.9 KB three-page test file became 1.3 KB.
Each run took about a tenth of a second in Chromium on a Mac mini with an M4 chip.

A PDF that opens without a password but blocks printing or copying keeps those restrictions in the clean copy.

## What we removed, and what stayed behind

We built a one-page test letter that carries metadata in every place we could think of, ran it through Remove, and searched the clean copy for each piece.

| Hidden data in the test letter | After Remove | With "Also delete comments and attached files" |
| --- | --- | --- |
| Title "Offer letter - draft 3" | Removed | Removed |
| Author "Priya Sharma" in the Info dictionary | Removed | Removed |
| Creator and Producer software names | Removed | Removed |
| Creation date | Removed | Removed |
| Document-level XMP block | Removed | Removed |
| An XMP block attached to the page itself | Removed | Removed |
| The commenter's name and date on a sticky note | Removed | Removed |
| The sticky note and its text | Kept | Removed |
| An attached file, `salary-notes.csv` | Kept | Removed |
| Last-modified date | Kept | Kept |

### Comments and annotations

Every comment, highlight and sticky note stores the name of the person who made it and when.
Remove clears those names and dates but keeps the comments themselves, because they are part of what the reader sees.
Tick **Also delete comments and attached files** to delete them, with their pop-ups.
Links and form fields are not comments, so they always stay.

### Attached files

PDFs can carry other files inside them, such as a spreadsheet or an earlier draft.
The report names each one with its size.
They are kept unless you tick **Also delete comments and attached files**.

### The last-modified date

qpdf, the engine behind this tool, deliberately keeps the modification date when it removes the document information.
It reveals when the file was last saved, but not by whom or with what.

### Images inside the PDF

Removing metadata does not re-encode pictures.
A photo placed in a document keeps any camera details it carried.
Clean photos with [Remove Image Metadata](/image/remove-metadata) before you put them in the document.

### The words on the page

Names in headers and footers, and text hidden under a white box, are content, not metadata.
To make content unrecoverable, use [Redact PDF](/pdf/redact), which turns pages into images.

## Clean the source file too

Most PDFs start life as a Word, Excel or PowerPoint file, and those carry their own metadata: author, company, revision count, comments and tracked changes with names on them.
Some of it ends up in the PDF on export.

The cleanest workflow is:

1. Run the original through [Strip Document Metadata](/document/strip-metadata).
   It removes document properties and macros, and replaces names on comments and tracked changes with "Author".
2. Export to PDF.
3. Run the PDF through Remove metadata here.
4. If it needs a password, protect it last with [Protect PDF](/pdf/protect).
   A password does not remove metadata, it only hides it from people who do not have the password.

## Why do this in your browser

A file with sensitive metadata is usually a file with sensitive content.
Upload-based metadata removers have to receive the whole document to clean it.

OhMyFiles reads and rewrites the PDF inside your browser tab, using qpdf compiled to WebAssembly.
The file never leaves your device.
While testing for this article we watched every network request the page made, and none of them carried the file.
After you download **PDF tools** once from **Offline status** at the top of the page, it works without an internet connection.
The [privacy page](/privacy) has the details.

## Limits

- Password-protected PDFs must be unlocked first.
  See [how to remove a password from a PDF](/blog/remove-password-from-pdf).
- One PDF at a time.
- The last-modified date and any camera details inside images are kept, and so are comments and attached files unless you tick the box, as tested above.
