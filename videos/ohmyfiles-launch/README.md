# OhMyFiles Instagram Reel

This is the editable HyperFrames source for the vertical OhMyFiles product-launch reel.
The finished video is 1080 × 1920 H.264 with AAC audio and runs for about 35 seconds.

## Project files

- `BRIEF.md` records the creative direction and delivery format.
- `STORYBOARD.md` maps the eight voiceover beats to the actual product screens.
- `SCRIPT.md` contains the final narration.
- `frame.md` carries the OhMyFiles color and type system into the video.
- `compositions/frames/` contains the animated scenes.
- `assets/` contains the captured interface, local fonts, voice, music bed, and sound effects.
- `renders/ohmyfiles-instagram-reel.mp4` is the ready-to-post video.

## Render

Run `npm run check` to check the HyperFrames composition.
Run `npm run render` to render the MP4 to `renders/ohmyfiles-instagram-reel.mp4`.
Run `node scripts/build-frames.mjs` to regenerate the scene files from the storyboard implementation.
Run `node scripts/generate-bed.mjs` to regenerate the original 112 BPM music bed.

## Media notes

The narration uses the energetic Liam voice in ElevenLabs.
The supplied API key was used only during audio generation and is not stored in this project.
The music bed was synthesized locally for this reel.
The app captures show the live OhMyFiles interface at `https://ohmyfiles.com`.
Synthetic local fixtures were used for the captured PDF, image, audio, and video flows.
The live browser trace for those flows contained same-origin GET requests and no file uploads.
