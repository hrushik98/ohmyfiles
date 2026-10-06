import fs from 'fs';
let content = fs.readFileSync('src/workers/media.worker.ts', 'utf8');

content = content.replace(/    throw new Error\('This advanced feature requires the compatibility engine\.'\);\n  \}\n\n    throw new Error\('This advanced feature requires the compatibility engine\.'\);\n  \}/, 
`    throw new Error('This advanced feature requires the compatibility engine.');\n  }`);

fs.writeFileSync('src/workers/media.worker.ts', content);
console.log('Fixed extra brace');
