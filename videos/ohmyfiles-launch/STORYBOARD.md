---
format: 1080x1920
duration: 35s
message: "Your everyday file tools can be fast, capable, and private because processing stays in your browser."
arc: "Demo Loop: question → product intro → focused tool demos → local-processing proof → brand CTA"
audience: "People who need quick file conversions and edits without uploading personal files"
mode: autonomous
music: "An original 112 BPM warm tech pulse with a clear lift into the brand close"
---

## Frame 1 - Keep It Here

- status: animated
- type: hook
- duration: 2.879s
- transition_in: cut
- scene: A file-fix question turns into an immediate privacy promise.
- blueprint: kinetic-type-beats (Adapt - fixed-line token cycle)
- focal: Real file-type labels from the OhMyFiles home page, rendered as oversized editorial tags.
- roles: file labels = focal; cream canvas = background; green line = payoff.
- sfx: whoosh-short
- voiceover: "Need a file fixed fast, without sending it anywhere?"
- asset_candidates:
- src: compositions/frames/01-hook.html

Adapt the fixed-line token-cycle signature so file types occupy the changing slot in a privacy-first headline.
Scene 1 (0.06-0.64s): On a warm cream field, only "NEED A FILE" appears at large scale, left anchored; the words assemble with a per-word staggered reveal (`dynamic-content-sequencing`).
Scene 2 (0.73-1.28s): As the voice says "fixed fast", `.pdf` swaps to `.jpg` to `.mp4` in one fixed slot with an in-place token cycle (`discrete-text-sequence`); keep the rest of the line still.
Scene 3 (1.38-2.64s): As "without sending it anywhere" lands, the labels stop above a strong forest-green rule and "STAYS HERE" reveals in two beats (`per-word staggered reveal`, `dynamic-content-sequencing`).
Scene 4 (2.64-2.879s): Hold the resolved phrase cleanly for a short read.

## Frame 2 - OhMyFiles

- status: animated
- type: product_intro
- duration: 3.994s
- transition_in: cut
- scene: The real home screen and product mark resolve from the real logo icon.
- blueprint: logo-assemble-lockup (Adapt - mark assembly hands off to the captured home screen)
- focal: assets/mobile-home.png
- roles: assets/mobile-home.png = supporting product surface; assets/logo-7827bd6c.svg = focal mark.
- sfx: click-soft
- voiceover: "Meet OhMyFiles, your private toolkit for the files you use every day."
- asset_candidates: assets/mobile-home.png - captured mobile home screen; assets/logo-7827bd6c.svg - the real document icon mark.
- src: compositions/frames/02-product.html

Keep the captured app screenshot as the product truth and use the logo file only as its real icon mark.
Scene 1 (0.03-1.22s): The document mark draws on the cream field (`svg-path-draw`); "OhMyFiles" resolves beside it with a clean per-word reveal (`dynamic-content-sequencing`).
Scene 2 (1.28-2.31s): As "your private toolkit" is spoken, the live home screen settles into a generous rounded device window using a card morph-anchor (`card-morph-anchor`); leave the screenshot itself unaltered.
Scene 3 (2.31-3.67s): As "files you use every day" lands, the home screen's real PDF, image, audio and video cards become the visible color proof; reveal one simple callout per phrase (`dynamic-content-sequencing`).
Scene 4 (3.67-3.994s): Hold the app name, real home screen and card colors together.

## Frame 3 - PDFs, Sorted

- status: animated
- type: feature_showcase
- duration: 4.969s
- transition_in: cut
- scene: The real completed merge workspace guides the eye from its source files to the output.
- blueprint: cursor-ui-demo (Adapt - locked camera, cursor-led state tour on the captured result)
- focal: assets/mobile-pdf-merge-result.png
- roles: assets/mobile-pdf-merge-result.png = background product surface; cursor = focal actor; assets/svg-c7988a8d.svg = supporting privacy icon.
- sfx: click-soft
- voiceover: "Merge PDFs. Secure a document. Turn a page into a clean image."
- asset_candidates: assets/mobile-pdf-merge-result.png - actual completed local PDF merge screen; assets/svg-c7988a8d.svg - captured lock icon from the site.
- src: compositions/frames/03-pdf.html

Use the actual success screen as the evidence and keep the cursor as the only moving actor.
Scene 1 (0.04-0.97s): The PDF workspace arrives in a tall, readable screen window as "Merge" is spoken; the cursor settles on the two real source rows (`cursor click + ripple`, `cursor-click-ripple`).
Scene 2 (0.97-1.76s): As "PDFs" lands, the cursor traces from both source rows to the actual merged output row; preserve the success screen's real filename and state.
Scene 3 (1.80-3.10s): At "Secure a document", one green lock glyph draws next to a restrained "PROTECT PDF" label (`svg-path-draw`); do not imply the captured merge screen performed this second operation.
Scene 4 (3.14-4.84s): At "Turn a page into a clean image", a rust-to-paper page tile scales into a small JPG card (`scale-swap`, `scale-swap-transition`); the cursor points to the actual merged file again and holds.
Scene 5 (4.84-4.969s): Let the real "All done. All yours." state read.

## Frame 4 - Images, Lighter

- status: animated
- type: benefit_highlight
- duration: 4.412s
- transition_in: cut
- scene: A real image workspace sits inside a three-card sequence for resizing, metadata and sharing.
- blueprint: grid-card-assemble (Adapt - one captured screen with three spoken benefit cards)
- focal: assets/mobile-image-resize.png
- roles: assets/mobile-image-resize.png = supporting product surface; benefit cards = focal; green image accent = background accent.
- voiceover: "Resize images. Strip metadata. Share a cleaner copy."
- asset_candidates: assets/mobile-image-resize.png - actual image workspace screen.
- src: compositions/frames/04-image.html

Keep the real mobile screen large and do not add controls that are absent from the capture.
Scene 1 (0.04-1.66s): The image page enters from a compact card into a tall window as "Resize images" is spoken; the green image tile expands outward (`cluster→outward expansion`, `center-outward-expansion`).
Scene 2 (1.67-2.88s): As "Strip metadata" lands, a second clean card assembles beside the screen and a small EXIF label clears from view (`per-word staggered reveal`, `dynamic-content-sequencing`).
Scene 3 (2.90-4.28s): At "Share a cleaner copy", the two cards settle into one green-accented download tile (`cluster→outward expansion`, `center-outward-expansion`); hold the captured interface beside it.
Scene 4 (4.28-4.412s): Hold the finished image-tool message without additional motion.

## Frame 5 - Audio, Edited

- status: animated
- type: feature_showcase
- duration: 4.923s
- transition_in: cut
- scene: The actual completed trim workspace turns a real five-second excerpt into the focal proof.
- blueprint: device-surface-showcase (Adapt - one screen, no fabricated screen cycle)
- focal: assets/mobile-audio-trim-result.png
- roles: assets/mobile-audio-trim-result.png = focal product surface; waveform accent = supporting; violet = audio category accent.
- sfx: click-soft
- voiceover: "Trim audio. Change formats. Keep the moment you actually need."
- asset_candidates: assets/mobile-audio-trim-result.png - actual completed local audio trim screen.
- src: compositions/frames/05-audio.html

Use the real completed player as the surface and keep its five-second duration visible.
Scene 1 (0.14-1.35s): The player screen establishes on violet accents as "Trim audio" lands; one thin waveform draws under the real player controls (`svg-path-draw`).
Scene 2 (1.35-2.88s): At "Change formats", the actual `Voice-Memo-trim.wav` filename and a small `.wav` marker become the supporting proof; leave the captured screen intact.
Scene 3 (3.02-4.72s): As "Keep the moment you actually need" resolves, a cursor presses the captured playback control and a restrained ripple marks the five-second result (`cursor click + ripple`, `cursor-click-ripple`).
Scene 4 (4.72-4.923s): Hold on the actual player and output row.

## Frame 6 - Video, In Control

- status: animated
- type: feature_showcase
- duration: 4.04s
- transition_in: cut
- scene: The live video compressor stays visible while the browser-control benefit resolves beside it.
- blueprint: kinetic-type-beats (Adapt - product surface paired with two fixed type beats)
- focal: assets/mobile-video-compress.png
- roles: assets/mobile-video-compress.png = product surface; "VIDEO" and "IN CONTROL" = focal type beats; blue = media accent.
- voiceover: "Compress video with control, right in the browser you already have open."
- asset_candidates: assets/mobile-video-compress.png - actual live video compressor screen.
- src: compositions/frames/06-video.html

Use the captured idle screen because the tiny test clip's compressed output was larger than its source.
Scene 1 (0.08-1.58s): The real video compressor rises into a blue-accented window as "Compress video with control" assembles word by word (`per-word staggered reveal`, `dynamic-content-sequencing`).
Scene 2 (1.86-3.84s): As "right in the browser you already have open" is spoken, hold on the real compressor screen and its on-device copy; do not show a simulated output or size reduction.
Scene 3 (3.84-4.040s): Hold the actual video-tool screen.

## Frame 7 - Your Browser, Your Files

- status: animated
- type: benefit_highlight
- duration: 4.133s
- transition_in: cut
- scene: The captured privacy statement and local-processing diagram fill a clean browser-surface hero.
- blueprint: device-surface-showcase (Adapt - the captured privacy state is the hero and holds)
- focal: assets/mobile-privacy-proof.png
- roles: assets/mobile-privacy-proof.png = focal product proof; captured file, browser and download nodes = supporting evidence.
- sfx: whoosh-short
- voiceover: "Choose a tool, work locally, download your result. No cloud upload."
- asset_candidates: assets/mobile-privacy-proof.png - captured home page privacy proof.
- src: compositions/frames/07-privacy.html

Keep the captured words "Processed locally · Cloud upload: NONE" exact.
Scene 1 (0.07-0.71s): The captured privacy screen enters as the voice says "Choose a tool"; it is the only visual layer.
Scene 2 (0.79-1.48s): The live page's browser card settles into view while the narrator says "work locally".
Scene 3 (1.58-2.84s): The file → browser → download diagram stays readable as "download your result" lands.
Scene 4 (2.92-4.133s): Hold on the site's explicit "Cloud upload: NONE" proof.

## Frame 8 - All Yours

- status: animated
- type: cta
- duration: 5.759s
- transition_in: cut
- scene: The document mark condenses into a clear URL CTA and a final brand line.
- blueprint: cta-morph-press (Adapt - brand mark condenses into the domain button)
- focal: assets/logo-7827bd6c.svg
- roles: assets/logo-7827bd6c.svg = brand mark; URL button = focal CTA; cream canvas = background.
- sfx: click-soft
- voiceover: "No account. No upload. Your files stay yours. Try OhMyFiles dot com."
- asset_candidates: assets/logo-7827bd6c.svg - real document icon mark from the captured site.
- src: compositions/frames/08-cta.html

Keep the lockup centered in the safe area with a large, readable URL.
Scene 1 (0.05-2.16s): "No account. No upload." resolves as two clear typographic beats while the real document mark rests above them.
Scene 2 (2.21-3.54s): At "Your files stay yours", the icon and name condense at the same center into a green URL button (`scale-swap`, `scale-swap-transition`).
Scene 3 (3.73-5.60s): A cursor arrives from off-center, presses the button with a restrained ripple (`cursor click + ripple`, `cursor-click-ripple`), and the domain "ohmyfiles.com" remains still and readable.
Scene 4 (5.60-5.759s): End on the clicked state with the product line below it.

## Video direction

Keep the captured site screens as the source of truth for product details, labels, and privacy claims.
Use the brand's warm cream ground, DM Sans display voice, dark ink, forest-green privacy signal, and restrained PDF-rust, image-green, audio-violet, and video-blue accents.
Let the typography and real product screens do the selling, with sharp changes in scale and a small number of tactile cursor moments.
Keep essential text out of Instagram's top and lower interface zones, and give captions their own clear safe band above the bottom controls.
Use the original 112 BPM tech pulse under Liam's narration, with music low enough that every consonant stays clear.
Use short whooshes and a small number of quiet selection clicks only when a state visibly resolves.
Finish every non-final frame on a clean held read; use the final frame's remaining time for the URL.
