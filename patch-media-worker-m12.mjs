import fs from 'fs';

let content = fs.readFileSync('src/workers/media.worker.ts', 'utf-8');

// 1. Add tools to the advanced feature array so they force FFmpeg
const arrayStr = "['audio-fade', 'audio-merge', 'audio-normalize', 'audio-speed', 'video-convert', 'video-trim', 'video-mix-audio', 'video-crop', 'media-metadata', 'video-rotate', 'video-thumbnails', 'media-create-gif', 'media-gif-extract']";
const newArrayStr = "['audio-fade', 'audio-merge', 'audio-normalize', 'audio-speed', 'video-convert', 'video-trim', 'video-mix-audio', 'video-crop', 'media-metadata', 'video-metadata', 'video-rotate', 'video-thumbnails', 'media-create-gif', 'media-gif-extract', 'audio-pitch', 'audio-reverse', 'video-merge', 'video-loop', 'video-reverse']";
content = content.replace(arrayStr, newArrayStr);

// 2. Add video-metadata to media-metadata block
content = content.replace("if (job.toolId === 'media-metadata') {", "if (job.toolId === 'media-metadata' || (job.toolId === 'video-metadata' && job.options.action !== 'strip')) {");

// 3. Add ffmpeg argument logic in compatibilityProcess
const trimBlock = "    if (job.toolId === 'video-trim') { args.push('-ss', String(job.options.start), '-t', String(Number(job.options.end) - Number(job.options.start))); }";

const newLogic = `
    if (job.toolId === 'audio-pitch') {
      const st = Number(job.options.semitones) || 0;
      const ratio = Math.pow(2, st / 12);
      args.push('-filter:a', \`asetrate=44100*\${ratio},atempo=\${1/ratio}\`);
    } else if (job.toolId === 'audio-reverse') {
      args.push('-filter:a', 'areverse');
    } else if (job.toolId === 'video-reverse') {
      if (job.options.audio !== false) {
        args.push('-vf', 'reverse', '-af', 'areverse');
      } else {
        args.push('-vf', 'reverse', '-an');
      }
    } else if (job.toolId === 'video-metadata' && job.options.action === 'strip') {
      args.push('-map_metadata', '-1', '-c:v', 'copy', '-c:a', 'copy');
    }
`;

content = content.replace(trimBlock, trimBlock + newLogic);

// For video-loop, -stream_loop needs to go BEFORE -i source
const beforeSource = "    args = ['-nostdin','-protocol_whitelist','file,pipe','-i',source];";
const loopLogic = `
    if (job.toolId === 'video-loop') {
      const count = Number(job.options.count) || 2;
      args = ['-nostdin','-protocol_whitelist','file,pipe','-stream_loop', String(count - 1), '-i', source];
    } else {
      args = ['-nostdin','-protocol_whitelist','file,pipe','-i', source];
    }
`;
content = content.replace(beforeSource, loopLogic);

// For video-merge (concat)
const initialArgs = "    let args:string[]=[];";
const mergeLogic = `
    let args:string[]=[];
    if (job.toolId === 'video-merge') {
      args = ['-nostdin', '-protocol_whitelist', 'file,pipe'];
      let filterComplex = '';
      for (let i = 0; i < job.inputs.length; i++) {
        const inputName = 'input' + i + '_' + job.inputs[i].name;
        core.FS.writeFile(inputName, new Uint8Array(await job.inputs[i].arrayBuffer()));
        args.push('-i', inputName);
        filterComplex += \`[\${i}:v:0][\${i}:a:0]\`;
      }
      filterComplex += \`concat=n=\${job.inputs.length}:v=1:a=1[v][a]\`;
      args.push('-filter_complex', filterComplex, '-map', '[v]', '-map', '[a]');
      args.push(out);
      core.exec(...args);
      const bytes = core.FS.readFile(out);
      return { name: job.inputs[0].name.replace(/\\.[^.]+$/, '') + '-merged.' + format, blob: new Blob([new Uint8Array(bytes)], { type: video ? 'video/' + format : 'audio/' + format }) };
    }
`;
content = content.replace(initialArgs, mergeLogic);

fs.writeFileSync('src/workers/media.worker.ts', content, 'utf-8');
console.log("Updated media.worker.ts");
