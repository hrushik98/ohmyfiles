import fs from 'fs';

let content = fs.readFileSync('src/main.tsx', 'utf8');

const batchSettings = `
{tool.id==='image-batch'&&<>
  {select('format','Output format',[['webp','WebP'],['jpg','JPG'],['png','PNG'],['avif','AVIF']])}
  <label>Quality <span>{String(o.quality)}%</span><input type="range" min={1} max={100} value={Number(o.quality)} onChange={e=>set('quality',Number(e.target.value))}/></label>
  {select('resizeMode','Resize by',[['none','Do not resize'],['pixels','Pixels'],['percentage','Percentage']])}
  {o.resizeMode==='percentage'?number('percent','Scale (%)',1,400):o.resizeMode==='pixels'?<>
    {number('width','Width (px)',1,16384)}
    {o.aspect===false&&number('height','Height (px)',1,16384)}
    <label className="checkbox"><input type="checkbox" checked={o.aspect!==false} onChange={e=>set('aspect',e.target.checked)}/>Keep aspect ratio</label>
  </>:null}
</>}
`;

content = content.replace(/\{tool\.category==='image'&&<>/, `{tool.category==='image'&&<>${batchSettings}`);
content = content.replace(/\[\['webp','WebP'\],\['jpg','JPG'\],\['png','PNG'\]\]/, `[['webp','WebP'],['jpg','JPG'],['png','PNG'],['avif','AVIF']]`);

fs.writeFileSync('src/main.tsx', content);
console.log('Patched main.tsx for image-batch');
