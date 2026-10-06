import fs from 'fs';

let content = fs.readFileSync('src/main.tsx', 'utf-8');

const insertPoint = "{tool.id==='image-metadata'&&<p";

const newUIs = `
{tool.id==='image-palette'&&<>
  {number('count', 'Number of Colors', 1, 20)}
  {select('format', 'Output Format', [['json', 'JSON'], ['txt', 'Text List']])}
</>}

{tool.id==='image-svg-rasterizer'&&<>
  {number('width', 'Target Width (px)', 1, 16384)}
  {select('format', 'Format', [['png', 'PNG'], ['jpeg', 'JPEG']])}
  {o.format==='jpeg'&&<label>Quality <span>{String(o.quality)}%</span><input type="range" min={1} max={100} value={Number(o.quality)} onChange={e=>set('quality',Number(e.target.value))}/></label>}
  <p className="small">SVG files are rasterized locally. No external resources are loaded.</p>
</>}

{tool.id==='media-gif-extract'&&<>
  {select('output', 'Output', [['zip', 'ZIP Archive'], ['images', 'Individual Images']])}
</>}

{tool.id==='media-create-gif'&&<>
  {number('fps', 'Frames Per Second', 1, 60)}
  {number('width', 'Max Width', 10, 1920)}
  <label className="checkbox"><input type="checkbox" checked={o.loop!==false} onChange={e=>set('loop',e.target.checked)}/>Loop infinitely</label>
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
