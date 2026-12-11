---
{
  "title": "Remove Metadata From Word Documents and Excel Files",
  "description": "DOCX and XLSX files carry author names, company, comments, tracked changes and file paths. See what yours reveals and export a clean copy with no upload.",
  "date": "2026-12-11",
  "updated": "2026-12-11",
  "tag": "documents",
  "tools": ["doc-metadata", "doc-strip-metadata", "sheet-inspect"],
  "faqs": [
    ["Does saving a Word document as PDF remove the metadata?", "Not reliably. The author and title are often copied into the PDF's own properties. Check the PDF as well before you send it."],
    ["Are comments and tracked changes removed?", "No. Their text stays in the clean copy. Only the names and initials on them are replaced with a neutral 'Author'. Accept or reject changes and delete comments in Word first."],
    ["Will the cleaned file still open in Word or Excel?", "It is built to. The tool also removes the references to the parts it deletes, so the file does not point at missing pieces. Open the copy once to be sure before sending it."],
    ["Does it work on .doc, .xls or PowerPoint files?", "No. The tools accept .docx and .xlsx only. Save an old .doc or .xls in the newer format first."],
    ["What happens to macros?", "They are removed from the clean copy and are never run. If the workbook needs its macros to work, keep the original for that purpose."],
    ["Are hidden sheets deleted from an Excel file?", "No. Hidden sheets and their cells are kept. Inspect Workbook lists them so you can delete them in Excel yourself."]
  ]
}
---

To remove metadata from a Word document, open [Strip Document Metadata](/document/strip-metadata), add the .docx file, and download the clean copy.
The copy has the same text without the author, company, editing time, custom properties and other hidden details.
To see what a file reveals first, use [Inspect Document Metadata](/document/metadata).
Both run in your browser, so the document is not uploaded.

The same two tools work on Excel .xlsx files.

## What a DOCX or XLSX file carries besides its content

A .docx or .xlsx file is a ZIP archive with a set of small XML files inside.
One of them holds the text or the cells.
Others hold information about the file, and that is where the surprises are.

- **Core properties.** Author, the person who last saved it, title, subject, keywords, a description, the revision count, and the created and modified times.
- **App properties.** Company, manager, the template the file was based on, the total editing time, and the name and version of the program.
- **Custom properties.** Fields added by a company template or a document management system, such as a client name or a case number.
- **A thumbnail.** A small picture of the first page, saved by some programs.
- **Custom XML.** Extra data parts attached by templates and add-ins.
- **Comments and tracked changes.** The text of each one, who made it, their initials and the date.
- **Hidden sheets** in a workbook.
- **Paths and links.** The folder a workbook was last saved in, and links to other files. Both can contain a user name.
- **Macros.**

The person you send the file to can read all of this with ordinary tools.
A job applicant's CV can show whose template it was built from.
A quote can show the name of another client in a custom property.
A "final" contract can still hold the deleted wording in its tracked changes.

## See what your file reveals

1. Open [Inspect Document Metadata](/document/metadata).
2. Add a .docx or .xlsx file.
3. Press "Inspect Document Metadata".
4. Read the report in the "Preview" box, or press "Download" to save it as a JSON file.

The page notes "Inspection only. Files are never executed."
The file is read as a ZIP archive.
No macro is run and no link is opened.

The report has three parts.
`summary` gives the author, the last editor, the dates, the company, the program, and a list called `peopleNamed`.
`properties` lists every core, app and custom property.
`hidden` counts comments and tracked changes, and lists review authors, custom XML parts, a thumbnail, hidden sheets, local paths, linked files, external links, embedded files and macros.

### What a test document gave away

I ran it on a 7.4 KB test report made to look like a real office document.
The report showed:

- three people by name: the author, the person who last saved it, and a manager
- the company name
- the template name, `Confidential-Template.dotm`
- revision 17 and a total editing time of 412 minutes
- keywords that read "secret, budget, Q3"
- two custom properties, a client name and a case number
- 1 comment and 2 tracked changes, with the reviewer's name
- 1 custom XML part and a thumbnail
- 1 external web link

None of that is visible on the page when the document is opened normally.

### For spreadsheets, also run Inspect Workbook

[Inspect Workbook](/document/workbook-inspect) answers a different question: what is in this workbook that I cannot see?

1. Open [Inspect Workbook](/document/workbook-inspect) and add an .xlsx file.
2. Press "Inspect Workbook".
3. Read the report.

On a 5.7 KB test workbook it listed 3 sheets, one of them with `"visibility": "hidden"`.
It reported 5 formula cells on the first sheet, 1 defined name, and 1 link to another workbook, with the note "This workbook refers to other workbooks. Those links were not followed."
It also repeats the document properties, so you see the author and company here too.

Formulas are not recalculated.
The report shows the last saved results and says so.

## Remove the metadata

1. Open [Strip Document Metadata](/document/strip-metadata).
2. Add the .docx or .xlsx file.
3. Press "Strip Document Metadata".
4. When you see "All done. All yours.", press "Download" or "Save As".

The clean copy is named after the original with `-clean` added, for example `rich-clean.docx`.
Your original file is not changed.

My test document went from 7.4 KB to 4.9 KB, mostly because the thumbnail and properties were gone.
The test workbook went from 5.7 KB to 4.8 KB.

### What is removed and what is kept

| In the file | In the clean copy |
| --- | --- |
| Author, last editor, title, subject, keywords, dates, revision count | Removed |
| Company, manager, template name, editing time, program version | Removed |
| Custom properties | Removed |
| Thumbnail | Removed |
| Custom XML parts | Removed |
| Macros | Removed |
| The list of people stored for comments | Removed |
| The link to the attached Word template | Removed |
| The saved folder path of a workbook | Removed |
| Names and initials on comments and tracked changes | Replaced with "Author" and "A" |
| Text of comments and tracked changes, and their dates | Kept |
| Hidden sheets, hidden rows and columns | Kept |
| Links to other files | Kept, but only the file name stays. The folder path is removed |
| Web links | Kept |
| Embedded files | Kept |
| The document text, cells, formulas and styles | Kept, unchanged |

The page states the same thing in one line under "Make it yours", ending with "Links to other files are kept, but their folder paths are removed: only the file name stays, so the link still works when that file sits next to this one."

### Check the clean copy

Put the clean copy back through [Inspect Document Metadata](/document/metadata).
For my test document the second report had empty core, app and custom properties, no thumbnail and no custom XML.
The only name left in `peopleNamed` was "Author".
It still counted 1 comment and 2 tracked changes, because their text is content and is left alone.

## What the tool does not remove, and what to do about it

Removing properties is safe to automate.
Removing content is a decision only you can make, so the tool leaves it to you.

**Tracked changes and comments.**
The deleted sentences and the margin notes are still in the clean copy.
Before stripping, open the document in Word, accept or reject every change, and delete the comments.
Word's own Document Inspector, found under File, Info, Check for Issues, can remove them in one pass.

**Links to other files.**
A link to another file is kept, but the folder it points into is not.
The test workbook had its saved folder path, `C:\Users\asha.rao\Documents\Finance\`, and a link to another workbook at `file:///C:/Users/asha.rao/Budget.xlsx`.
After stripping, the saved folder path was gone and the link pointed at `Budget.xlsx` alone, with no drive, folder or user name.
In the report on the clean copy `localPaths` was empty and `linkedFiles` listed `Budget.xlsx`.
Excel looks for a file linked this way in the same folder as the workbook, and the values it last read from it are still stored in the cells.
The name of the linked file is still there, and so are web links, listed under `externalLinks`.
If either should not be seen, break those links in Excel's link manager and run the file through again.

**Hidden sheets.**
A hidden sheet is one right-click away from being shown.
Delete it in Excel if the recipient should not have it.

**Hidden text, headers, footers and embedded files.**
These are part of the content and are kept.

**The file name.**
`Quote_v7_after_Ravi_comments.docx` says plenty before the file is opened.

## When to use something else

- For old .doc and .xls files, or PowerPoint, save in a current format first or use the Document Inspector in the Office program itself.
- If the recipient only needs to read the document, send a PDF instead of the Word file. Then check the PDF too, with [View PDF Metadata](/pdf/metadata), because the author name often carries over.
- If a workbook depends on macros, the clean copy will not behave the same way. Clear the properties inside Excel instead.
- If your organisation has a rule for cleaning documents before release, follow that process. This tool is a quick personal check, not a compliance system.

A good routine before sending any Office file outside your team: inspect it, fix the content issues in Word or Excel, strip it, and inspect the clean copy once more.
