import fs from 'fs';

let content = fs.readFileSync('src/main.tsx', 'utf8');

const protectUnlock = `{tool.id==='pdf-protect'&&<label>Password<input type="password" value={String(o.password||'')} onChange={e=>set('password',e.target.value)}/></label>}{tool.id==='pdf-unlock'&&<label>Password<input type="password" value={String(o.password||'')} onChange={e=>set('password',e.target.value)}/></label>}{tool.id==='pdf-compress'&&select('level','Compression level',[['light','Light'],['balanced','Balanced'],['strong','Strong']])}`;

content = content.replace(/\{tool\.id==='pdf-merge'&&<p className="small">Drag files to reorder, or use the arrow buttons\. All pages are included\.<\/p>\}/, 
  `{tool.id==='pdf-merge'&&<p className="small">Drag files to reorder, or use the arrow buttons. All pages are included.</p>}${protectUnlock}`
);

fs.writeFileSync('src/main.tsx', content);
console.log('Patched main.tsx');
