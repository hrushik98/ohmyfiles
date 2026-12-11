---
{
  "title": "How to Password Protect a PDF for Free (AES-256)",
  "description": "Add an open password to a PDF with AES-256, free and without uploading it. What the password protects, what it does not, and user vs owner passwords.",
  "date": "2026-12-11",
  "tag": "pdf",
  "tools": ["pdf-protect", "pdf-unlock"],
  "faqs": [
    ["Can I get my PDF back if I forget the password?", "No. The file is encrypted with AES-256 and nobody, including OhMyFiles, can open it without the password. Keep the unprotected original, or store the password in a password manager."],
    ["Will the person I send it to need special software?", "No. AES-256 is part of the PDF standard, and current PDF readers ask for the password and then open the file normally. Very old PDF software may not support it."],
    ["Does protecting a PDF make it bigger?", "Barely. In our tests a 1.3 KB file became 2.2 KB and a 23 MB file grew by about 1.5 KB. The encryption adds a small fixed overhead, not a percentage."],
    ["Can I stop people from printing or copying text instead of locking the whole file?", "Protect PDF does not set print or copy restrictions. Those restrictions are only honoured by readers that choose to respect them, and they can be removed without any password, so this tool uses the open password, which actually encrypts the content."],
    ["How do I change the password on a protected PDF?", "Unlock it first with Unlock PDF using the current password, then protect the unlocked copy with the new one. Protect PDF refuses a file that already has a password."]
  ],
  "related": ["remove-password-from-pdf", "unlock-aadhaar-pdf-password", "remove-metadata-from-pdf"]
}
---

To password protect a PDF for free, open [Protect PDF](/pdf/protect), choose the file, type a password twice and download the protected copy.
The PDF is encrypted with AES-256, the strongest encryption the PDF format supports, and it is done inside your browser, so the file is never uploaded.
Anyone who opens the copy is asked for the password, in any PDF reader.

## How to password protect a PDF

1. Open [Protect PDF](/pdf/protect).
2. Select your PDF or drop it on the page.
3. Type the password in **Password**.
4. Type it again in **Confirm password**.
   Until the two match, the page says "The passwords do not match yet."
5. Press **Protect PDF**.
6. Press **Download**.
   The new file has `-protected` added to its name, so `contract.pdf` becomes `contract-protected.pdf`.

The result screen shows "AES-256 encryption" and "No uploads".
Your original file is not changed, so you still have an unprotected copy.

On a 3-page test PDF the whole job took well under a second.
A 23 MB, 20-page PDF took 0.2 seconds of processing in Chromium on a Mac mini with an M4 chip, and the protected file was only about 1.5 KB larger than the original.

### Messages you might see

| Message | Why |
| --- | --- |
| Enter a password to protect the PDF with. | The Password box is empty. |
| The two passwords do not match. Type the same password in both fields. | Password and Confirm password differ. |
| This PDF already has a password. Unlock it first, then protect it with a new one. | The file is already encrypted. Remove the old password with [Unlock PDF](/pdf/unlock) first. |

## What a PDF password actually protects

A PDF password is not a lock on the outside of a file.
It is the key to encryption that scrambles what is inside.

When you protect a file here, the page content, images, fonts, the title and author fields and the hidden XMP metadata are all encrypted with AES-256.
We checked this on a protected test file: its title, author and keywords did not appear anywhere in the raw bytes.
A PDF inspector could not even report the page count without the password.

Some things stay visible, because they live outside the encrypted parts of the file:

| Without the password, someone can see | Without the password, someone cannot see |
| --- | --- |
| The file name, for example `salary-2026-protected.pdf` | The text and images on every page |
| The file size | The number of pages |
| That it is a PDF and that it is encrypted | The title, author, subject and keywords |
| Which encryption it uses (AES-256) | The XMP metadata and creation software |

So pick a file name that does not give away what is inside.

### What it does not protect against

- **A weak password.** AES-256 cannot be broken in practice, but passwords can be guessed.
  An attacker with a copy of the file can try millions of guesses on their own computer, with no lockout.
  A short word or a date falls quickly.
  Use a long passphrase, such as four unrelated words.
- **The person you share it with.** Once someone opens the file, they can print it, screenshot it, or save an unprotected copy.
  A password controls who can open the file, not what they do afterwards.
- **The password travelling with the file.** If you email the PDF and put the password in the same email, anyone who reads that email has both.
  Send the password another way, such as a phone call or a different app.
- **You forgetting it.** There is no recovery.
  Nobody, including OhMyFiles, can open the file without the password.

## User password vs owner password

The PDF format has two kinds of password, and they do very different things.

| | User password (open password) | Owner password (permissions password) |
| --- | --- | --- |
| What it does | Must be typed to open the file | Sets limits such as no printing, no copying text, no editing |
| Encrypts the content | Yes | The content is encrypted, but with a key every reader can work out |
| Who it stops | Anyone without the password | Only people whose PDF reader chooses to honour the limits |
| Can be removed without the password | No | Yes |

The owner password sounds like stronger protection, but it is the weaker one.
A file with only an owner password opens for everyone.
The reader software is simply asked to grey out Print or Copy, and many readers and tools ignore that.
Our own [Unlock PDF](/pdf/unlock) removes such restrictions without any password at all, as our guide on [removing a password from a PDF](/blog/remove-password-from-pdf) shows.

That is why Protect PDF sets a user password, and uses the same password as the owner password.
Whoever knows the password can open the file and do everything with it.
Whoever does not know it sees nothing.
We confirmed this on a protected test file: it opened only with the right password, and once opened, printing, copying and editing were all allowed.

If you need someone to read a document but not copy from it, a PDF password is the wrong tool.
Share a flattened image version, for example with [PDF to JPG](/pdf/pdf-to-jpg), or a [watermarked](/pdf/watermark) copy that shows who it was sent to.

## Why protect it here instead of an upload-based site

Most free "protect PDF" sites upload your document to their server, encrypt it there and send it back.
That means your unprotected file, and the password you chose, both pass through someone else's computer before the file is safe.

OhMyFiles does the encryption in your browser tab with qpdf compiled to WebAssembly.
The file and the password never leave your device.
While testing for this article we watched every network request the page made during protection, and none of them carried the file or the password.

After you download **PDF tools** once from **Offline status** at the top of the page, Protect PDF also works with no internet connection.
The [privacy page](/privacy) explains the rest.

## Good habits before you protect a PDF

- **Strip what you do not want to share first.** A protected file hides its metadata from outsiders, but the person you send it to still sees the author name, the software and the dates.
  [Remove the metadata](/blog/remove-metadata-from-pdf) first if that matters.
- **Shrink it first if there is a size limit.** [Compress PDF](/pdf/compress) cannot work on an encrypted file and asks you to unlock it first, so compress before you protect.
- **Keep the original somewhere safe.** If you lose the password, the original is your only way back.
- **Test the copy.** Open the protected file once yourself and type the password, before you send it.

## Changing or removing the password later

To change the password, open the protected file in [Unlock PDF](/pdf/unlock) with the current password, download the unlocked copy, then protect that copy with the new password.
To remove it for good, just unlock it.
Unlock PDF needs the password: it does not guess or crack passwords.

For an e-Aadhaar, which is already protected with a name-and-birth-year password, see [how to open your e-Aadhaar PDF](/blog/unlock-aadhaar-pdf-password).
