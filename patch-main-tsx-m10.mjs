import fs from 'fs';

let content = fs.readFileSync('src/main.tsx', 'utf-8');

const insertPoint = "{tool.id==='pdf-to-html'";

const newUIs = `
{tool.id==='pdf-annotate'&&<>
  {select('type', 'Annotation Type', [['text', 'Text'], ['image', 'Image']])}
  {o.type!=='image'&&<label>Text<input type="text" value={String(o.text||'')} onChange={e=>set('text',e.target.value)}/></label>}
  {o.type==='image'&&<label>Image<input type="file" accept="image/png, image/jpeg" onChange={e=>{
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = () => set('image', reader.result);
      reader.readAsDataURL(file);
    }
  }}/></label>}
  <label>Pages (blank for all)<input type="text" value={String(o.pages||'')} placeholder="1-3, 5" onChange={e=>set('pages',e.target.value)}/></label>
  {number('x', 'X Position (px)', 0, 5000)}
  {number('y', 'Y Position (px)', 0, 5000)}
  {o.type!=='image'&&number('size', 'Font Size', 8, 144)}
</>}

{tool.id==='pdf-headers-footers'&&<>
  {select('position', 'Position', [['top-center', 'Top Center'], ['bottom-center', 'Bottom Center'], ['top-right', 'Top Right'], ['bottom-right', 'Bottom Right']])}
  <label>Format String<input type="text" value={String(o.format||'Page {n} of {total}')} placeholder="Page {n} of {total}" onChange={e=>set('format',e.target.value)}/></label>
  {number('size', 'Font Size', 8, 72)}
</>}

{tool.id==='pdf-export-options'&&<>
  {select('format', 'Standard', [['flatten', 'Flatten Annotations/Forms'], ['pdfa', 'PDF/A (Basic)'], ['grayscale', 'Convert to Grayscale']])}
  <p className="small">Export a modified copy of your PDF without external servers.</p>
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
