---
{
  "title": "Aadhaar PDF Password: How to Open Your e-Aadhaar PDF",
  "description": "The e-Aadhaar PDF password is the first four letters of your name in capitals plus your birth year. Examples, fixes for errors, and a free unlock.",
  "date": "2026-12-11",
  "tag": "pdf",
  "tools": ["pdf-unlock-aadhaar", "pdf-unlock"],
  "faqs": [
    ["What is the password for my e-Aadhaar PDF?", "The first four letters of your name as printed on the Aadhaar, in capital letters, followed by your year of birth in four digits. SURESH KUMAR born in 1990 types SURE1990."],
    ["My name starts with an initial, like K. Ramesh. What do I type?", "Try the first four letters without the dot and space first (KRAM plus the year), then the first four characters with the dot kept (K.RA plus the year). Unlock Aadhaar PDF tries both, plus two other close forms, so you only need to enter the name once."],
    ["Do I need to remove the password just to read my Aadhaar?", "No. Any PDF reader asks for the password and then shows the card. Removing it is only useful when a website, printer or app cannot open protected PDFs, or when you are tired of typing it."],
    ["Is my Aadhaar sent to a server when I unlock it here?", "No. The file, your name and your birth year stay in your browser. In our test of the live site, no request carried the file or the details anywhere."],
    ["Can I put a new password on the unlocked copy?", "Yes. Open Protect PDF, choose the unlocked file and set a password of your own. It is encrypted with AES-256."],
    ["The tool says my PDF is not password protected. Is that wrong?", "No. Some copies, such as files you already unlocked or printed to PDF, have no password left. That copy already opens anywhere, so there is nothing to remove."]
  ],
  "related": ["remove-password-from-pdf", "password-protect-a-pdf"]
}
---

Your e-Aadhaar PDF password is the first four letters of your name, in capital letters, followed by your year of birth.
If your name is Suresh Kumar and you were born in 1990, the password is SURE1990.
Type it into any PDF reader to view the card, or use [Unlock Aadhaar PDF](/pdf/unlock-aadhaar) to save a copy that opens without a password, right on your own device.

## The e-Aadhaar password format, with examples

The password is built from two things printed on the card itself.

1. Take your name exactly as it is printed on the Aadhaar and write the first four letters in capitals.
2. Add your year of birth as four digits.

There are no spaces, no dashes and no date or month.
Capital letters matter: sure1990 is a different password from SURE1990 and will not open the file.

| Name on the Aadhaar | Year of birth | Password |
| --- | --- | --- |
| Suresh Kumar | 1990 | SURE1990 |
| Priya Sharma | 1987 | PRIY1987 |
| Mohammed Irfan | 2001 | MOHA2001 |

Most people get stuck because they use a nickname, a married name or the spelling from another document.
The four letters must come from the name exactly as the Aadhaar prints it.

### Names with initials, dots or short first names

Names such as "K. Ramesh" are where the rule gets unclear, because it is not obvious whether the dot and the space count.
You do not have to guess.
When you enter a name, Unlock Aadhaar PDF tries these forms in order and uses the first one that opens the file:

| What it tries | For "K. Ramesh", born 1985 |
| --- | --- |
| The first four letters, ignoring spaces and punctuation | KRAM1985 |
| The first four characters with spaces removed but dots kept | K.RA1985 |
| The first four characters as typed, spaces included | K. R1985 |
| The first four letters of the last word of the name | RAME1985 |

We tested this on the live site with a PDF locked with K.RA1985.
Typing "K. Ramesh" and 1985 opened it on the first run.
While you type, the page shows the main password it will try, for example "Password to try: SURE1990. Close variations are tried too."

## How to open an e-Aadhaar PDF and remove the password

1. Open [Unlock Aadhaar PDF](/pdf/unlock-aadhaar).
2. Select the e-Aadhaar PDF you downloaded, or drop it on the page.
3. In **Name as printed on your Aadhaar**, type your name the way the card shows it.
   Upper or lower case does not matter here.
4. In **Year of birth**, type the four-digit year.
5. Press **Unlock Aadhaar PDF**.
6. Press **Download** to save the copy.
   Its name ends in `-unlocked.pdf`, for example `EAadhaar_2024-unlocked.pdf`.

The result screen says "Password removed" and "No uploads".
The unlocked copy has the same pages as the original.
Only the encryption is gone.

If you already know the password and just want it removed, [Unlock PDF](/pdf/unlock) does the same job with a plain password box.

### How long it takes

On a 3-page test PDF locked the same way, the tool reported 0.1 seconds.
On a much larger test file, a 23 MB, 20-page PDF with a name-plus-year password, it reported 0.3 seconds, and the whole click-to-result took under one second.
Both runs were in Chromium on a Mac mini with an M4 chip.
A real e-Aadhaar is far smaller than 23 MB, so expect it to be instant on a phone too.

## Why the Aadhaar PDF has a password at all

An e-Aadhaar contains your name, address, date of birth, photo and Aadhaar number.
The password stops someone who finds the file in a shared folder, an email attachment or a forgotten download from reading it straight away.

It is not strong protection.
Anyone who knows your name and roughly when you were born can work it out, and there are only so many birth years to try.
Think of it as a lock that keeps casual eyes out, not a vault.

That is also why removing it is a reasonable choice when a portal, a print shop or an app refuses password-protected PDFs.
Just keep in mind that the unlocked copy opens for anyone who gets hold of it.

## When it does not open: what each message means

These are the exact messages the tool shows, and what to do about each one.

| Message | What it means | What to do |
| --- | --- | --- |
| This name and year of birth did not open the PDF. Check that the name matches your Aadhaar exactly, including spelling, and that the year is right. | None of the password forms worked. | Check the spelling against the card, including middle names and initials, and the year. |
| Enter the year of birth as 4 digits between 1900 and (this year), for example 1994. | The year is too short or out of range. | Type all four digits, such as 1990, not 90. |
| This PDF is not password protected, so there is nothing to unlock. It already opens anywhere. | The file has no password. | Nothing to do. That copy already opens anywhere. |
| Enter your name in English letters, as it is printed on your Aadhaar. | The name box has no English letters. | Type the English spelling printed on the card. |

If the year is right and the name still fails, look at the card for the exact English spelling.
A name printed as "Mohd. Irfan" gives MOHD, not MOHA.

## Is it safe to unlock Aadhaar online?

Most "unlock PDF" websites upload your file to their server, decrypt it there and send it back.
For an identity document, that means a copy of your Aadhaar, and the password that opens it, passes through someone else's computer.

OhMyFiles works differently.
The PDF engine (qpdf, compiled to WebAssembly) runs inside your browser tab.
Your file, your name and your birth year never leave the device.
While testing for this article we watched every network request the page made during unlocking, and none of them carried the file or the details.
The result screen confirms this with "No uploads".

You can go further and use it with no connection at all.
Press **Offline status** at the top of the page and download **PDF tools** once.
After that, you can turn on airplane mode and still unlock the file.
More on how this works is on the [privacy page](/privacy).

## After unlocking: keep the copy safe

An unlocked Aadhaar opens for anyone, so treat it like a photocopy of the card.

- If a form needs it under a size limit, shrink it with [Compress PDF to Size](/pdf/compress-to-size), for example to [200 KB](/pdf/compress-to-200kb).
- If a site wants an image instead of a PDF, use [PDF to JPG](/pdf/pdf-to-jpg).
- If you only need to show part of the card, black out the rest with [Redact PDF](/pdf/redact).
- If you want a password back on it, one that only you know, use [Protect PDF](/pdf/protect).
  Our guide to [password protecting a PDF](/blog/password-protect-a-pdf) explains what that protects.

Delete unlocked copies you no longer need, especially from shared computers and download folders.

## What this tool cannot do

It cannot open an Aadhaar PDF if the name or year you enter is wrong.
It only tries the handful of close forms listed above, and it never guesses birth years or tries thousands of passwords.

It also does not change anything inside the card.
The photo, the QR code and the text stay exactly as UIDAI issued them.

For any other password-protected PDF, such as a bank statement or a salary slip, see [how to remove a password from a PDF](/blog/remove-password-from-pdf).
