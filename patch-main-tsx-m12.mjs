import fs from 'fs';

let content = fs.readFileSync('src/main.tsx', 'utf-8');

const insertPoint = "{tool.id==='image-metadata'&&<p";

const newUIs = `
{tool.id==='audio-pitch'&&<>
  {number('semitones', 'Pitch Shift (Semitones)', -24, 24)}
  {select('format', 'Output Format', [['mp3', 'MP3'], ['wav', 'WAV'], ['aac', 'AAC']])}
</>}

{tool.id==='audio-reverse'&&<>
  {select('format', 'Output Format', [['mp3', 'MP3'], ['wav', 'WAV'], ['aac', 'AAC']])}
  <p className="small">Reverses the audio stream completely.</p>
</>}

{tool.id==='video-merge'&&<>
  {select('format', 'Output Format', [['mp4', 'MP4'], ['webm', 'WebM']])}
  <p className="small">Videos will be concatenated in the order they were uploaded. Videos should ideally have the same dimensions and frame rate.</p>
</>}

{tool.id==='video-loop'&&<>
  {number('count', 'Loop Count', 2, 100)}
  {select('format', 'Output Format', [['mp4', 'MP4'], ['webm', 'WebM']])}
</>}

{tool.id==='video-reverse'&&<>
  <label className="checkbox"><input type="checkbox" checked={o.audio!==false} onChange={e=>set('audio',e.target.checked)}/>Reverse Audio as well</label>
  {select('format', 'Output Format', [['mp4', 'MP4'], ['webm', 'WebM']])}
  <p className="small">Note: Reversing video can take a significant amount of memory and time for large files.</p>
</>}

{tool.id==='video-metadata'&&<>
  {select('action', 'Action', [['view', 'View Metadata'], ['strip', 'Strip Metadata (Export Clean Video)']])}
  {o.action==='strip'&&select('format', 'Output Format', [['mp4', 'MP4'], ['webm', 'WebM']])}
</>}

`;

const splitContent = content.split(insertPoint);
if (splitContent.length === 2) {
  content = splitContent[0] + newUIs + insertPoint + splitContent[1];
  fs.writeFileSync('src/main.tsx', content, 'utf-8');
  console.log("Updated main.tsx");
} else {
  console.error("Could not find insert point in main.tsx");
}
