import fs from 'fs';
let content = fs.readFileSync('src/main.tsx', 'utf8');

const videoSettings = `
{tool.id==='video-convert'&&<label className="checkbox"><input type="checkbox" checked={o.remux===true} onChange={e=>set('remux',e.target.checked)}/>Attempt fast remux (no re-encoding, may fail if codecs are incompatible)</label>}
{tool.id==='video-trim'&&<>
  {number('start','Start (seconds)',0,86400,.1)}
  {number('end','End (seconds)',.1,86400,.1)}
  <label className="checkbox"><input type="checkbox" checked={o.fastTrim===true} onChange={e=>set('fastTrim',e.target.checked)}/>Fast mode (cut at nearest keyframe, no re-encoding)</label>
</>}
`;

content = content.replace(/\{tool\.category==='video'&&<>/, `{tool.category==='video'&&<>${videoSettings}`);

fs.writeFileSync('src/main.tsx', content);
console.log('Patched main.tsx for video tools');
