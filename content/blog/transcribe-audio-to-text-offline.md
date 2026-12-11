---
{
  "title": "Transcribe Audio to Text Free and Offline in Your Browser",
  "description": "Turn a recording into text, SRT or VTT subtitles on your own device with a small Whisper model. Honest accuracy numbers from real test runs.",
  "date": "2026-12-11",
  "tag": "audio-video",
  "tools": ["audio-transcribe"],
  "faqs": [
    ["Is the transcription really offline?", "After the first use, yes. The first run downloads the speech model, about 55 MB, and stores it on your device. I then cut the network connection and transcribed the same file again without a problem."],
    ["How accurate is it?", "On clear English speech my test had 1 wrong word in 112. With loud background noise that rose to 14 in 112. Spanish had about 1 word in 10 wrong and Hindi was not usable. It uses the smallest Whisper model, so expect to proofread."],
    ["What is the difference between SRT and VTT?", "Both are subtitle files with numbered, timed lines. SRT writes times with a comma, like 00:00:03,000, and is the common choice for video players and editors. VTT starts with the line WEBVTT, uses a dot, and is the format for web video."],
    ["Can it tell speakers apart?", "No. There is no speaker labelling, translation or summary. You get the words in order, and timestamps if you choose a subtitle format."],
    ["Can I transcribe a video file directly?", "Yes. MP4, MOV, MKV and WebM videos are accepted along with the usual audio formats. The sound is read from the video on your device."],
    ["Should I use Auto-detect for the language?", "Choose the language yourself when you know it. In my tests Auto-detect worked on English but returned no speech for Spanish and Hindi recordings that worked, or at least ran, with the language set by hand."]
  ],
  "related": ["extract-audio-from-video-to-mp3"]
}
---

You can transcribe audio to text for free without sending the recording anywhere.
Open [Transcribe Audio](/audio/transcribe), choose the file, pick the language and press "Transcribe Audio".
A small Whisper speech model runs inside your browser, and after its first download it works with no internet connection at all.

It is quick and private, and on clear English it is accurate.
It is not as good as the large models that run on servers, and this article shows exactly where it slips.

## How to transcribe a recording

1. Open [Transcribe Audio](/audio/transcribe).
2. Choose an audio or video file.
   MP3, WAV, M4A, AAC, FLAC, OGG, Opus, WebM, MP4, MOV and MKV are accepted.
3. Under "Make it yours", set "Export format" to "Plain Text (.txt)", "Subtitles (.srt)" or "WebVTT (.vtt)".
4. Set "Language".
   The choices are English, Spanish, French, German, Hindi, Telugu and "Auto-detect (may be uncertain)".
5. Press "Transcribe Audio".
6. The first time, the page loads the speech model before it starts.
   Later runs skip this.
7. When "All done. All yours." appears, open "Preview" to read the text on the page, or press "Download".
   The file is named after your recording with "-transcript" added.

The line under the result shows the time taken, then "Whisper tiny (on this device)" and "No uploads".
My 34-second test recording took between 4.1 and 4.7 seconds on an Apple M4 laptop in Chrome.

## The model download, and working offline

The speech model is too large to load with the page, so it is fetched the first time you transcribe.
The site describes it as about 55 MB.
The [Model manager](/models) page listed it as 52.3 MB in 9 files when I checked, and says the tool needs about 512 MB of memory while it runs.

After the first run the same page showed "Downloaded (52.3 MB).
Ready offline."
To check that claim I switched the browser to offline mode and transcribed the same recording again.
It produced the same text.

You can also fetch the model ahead of time from the Model manager, which is useful before a flight or a trip somewhere with poor signal.
The same page has a "Delete" button if you want the space back.

## How accurate is it?
What I measured

I wrote a 112-word script that sounds like a short work meeting, with a few numbers, a day and a time in it.
I had it read aloud by computer voices, then transcribed each recording and counted the wrong words against the script.
Numbers written as digits ("40" for "forty") were counted as correct.

These are synthetic voices, which are cleaner and more even than real people.
Real recordings, with hesitations, overlaps and room echo, will do worse than the table suggests.
Treat the numbers as a best case and as a way to compare conditions.

| Recording | Language setting | Wrong words | Error rate |
| --- | --- | --- | --- |
| US English voice, clean | English | 1 of 112 | 0.9% |
| UK English voice, clean | English | 0 of 112 | 0.0% |
| US English voice, mild background hiss | English | 1 of 112 | 0.9% |
| US English voice, loud background noise | English | 14 of 112 | 12.5% |
| Indian English voice, clean | English | 6 of 112 | 5.4% |
| Spanish voice, clean (58-word script) | Spanish | 6 of 58 | 10.3% |
| Hindi voice, clean | Hindi | not usable | - |

The mild hiss was about 15 dB quieter than the voice.
The loud noise was only about 5 dB quieter than the voice, like talking next to a running machine.

### What the mistakes looked like

On the clean US recording the single error was "we need to people" for "we need two people".
That is a typical small-model slip: the sound is right and the word is wrong.

With loud noise the errors changed character.
"Review the plan" became "review the fun", "forty open tickets" became "40 or 35", and "password resets" became "password research".
The output still read like fluent English, which is the danger.
A noisy transcript does not look broken, it looks confident and wrong.

The Indian English voice produced "the new book in page" for "the new booking page" and "all the phones" for "older phones".

The Spanish transcript was readable and mostly right, but it ran every sentence together with commas and garbled one phrase completely.

Hindi did not work in my test.
With "Language" set to Hindi, the output was a mix of English words and romanised fragments, not Hindi text.
I would not rely on this tool for Hindi, and I did not test Telugu, French or German.

### Names and brands

I also transcribed a real 35-second promo video with a voiceover over music.
The sentences came through well despite the music.
The product name did not: "OhMyFiles" was written as "Oh My Files" in one place and "OmyFiles.com" in another.
Expect to fix names, brands, acronyms and unusual terms by hand every time.

### Set the language yourself

Two things went wrong when the language setting did not match the speech.

With the Spanish recording and "Language" left on English, the tool produced fluent English that was partly a loose translation and partly invented.
It ended with "Please, subscribe to the channel and share the video", which nobody said.

With "Auto-detect (may be uncertain)", English was detected and transcribed.
The Spanish and Hindi recordings both failed with "No speech was recognised in this file."

So choose the language by hand whenever you know it.

## TXT, SRT or VTT: which to export

The three formats hold the same words in different shapes.

**Plain Text (.txt)** is one continuous paragraph with no times.
Use it for notes, minutes, quotes and anything you will paste into a document.
My 34-second recording gave a 585-byte file.

**Subtitles (.srt)** splits the speech into numbered cues, each with a start and end time.
This is what my file began with:

```
1
00:00:00,000 --> 00:00:03,000
Good morning everyone, and thank you for joining the call.

2
00:00:03,000 --> 00:00:07,000
Today we are going to review the plan for the next three weeks.
```

SRT is the format most video players and video editors accept for captions.

**WebVTT (.vtt)** holds the same cues for web video.
The file starts with a line that says `WEBVTT`, and times use a dot instead of a comma, as in `00:00:03.000`.
Use it with the HTML video player on a website.

### How good are the timestamps

Usable, but not frame accurate.
In my clean recording the cue boundaries fell within about half a second of the real pauses between sentences, and the times were rounded to the half second.
One cue joined two sentences and ran for 7.5 seconds, which is long for a subtitle on screen.
The promo video gave 13 cues with finer times.

Before you publish captions, play the video with the subtitle file loaded and fix any cue that appears early, late or too long.
Both SRT and VTT are plain text, so any text editor can change them.

## Getting a better transcript

The model can only work with what it hears.
A few minutes of preparation helps more than any setting.

- **Record close.**
  A phone held near the speaker beats a laptop across the room.
- **Cut the noise at the source.**
  Close the window, stop the fan.
  My loud-noise test had fourteen times the errors of the clean one.
- **Trim what you do not need.**
  [Trim Audio](/audio/trim) removes the chatter before and after the part that matters, and a shorter file finishes sooner.
- **Even out a quiet recording.**
  [Normalize Audio](/audio/normalize) raises the level of a recording that was made too quietly.
- **One speaker at a time.**
  Overlapping voices are listed by the tool itself as a cause of errors.
- **Proofread against the audio.**
  Check every number, name and date.
  Those are the words that matter most and the ones a small model gets wrong.

You do not need to pull the sound out of a video first, since video files are accepted directly.
If you want the audio as its own file anyway, see how to [extract audio from a video to MP3](/blog/extract-audio-from-video-to-mp3).

## What it cannot do, and when to use something else

The page states its own limits plainly: "No diarization, translation or summarization."

- It does not label who is speaking.
- It does not translate.
  Speech is written in the language that was spoken, when that language is supported well.
- It does not summarise or pull out action points.
- It works through the recording in 30-second pieces, so a long file takes proportionally longer, and a phone may struggle with long recordings.
- It is the smallest Whisper model.
  The Model manager says so directly: it is quick, but it makes more mistakes than large server models, most of all with noise, accents and names.

Use something else when the stakes are high or the audio is hard.
Legal, medical and published transcripts need a person to check them against the recording, whatever tool made the first draft.
Heavily accented speech, several speakers, phone-line quality or languages other than English will be handled better by a larger model, and you will have to decide whether sending that recording to a service is acceptable.

Where this tool fits well is the everyday case.
A clear voice memo, a lecture you recorded from the front row, a draft set of captions for your own video, or an interview you promised would stay private.
The recording stays on your device, the transcript is ready in seconds, and it costs nothing to try.
