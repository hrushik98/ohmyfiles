import fs from 'fs';

let content = fs.readFileSync('src/main.tsx', 'utf-8');

const insertPoint = "{tool.id==='image-metadata'&&<p";

const newUIs = `
{tool.id==='image-blur-pixelate'&&<>
  {select('effect', 'Effect', [['blur', 'Blur'], ['pixelate', 'Pixelate']])}
  {number('x', 'Region X (px)', 0, 16384)}
  {number('y', 'Region Y (px)', 0, 16384)}
  {number('width', 'Region Width (px)', 10, 16384)}
  {number('height', 'Region Height (px)', 10, 16384)}
  {o.effect==='blur'?number('strength', 'Blur Strength', 1, 100):number('strength', 'Pixel Size', 2, 100)}
  <p className="small">Visual obscuring does not guarantee underlying information cannot be inferred.</p>
</>}

{tool.id==='image-borders'&&<>
  {number('borderWidth', 'Border Width (px)', 0, 1000)}
  <label>Border Color<input type="color" value={String(o.borderColor || '#000000')} onChange={e=>set('borderColor',e.target.value)}/></label>
  {number('radius', 'Corner Radius (px)', 0, 1000)}
  <label>Background Color (if transparent)<input type="color" value={String(o.bgColor || '#ffffff')} onChange={e=>set('bgColor',e.target.value)}/></label>
</>}

{tool.id==='image-collage'&&<>
  {number('cols', 'Columns', 1, 20)}
  {number('gap', 'Gap (px)', 0, 500)}
  {number('padding', 'Padding (px)', 0, 500)}
  <label>Background Color<input type="color" value={String(o.bgColor || '#ffffff')} onChange={e=>set('bgColor',e.target.value)}/></label>
  <p className="small">The order of inputs determines the layout left-to-right, top-to-bottom.</p>
</>}

{tool.id==='image-sprite-sheet'&&<>
  {number('cols', 'Columns (0 = auto)', 0, 100)}
  {number('gap', 'Gap (px)', 0, 500)}
  {number('padding', 'Padding (px)', 0, 500)}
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
