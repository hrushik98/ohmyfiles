---
{
  "title": "How to Remove a Password from a PDF (Free, No Upload)",
  "description": "Unlock a PDF you have the password for, or strip print and copy restrictions with no password at all. Free, in your browser, and the file never leaves it.",
  "date": "2026-12-11",
  "tag": "pdf",
  "tools": ["pdf-unlock", "pdf-unlock-aadhaar", "pdf-protect"],
  "faqs": [
    ["Can I unlock a PDF if I forgot the password?", "Not with OhMyFiles. Unlock PDF needs the correct password and does not guess or crack passwords. Ask whoever sent the file, or find the original document it was made from."],
    ["The PDF opens fine but I cannot print or copy from it. What do I type?", "Nothing. Leave the Password box empty and press Unlock PDF. The result says Restrictions removed, and the new copy prints, copies and edits normally."],
    ["Does unlocking change the pages or reduce quality?", "No. Only the encryption is removed. Text, images, fonts and page sizes stay exactly as they were."],
    ["Is it legal to remove a PDF password?", "Removing the password from your own document, or one you were given the password for, is normal. Removing restrictions from someone else's document can break their terms of use, so check before you share an unlocked copy."],
    ["Why does my bank statement PDF have a password?", "Banks and other senders lock statements so that a misdirected email or a lost phone does not expose them. The password format is set by the sender and is usually explained in the email or on their website."]
  ],
  "related": ["unlock-aadhaar-pdf-password", "password-protect-a-pdf"]
}
---

To remove a password from a PDF, open [Unlock PDF](/pdf/unlock), choose the file, type the password and download the unlocked copy.
If the PDF already opens but will not let you print, copy or edit, leave the password empty: those restrictions are removed without one.
It runs in your browser and the file is never uploaded, but it cannot recover a password you do not know.

## Two kinds of PDF lock

Before you start, work out which lock your file has, because they behave differently.

| | Open password | Restrictions only |
| --- | --- | --- |
| What you notice | The PDF asks for a password before it shows anything | The PDF opens, but Print, Copy or Edit is greyed out |
| Also called | User password, document open password | Owner password, permissions password |
| What Unlock PDF needs | The password | Nothing, leave the box empty |
| What the result screen says | Password removed | Restrictions removed |

Bank statements, salary slips, e-Aadhaar files and many government downloads use an open password.
Restrictions on their own are common on brochures, forms and e-books where the sender wanted to stop copying.

## How to remove a password you know

1. Open [Unlock PDF](/pdf/unlock).
2. Select the protected PDF or drop it on the page.
3. Type the password in **Password**.
   Capital letters and spaces matter.
4. Press **Unlock PDF**.
5. Press **Download**.
   The copy is named like the original with `-unlocked` added, so `statement.pdf` becomes `statement-unlocked.pdf`.

The result screen shows "Password removed" and "No uploads".
The new file opens in any reader without asking for anything.
Your original stays as it was, still protected.

In our tests a 3-page PDF protected with AES-256 unlocked instantly.
A 23 MB, 20-page PDF took 0.2 seconds of processing, in Chromium on a Mac mini with an M4 chip.
Older files encrypted with RC4, the scheme used by PDF software many years ago, unlocked the same way.

## How to remove print, copy and edit restrictions

1. Open [Unlock PDF](/pdf/unlock) and select the file.
2. Leave **Password** empty.
   The note under it says:
   "Leave it blank if the PDF opens without a password and you only want to remove printing, copying or editing restrictions."
3. Press **Unlock PDF**, then **Download**.

The result screen says "Restrictions removed".
We tested this on a PDF that opened without a password but had printing, copying and editing all blocked.
The unlocked copy had no encryption and no restrictions left.

This works because a restrictions-only PDF is encrypted with a key that every PDF reader can work out without your help, which is how it opens without a password.
The restrictions are a request to the reader software to grey out buttons, not a real barrier.
That is also why we do not offer restrictions as a way to protect your own files: our guide to [password protecting a PDF](/blog/password-protect-a-pdf) explains the difference.

## What each message means

These are the exact messages Unlock PDF shows, so you can tell what went wrong.

| Message | What it means | What to do |
| --- | --- | --- |
| This PDF needs its password to open. Enter the password and try again. | The file has an open password and the box was empty. | Type the password. |
| That password did not open this PDF. Check for typing mistakes, capital letters and spaces, then try again. | The password is wrong. | Check Caps Lock, spaces and similar characters such as 0 and O. |
| This PDF is not password protected, so there is nothing to unlock. | The file has no password and no restrictions. | Nothing to do. It already opens and prints anywhere. |

If a password you are sure about keeps failing, copy it from the original email instead of typing it.
A space at the end, or a capital letter at the start that your phone added, is enough to make it fail.

## It does not crack unknown passwords

Unlock PDF needs the correct password.
It tries exactly what you type, once.
It does not guess, does not try lists of common passwords, and has no back door.

That is not a missing feature.
A PDF with an open password is encrypted, and modern PDFs use AES, which cannot be broken in any practical way.
"Password recovery" software can only guess, over and over, and it only succeeds when the password was short or predictable.

If you forgot the password:

- **Ask the sender.** Banks, employers and government portals usually explain the format in the email or on their website.
  It is often built from details such as your name, date of birth, customer ID or the last digits of an account number.
- **Download the document again.** Many portals let you get a fresh copy, sometimes with the format stated on the download page.
- **Go back to the source.** If you made the PDF yourself, export it again from the original Word file, spreadsheet or scan.

### e-Aadhaar is a special case

An e-Aadhaar PDF uses a password you can work out: the first four letters of your name in capitals and your year of birth.
[Unlock Aadhaar PDF](/pdf/unlock-aadhaar) builds it from your name and birth year, and tries the common variations for names with initials.
Our [guide to the e-Aadhaar PDF password](/blog/unlock-aadhaar-pdf-password) has examples.

## Why unlock it in your browser

Removing a password means handling the unprotected document and its password at the same time.
Most "unlock PDF" websites do this on their server, so your bank statement and its password both get uploaded.

OhMyFiles decrypts the file inside your browser tab, using qpdf compiled to WebAssembly.
The PDF and the password never leave your device.
While testing for this article we watched every network request the page made during unlocking, and none carried the file or the password.
After you download **PDF tools** once from **Offline status** at the top of the page, it even works in airplane mode.
The [privacy page](/privacy) explains how.

## After you unlock a PDF

An unlocked copy opens for anyone who gets it, so treat it with the same care as a paper copy.

- **Need a password back on it later?** Use [Protect PDF](/pdf/protect) to set your own, with AES-256 encryption.
- **Uploading to a form with a size limit?** Shrink the unlocked copy with [Compress PDF to Size](/pdf/compress-to-size).
  [Compress PDF](/pdf/compress) refuses files that still have a password, so unlock first.
- **Sharing only part of it?** Black out account numbers and addresses with [Redact PDF](/pdf/redact) before you send it.
- **Done with it?** Delete the unlocked copy from your downloads folder.
