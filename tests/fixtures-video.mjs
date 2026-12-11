// Fixtures for tests/qa-c4-video.spec.ts. Run through tests/fixtures.mjs, or directly: node tests/fixtures-video.mjs
import { createCanvas } from '@napi-rs/canvas';
import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, stat, writeFile } from 'node:fs/promises';

const dir = 'tests/fixtures/video';
await mkdir(dir, { recursive: true });
const ffmpeg = (...args) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args]);

// quad.mp4: 320x240, 25 fps, 3 s. Four solid quadrants (red, green / blue, yellow) so crops, rotations and flips can
// be told apart by colour, and a centre box that fades from black to white so every moment has its own brightness.
// The stereo audio is silent for the first 1.5 s and a 440 Hz tone after that. It carries tags that Strip must remove.
const quadPicture = [
  'color=c=red:s=160x120:r=25[tl]', 'color=c=lime:s=160x120:r=25[tr]', 'color=c=blue:s=160x120:r=25[bl]', 'color=c=yellow:s=160x120:r=25[br]',
  '[tl][tr]hstack[top]', '[bl][br]hstack[bottom]', '[top][bottom]vstack[bg]',
  'color=c=white:s=80x60:r=25,fade=t=in:st=0:d=3[box]', '[bg][box]overlay=120:90,format=yuv420p[v]',
  "aevalsrc='if(lt(t,1.5),0,0.5*sin(2*PI*440*t))|if(lt(t,1.5),0,0.5*sin(2*PI*440*t))':s=44100[a]",
].join(';');
ffmpeg('-filter_complex', quadPicture, '-map', '[v]', '-map', '[a]', '-t', '3',
  '-c:v', 'libx264', '-g', '25', '-c:a', 'aac', '-b:a', '128k',
  '-metadata', 'title=PRIVATE_TITLE', '-metadata', 'artist=PRIVATE_ARTIST', '-metadata', 'comment=PRIVATE_COMMENT',
  '-metadata', 'location=+17.3850+078.4867/', '-metadata', 'creation_time=2024-05-06T07:08:09Z',
  '-metadata:s:v', 'handler_name=PRIVATE_HANDLER', '-metadata:s:a', 'language=tel', `${dir}/quad.mp4`);
// The same clip with a non-ASCII name, and one marked as recorded sideways the way phones do it (shown as 240x320).
await copyFile(`${dir}/quad.mp4`, `${dir}/видео 影片.mp4`);
ffmpeg('-display_rotation:v:0', '90', '-i', `${dir}/quad.mp4`, '-c', 'copy', `${dir}/rotated.mp4`);
// Other containers and codecs. MKV holds H.264 + AAC (can be remuxed to MP4 but not to WebM). AVI holds MPEG-4 + MP3,
// which browser codecs cannot read, so it always takes the FFmpeg path. The MOV has no audio track.
ffmpeg('-i', `${dir}/quad.mp4`, '-c', 'copy', `${dir}/clip.mkv`);
ffmpeg('-i', `${dir}/quad.mp4`, '-t', '2', '-c:v', 'mpeg4', '-q:v', '4', '-c:a', 'libmp3lame', `${dir}/clip.avi`);
ffmpeg('-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=25', '-t', '1.5', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an', `${dir}/silent.mov`);
ffmpeg('-f', 'lavfi', '-i', 'testsrc2=size=240x320:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=660:sample_rate=48000', '-t', '2',
  '-c:v', 'libvpx', '-b:v', '300k', '-c:a', 'libopus', `${dir}/portrait.webm`);
// A longer 720p clip for compression and frame extraction at long intervals.
ffmpeg('-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=330:sample_rate=44100', '-t', '12',
  '-c:v', 'libx264', '-preset', 'veryfast', '-b:v', '3000k', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ac', '2', `${dir}/long-720p.mp4`);
// Upright phone clips for the "Maximum resolution" option, which limits the short side. One is stored upright (720x1280),
// one is stored sideways with a rotation flag the way phones record (1280x720, shown as 720x1280), and one is an AVI
// (540x960) that only the FFmpeg engine can read.
ffmpeg('-f', 'lavfi', '-i', 'testsrc2=size=720x1280:rate=25', '-t', '1.2', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-an', `${dir}/tall-720x1280.mp4`);
ffmpeg('-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=25', '-t', '1.2', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-an', `${dir}/wide-1280x720.mp4`);
ffmpeg('-display_rotation:v:0', '90', '-i', `${dir}/wide-1280x720.mp4`, '-c', 'copy', `${dir}/tall-flagged.mp4`);
ffmpeg('-f', 'lavfi', '-i', 'testsrc2=size=540x960:rate=25', '-t', '1', '-c:v', 'mpeg4', '-q:v', '5', '-an', `${dir}/tall-540x960.avi`);
// An 880 Hz tone to add to a video.
ffmpeg('-f', 'lavfi', '-i', 'sine=frequency=880:sample_rate=44100', '-t', '2', '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '128k', `${dir}/tone.mp3`);
// anim.gif: five 100x80 frames of one colour each, 0.2 s per frame.
const gifColours = ['red', 'lime', 'blue', 'yellow', 'white'];
ffmpeg(...gifColours.flatMap(c => ['-f', 'lavfi', '-i', `color=c=${c}:s=100x80:r=5:d=0.2`]), '-filter_complex', `${gifColours.map((_, i) => `[${i}:v]`).join('')}concat=n=5:v=1:a=0,settb=1/5,setpts=N`, '-r', '5', `${dir}/anim.gif`);
// Still images of different kinds and sizes for Create GIF.
ffmpeg('-f', 'lavfi', '-i', 'color=c=red:s=120x90', '-frames:v', '1', `${dir}/still-1.png`);
ffmpeg('-f', 'lavfi', '-i', 'color=c=lime:s=120x90', '-frames:v', '1', '-q:v', '2', `${dir}/still-2.jpg`);
{
  const canvas = createCanvas(60, 90);
  const context = canvas.getContext('2d');
  context.fillStyle = '#0000ff';
  context.fillRect(0, 0, 60, 90);
  await writeFile(`${dir}/still-3.webp`, canvas.toBuffer('image/webp'));
}
// Wrong inputs: text with a video name, a real MP4 header followed by garbage, and an empty file.
await writeFile(`${dir}/not-a-video.mp4`, 'NOT_A_VIDEO_PRIVATE');
await writeFile(`${dir}/broken.mp4`, Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.from([0, 0, 2, 0]), Buffer.from('isomiso2'), Buffer.alloc(4096, 0x5a)]));
await writeFile(`${dir}/empty.mp4`, '');

const expected = ['quad.mp4', 'видео 影片.mp4', 'rotated.mp4', 'clip.mkv', 'clip.avi', 'silent.mov', 'portrait.webm', 'long-720p.mp4', 'tall-720x1280.mp4', 'wide-1280x720.mp4', 'tall-flagged.mp4', 'tall-540x960.avi', 'tone.mp3', 'anim.gif', 'still-1.png', 'still-2.jpg', 'still-3.webp', 'not-a-video.mp4', 'broken.mp4'];
for (const name of expected) if (!(await stat(`${dir}/${name}`)).size) throw new Error(`Fixture video/${name} was generated empty.`);
console.log(`Generated ${expected.length + 1} video-test fixtures.`);
