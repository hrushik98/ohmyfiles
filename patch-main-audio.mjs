import fs from 'fs';

let content = fs.readFileSync('src/main.tsx', 'utf8');

const audioSettings = `
{tool.id==='audio-merge'&&<label className="checkbox"><input type="checkbox" checked={o.crossfade===true} onChange={e=>set('crossfade',e.target.checked)}/>Add crossfade between tracks</label>}
{tool.id==='audio-normalize'&&select('normalizeLevel','Normalization Level',[['peak','Peak Normalization (0dB)'],['loudness','Loudness Normalization (-14 LUFS)']])}
{tool.id==='audio-speed'&&<>
  {number('speed','Speed multiplier (e.g. 1.5)',0.5,2.0,0.1)}
  <label className="checkbox"><input type="checkbox" checked={o.preservePitch!==false} onChange={e=>set('preservePitch',e.target.checked)}/>Preserve pitch</label>
</>}
`;

content = content.replace(/\{tool\.id==='audio-trim'&&<>/, `${audioSettings}\n{tool.id==='audio-trim'&&<>`);

fs.writeFileSync('src/main.tsx', content);
console.log('Patched main.tsx for audio');
