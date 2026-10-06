import fs from 'fs';

let content = fs.readFileSync('src/main.tsx', 'utf8');

const ocrSetting = `{tool.id==='pdf-ocr'&&select('language','Language',[['eng','English'],['spa','Spanish'],['fra','French']])}`;
content = content.replace(/\{tool\.id==='pdf-merge'&&<p className="small">Drag files to reorder, or use the arrow buttons\. All pages are included\.<\/p>\}/, 
  `{tool.id==='pdf-merge'&&<p className="small">Drag files to reorder, or use the arrow buttons. All pages are included.</p>}${ocrSetting}`
);

fs.writeFileSync('src/main.tsx', content);
console.log('Patched main.tsx for OCR');
