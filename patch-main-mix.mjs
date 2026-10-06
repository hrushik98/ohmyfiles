import fs from 'fs';
let content = fs.readFileSync('src/main.tsx', 'utf8');

const mixSettings = `
{tool.id==='video-mix-audio'&&<>
  {select('mixMode','Audio mode',[['replace','Replace video audio'],['mix','Mix with video audio']])}
</>}
`;

content = content.replace(/\{tool\.id==='video-trim'&&<>/, `${mixSettings}\n{tool.id==='video-trim'&&<>`);

fs.writeFileSync('src/main.tsx', content);
console.log('Patched main.tsx for mix');
