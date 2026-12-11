# Writing for the OhMyFiles blog

Every article is one Markdown file in `content/blog/`.
The file name is the URL: `content/blog/compress-pdf-to-200kb.md` becomes `https://ohmyfiles.com/blog/compress-pdf-to-200kb`.
The build turns each file into a static page with structured data, adds it to the sitemap and the feed, and links it from the tools it mentions.

Run `node scripts/blog.mjs --check` before you hand an article in.
It must print `OK`.

## File format

The file starts with a JSON block between two `---` lines, then the article body in Markdown.

```markdown
---
{
  "title": "How to Compress a PDF to 200 KB for Online Forms",
  "description": "Get a PDF under 200 KB for a job or exam form without uploading it. What actually makes PDFs large, and the steps that shrink them safely.",
  "date": "2026-12-11",
  "tag": "forms",
  "tools": ["pdf-compress-size", "pdf-compress"],
  "faqs": [
    ["Will the text still be readable at 200 KB?", "Yes for most documents. Text stays as text. Only the pictures inside the PDF are made smaller."],
    ["Is my PDF uploaded anywhere?", "No. The file is processed in your browser and never leaves your device."],
    ["What if the PDF cannot reach 200 KB?", "The tool tells you the smallest size it could reach instead of returning a broken file."]
  ],
  "related": ["why-are-pdf-files-so-large"]
}
---

Opening paragraph that answers the question straight away.

## First section

Body text.
```

| Setting | Rule |
| --- | --- |
| `title` | 20 to 65 characters. Say what the reader gets. Put the main search phrase near the start. |
| `description` | 110 to 160 characters. This is the text under the link in Google. |
| `date` | `YYYY-MM-DD`, the day it is published. |
| `updated` | Optional. `YYYY-MM-DD`, when the article was last changed in a way that matters. |
| `tag` | One of `pdf`, `images`, `audio-video`, `privacy`, `forms`, `documents`, `guides`. |
| `tools` | 1 to 6 tool ids from `src/tools/registry.json` (the `id` field, for example `pdf-merge`). The article shows on those tool pages. |
| `faqs` | 3 to 8 pairs of `["Question?", "Answer."]`. Plain text only. They become the FAQ section and FAQ structured data. |
| `related` | Optional. File names (without `.md`) of other articles. |

## Body rules

- Do not write a `#` heading. The title is the page heading. Use `##` for sections and `###` inside them. At least three `##` sections.
- 800 to 2600 words. Most articles should be 1000 to 1600.
- No raw HTML. No images from other sites.
- Link to pages of this site with a path, for example `[Compress PDF to Size](/pdf/compress-to-size)`. Every link is checked against the real pages.
- Link to every tool listed in `tools`, and to at least three different pages of this site in total.
- Never use the em dash. Use a plain dash or rewrite the sentence.
- Put each full sentence on its own line. Markdown joins them into paragraphs. A blank line starts a new paragraph.

## What a good article is

The reader arrived from a search with a job to do.
Answer the question in the first two or three sentences, then give the steps, then the background.

- **One search intent per article.** Pick the exact phrase someone would type ("compress pdf to 200kb", "is it safe to upload pdf online") and write the best page on the internet for it.
- **Real steps.** Open the tool in the app and follow your own steps. Use the exact names of buttons and settings as they appear on the page.
- **Real numbers.** If you say a file went from 1.4 MB to 190 KB, you ran it. Say what the file was.
- **Explain the why.** Why a PDF is large, why a photo gets rejected, what a password on a PDF actually protects. This is what makes the page worth ranking.
- **Honest limits.** Say what the tool cannot do and when another approach is better. Do not promise what the product does not do.
- **No filler.** No "in today's digital world". No "in conclusion". No sentence that could be removed without the reader noticing.
- **Plain words.** Short sentences. Write for someone filling in a form on a phone.

## Facts that must be right

- OhMyFiles processes files in the browser, on the user's device. Files are not uploaded. The one network request the app can make about your work is the optional "Say what you want to do" box on the home page, which sends only the typed sentence, never a file.
- It works offline after the needed pack is downloaded from "Offline ready".
- Three tools download a model the first time: Transcribe Audio (about 52 MB), Remove Background (about 96 MB) and OCR PDF (engine and language data, about 14 MB for English). Each tool page shows the exact size next to its button before the first run.
- Do not state the photo or document rules of an exam, bank or government body from memory. Use only the sizes that the preset pages in `src/tools/landings.json` already use, and tell the reader to confirm against the current official notice, because these rules change.
- Do not name or criticise specific competing products. Describe the category ("upload-based converters") instead.
- Do not invent statistics, studies, quotes or user counts.
