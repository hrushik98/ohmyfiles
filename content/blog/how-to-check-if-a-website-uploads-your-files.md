---
{
  "title": "How to Check if a Website Uploads Your Files",
  "description": "A five minute test with the browser's Network tab and airplane mode that shows whether a 'no upload' file tool really keeps your file on your device.",
  "date": "2026-12-11",
  "updated": "2026-12-11",
  "tag": "privacy",
  "tools": ["pdf-merge", "pdf-protect", "image-metadata"],
  "faqs": [
    ["Can I do this check on a phone?", "The airplane mode test works on any phone. The Network tab needs a desktop browser, or a phone connected to a computer for remote debugging."],
    ["What does an upload look like in the Network tab?", "A request with the method POST or PUT whose size is close to the size of your file, sent at the moment you add the file or press the button."],
    ["Could a site upload my file later, after I go back online?", "Yes, a page can queue data and send it later. That is why the offline test should be paired with the Network tab check, and why you should close the tab before reconnecting when you test an unknown site."],
    ["Does a blocked or red request mean my file was sent?", "No. A blocked request never left the browser. Look at the method and the payload of the requests that succeeded."],
    ["Why does the tool still make requests while it works?", "A browser-based tool has to download its own program files, such as scripts and WebAssembly. Those are GET requests that bring data to you. They carry nothing from your file."],
    ["Do I need to repeat the check every time?", "No. Check once for a site you plan to rely on, and again if a document is very sensitive or the site has clearly changed."]
  ],
  "related": ["are-online-pdf-converters-safe"]
}
---

To check whether a website uploads your files, open the browser's developer tools, go to the Network tab, process a file, and look for a POST or PUT request whose size matches your file.
Then load the tool, switch the internet off, and run it again.
If no large request goes out and the tool still finishes offline, the file was processed on your device.

Both tests take about five minutes and work on any site, including this one.
Below are the exact steps, what the results mean, and what I saw when I ran them on OhMyFiles.

## Test 1: watch the Network tab

The Network tab lists every request a page makes.
An upload cannot hide from it, because sending a file to a server is a request like any other.

1. Use a desktop browser. Chrome, Edge, Firefox and Safari all have a Network tab.
2. Open the tool's page, then open developer tools with F12, or Ctrl+Shift+I on Windows and Linux, or Cmd+Option+I on a Mac.
3. Click the "Network" tab.
4. Turn on "Preserve log" (called "Persist Logs" in Firefox) so the list is not cleared if the page moves on.
5. Clear the list, so everything you see from now on was caused by your file.
6. Add a test file that is large enough to notice. A few megabytes is good. Do not use a private document for the test.
7. Run the tool and wait until the result is ready, then download it.
8. Read the list.

### What to look for

Sort or scan the "Method" column.
If the column is hidden, right-click the table header and enable it.
In Chrome and Edge you can type `method:POST` into the filter box to show only POST requests.

| What you see | What it means |
| --- | --- |
| POST or PUT with a size close to your file | The file was uploaded |
| POST with a few hundred bytes | Something small was sent, often analytics. Click it and read the "Payload" tab |
| Only GET requests for scripts, `.wasm` files, fonts | The page fetched its own program. Nothing from your file went out |
| Rows starting with `blob:` | A local preview or download made inside the browser. Not network traffic |
| A row under the "WS" filter with messages | A WebSocket. Open it and check the size of the messages sent |

Click any request you are unsure about.
The "Headers" view shows where it went.
The "Payload" or "Request" view shows what was sent.
An upload shows the file there, usually as form data with your file name.

Check the file name too.
Type part of your file's name into the filter or search box.
A site can process the file locally and still report its name to an analytics service.

### An upload-based tool looks different

On a tool that processes files on a server you will see the opposite pattern.
A large POST or PUT appears as soon as you add the file, a progress bar tracks it, and the result arrives as a download from the server.
That is not hidden or dishonest.
It is how those services work, and the test simply makes it visible.

## Test 2: switch the internet off

If the work really happens on your device, the tool does not need a connection once its program has loaded.

1. Open the tool's page while online and let it finish loading.
2. If the site has an offline or install option, use it first so the program files are saved.
3. Turn on airplane mode, or switch Wi-Fi off. On a desktop you can also choose "Offline" in the throttling menu of the Network tab.
4. Add a file and run the tool.
5. If you are testing a site you do not know, close the tab before you reconnect.

A tool that needs a server will fail or hang at this point.
A tool that works locally will finish and hand you the result.

### What the offline test does not prove

A tool that fails offline is not proven to upload.
It may only have needed to download a program file it had not fetched yet.
The Network tab tells you which one it was.

A tool that works offline is not proven to stay silent.
A page could save something and send it when the connection returns.
That is why step 5 matters for unknown sites, and why the two tests belong together.

## What I saw when I ran both tests on OhMyFiles

I ran these checks on the live site on 11 December 2026, in a fresh Chromium profile driven by a script that recorded every request.
The files were test files, not real documents.

### Network recording

| Tool and input | Requests after adding the file | POST or PUT | Bytes sent in request bodies |
| --- | --- | --- | --- |
| [Merge PDF](/pdf/merge), a 23.2 MB PDF and a 6.3 KB PDF | 9 | 0 | 0 |
| [Protect PDF](/pdf/protect), a 23.2 MB PDF | 10 | 0 | 0 |
| [Remove Image Metadata](/image/remove-metadata), a 934.0 KB JPG | 5 | 0 | 0 |
| Strip Document Metadata, a 7.4 KB DOCX | 2 | 0 | 0 |

Every one of those requests was a GET.
They fetched the tool's worker script, the qpdf engine files (`qpdf-core.mjs` and `qpdf-core.wasm`) for Protect PDF, and `/offline-pack.json`, which is the list of files the site can save for offline use.
The rest were `blob:` rows for the local preview.
Pressing "Download" caused no network request at all, because the result was already in the browser.

Loading a tool page for the first time made 164 requests, all GET, because the site saves its core files for offline use on the first visit.

One row needs explaining, because you will see it too.
The page tried to load an analytics script from `static.cloudflareinsights.com`, which is added by the network that serves the site.
The browser blocked it, because the site's own Content-Security-Policy only allows scripts from ohmyfiles.com.
It shows as a blocked request with an error in the Console.
It carried no request body, and it never ran.

The only POST I could produce was on the home page.
Typing "make this PDF smaller" into the "Say what you want to do" box and pressing "Find a tool" sent one POST to `/api/jev/route`.
Its body was 35 bytes and contained that sentence and nothing else.
No file was selected, and that box has no way to attach one.

### Offline runs

I ran three versions of the offline test, because the first one is the one people get wrong.

1. Cold: open a tool page in a brand new browser profile, go offline straight away, then run it. The three document tools I tried worked. The three PDF tools and two image tools I tried failed, because their worker script had not been downloaded yet. The error says so: "This tool is not saved on this device yet, so it cannot run offline.", and points to "Offline ready".
2. After one online run: run the tool once online, go offline, run it again. Merge PDF, Compress PDF, Protect PDF, Remove Image Metadata and Strip Document Metadata all worked. They also worked after I reloaded the page while still offline.
3. After saving the pack: press "Offline ready" at the top of the page, press "Download" next to "PDF tools", go offline, reload. Merge, compress and protect all worked, and the status line read "Offline - ready".

The status line next to the tool name tells you which of these states you are in.
Before anything is saved it reads "Offline - not saved on this device".
After one online run of a PDF tool it reads "Offline - ready for most files": the tool itself is stored, but not the extra fonts that some PDFs need.
After saving the pack it reads "Offline - ready".

So the most complete way to run the offline test on this site is version 3.
Save the pack for the tools you use, then go offline.

## How to repeat this on OhMyFiles

1. Open [Merge PDF](/pdf/merge) on a desktop browser and open the Network tab.
2. Turn on "Preserve log" and clear the list.
3. Add two PDFs and press "Merge PDF".
4. Filter for `method:POST`. The list should be empty.
5. Press "Offline ready" in the header and press "Download" next to "PDF tools".
6. Switch to airplane mode, reload the page, and merge the files again.

The [Privacy Inspector](/privacy) page describes which files the site downloads and when.
Compare it with your own Network tab instead of taking either one on trust.

## Limits of these tests

- They show what happened in this session. A site can change its code later, so repeat the check when a document really matters.
- Browser extensions can read pages and make their own requests. Test in a private window with extensions off if you want a clean reading.
- The tests cover the web page. They say nothing about what an installed desktop or phone app does. For those you need a firewall or the system's own network monitor.
- A request you do not understand is a reason to read its payload, not a reason to panic. Most small requests are fonts, icons and version checks.

If a tool fails either test and the file is private, do not use it for that file.
The background on why uploads are risky is in [are online PDF converters safe](/blog/are-online-pdf-converters-safe).
