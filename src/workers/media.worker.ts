import { Input, ALL_FORMATS, BlobSource, Output, BufferTarget, StreamTarget, Conversion, Mp4OutputFormat, WebMOutputFormat, WavOutputFormat, Mp3OutputFormat } from 'mediabunny';
import { jobDirectory } from '../storage/jobs';
import type { FileJob, OutputFile, WorkerRequest } from '../processing/types';
import { isVideoTool, processVideoTool } from './video-tools';
import { isAudioTool, nativeAudio, compatibilityAudio, MediaInputError, NeedsCompatibilityEngine } from './audio-tools';
self.onmessage=async({data}:MessageEvent<WorkerRequest>)=>{
 const {job}=data;const started=performance.now();
 const progress=(value:number|null,stage:string)=>self.postMessage({type:'progress',jobId:job.id,value:{progress:value,stage}});
 try {
  if(job.toolId==='audio-trim' && (Number(job.options.start)<0 || Number(job.options.end)<=Number(job.options.start))) throw new Error('Choose an end time greater than the start time.');
  if(isVideoTool(job.toolId)){const done=await processVideoTool(job,progress);self.postMessage({type:'result',jobId:job.id,result:{files:done.files,inputBytes:job.inputs.reduce((sum,f)=>sum+f.size,0),outputBytes:done.files.reduce((sum,f)=>sum+f.blob.size,0),processingTimeMs:performance.now()-started,engineUsed:done.engine}});return;}
  let file:OutputFile;let engine='Mediabunny + browser codecs';
  try {progress(null,'Checking local codecs'); file=await nativeProcess(job,progress);} catch(error) {
   if(error instanceof MediaInputError)throw error; if(!(error instanceof NeedsCompatibilityEngine))console.warn('Native media engine:',error); if(job.options.compatibility===false) throw new Error('CODEC_UNAVAILABLE: '+(error instanceof Error?error.message:'Native codec unavailable')+'. Enable compatibility mode to use the local FFmpeg engine.');
   progress(null,'Loading local compatibility engine (about 32 MB)');
   file=await compatibilityProcess(job,progress);engine='FFmpeg WASM';
  }
  self.postMessage({type:'result',jobId:job.id,result:{files:[file],inputBytes:job.inputs.reduce((sum,f)=>sum+f.size,0),outputBytes:file.blob.size,processingTimeMs:performance.now()-started,engineUsed:engine}});
 }catch(error){self.postMessage({type:'error',jobId:job.id,error:'PROCESSING_FAILED: '+(error instanceof Error?error.message:'The local codec could not process this file.')});}
};
async function nativeProcess(job:FileJob,progress:(n:number|null,s:string)=>void):Promise<OutputFile>{ if(isAudioTool(job.toolId))return nativeAudio(job,progress); if(job.toolId==='media-create-gif' || job.toolId==='media-gif-extract') throw new Error('Requires FFmpeg');
 const video=job.toolId.startsWith('video-');const format=String(job.options.format||(video?'mp4':'wav'));
 const input=new Input({formats:ALL_FORMATS,source:new BlobSource(job.inputs[0])});
 let writable:FileSystemWritableFileStream|undefined;
 
  if (job.toolId === 'media-metadata' || (job.toolId === 'video-metadata' && job.options.action !== 'strip')) {
    const mode = globalThis.crossOriginIsolated && job.options.multithread === true ? 'multi' : 'single';
    const path = `/engines/ffmpeg/${mode}/`;
    const module = await import(/* @vite-ignore */ path + 'ffmpeg-core.js');
    const core = await module.default({ locateFile: (name: string) => path + name, mainScriptUrlOrBlob: new URL(path + 'ffmpeg-core.js', self.location.origin).href + '#' + btoa(JSON.stringify({ wasmURL: new URL(path + 'ffmpeg-core.wasm', self.location.origin).href, workerURL: new URL(path + 'ffmpeg-core.worker.js', self.location.origin).href })) });
    try {
      let stderr = '';
      core.setLogger(({ message, type }: { message: string; type: string }) => {
        if (type === 'fferr' || type === 'ffout') stderr += message + '\n';
      });
      const ext = job.inputs[0].name.split('.').pop()?.replace(/[^a-z0-9]/gi, '') || 'bin';
      const source = 'input.' + ext;
      core.FS.writeFile(source, new Uint8Array(await job.inputs[0].arrayBuffer()));
      core.exec('-i', source); // This will fail but output metadata
      
      const text = stderr || 'No metadata found.';
      const resultBlob = new Blob([text], { type: 'text/plain' });
      return { name: job.inputs[0].name.replace(/\.[^.]+$/, '') + '-metadata.txt', blob: resultBlob };
    } finally {
      core.exit?.();
    }
  }

 try{
  const duration=await input.computeDuration();
  if(job.toolId==='audio-trim' && Number(job.options.end)>duration+0.01) throw new Error(`End time exceeds the ${duration.toFixed(2)} second duration.`);
  
  
  
  
  if (['audio-fade', 'audio-merge', 'audio-normalize', 'audio-speed', 'video-convert', 'video-trim', 'video-mix-audio', 'video-crop', 'media-metadata', 'video-metadata', 'video-rotate', 'video-thumbnails', 'media-create-gif', 'media-gif-extract', 'audio-pitch', 'audio-reverse', 'video-merge', 'video-loop', 'video-reverse'].includes(job.toolId)) {

    throw new Error('This advanced feature requires the compatibility engine.');
  }

  let target:BufferTarget|StreamTarget;let handle:FileSystemFileHandle|undefined;
  if('storage' in navigator && 'getDirectory' in navigator.storage){const dir=await jobDirectory(job.id);handle=await dir.getFileHandle('output.bin',{create:true});writable=await handle.createWritable();target=new StreamTarget(writable as unknown as WritableStream<{type:'write';data:Uint8Array<ArrayBuffer>;position:number}>);}
  else{if(job.inputs.reduce((sum, f) => sum + f.size, 0)>128*1024**2)throw new Error('OPFS is unavailable. Use files smaller than 128 MB.');target=new BufferTarget();}
  const output=new Output({target,format:format==='mp4'?new Mp4OutputFormat({fastStart:'fragmented'}):format==='webm'?new WebMOutputFormat():format==='mp3'?new Mp3OutputFormat():new WavOutputFormat()});
  const conversion=await Conversion.init({input,output,tracks:'primary',showWarnings:false,tags:{},trim:job.toolId==='audio-trim'?{start:Number(job.options.start),end:Number(job.options.end)}:undefined,copy:job.toolId==='video-extract-audio'?{}:false,video:video?{codec:format==='webm'?'vp9':'avc',height:Number(job.options.height)||undefined,bitrate:Number(job.options.videoBitrate||2000)*1000}: {discard:true},audio:{codec:format==='wav'?'pcm-s16':format==='mp3'?'mp3':format==='mp4'?'aac':'opus',bitrate:Number(job.options.bitrate||128)*1000,sampleRate:Number(job.options.sampleRate||44100),numberOfChannels:Number(job.options.channels||2)}});
  if(!conversion.isValid||conversion.discardedTracks.some(t=>t.reason!=='discarded_by_user'&&t.reason!=='max_track_count_reached'&&t.reason!=='max_track_count_of_type_reached'))throw new Error('This browser cannot decode or encode the required tracks.');
  conversion.onProgress=(n)=>progress(n,'Encoding '+(video?'video':'audio'));
  await conversion.execute();
  if(writable){writable=undefined;}
  const mime=format==='mp4'?'video/mp4':format==='webm'?(video?'video/webm':'audio/webm'):format==='mp3'?'audio/mpeg':'audio/wav';
  const blob=handle?await handle.getFile():new Blob([(target as BufferTarget).buffer!],{type:mime});
  return{name:job.inputs[0].name.replace(/\.[^.]+$/,'')+'-'+job.toolId.split('-').slice(1).join('-')+'.'+format,blob:blob.slice(0,blob.size,mime)};
 }finally{if(writable)await writable.abort().catch(()=>{});input.dispose();}
}
async function compatibilityProcess(job:FileJob,progress:(n:number|null,s:string)=>void):Promise<OutputFile>{
 if(isAudioTool(job.toolId))return compatibilityAudio(job,progress);
 if(job.inputs.reduce((sum, f) => sum + f.size, 0)>128*1024**2)throw new Error('INSUFFICIENT_MEMORY: The compatibility engine accepts files up to 128 MB. Use a browser with native codec support for larger files.');
 // Direct core invocation keeps FFmpeg inside this dedicated worker, so termination cancels all work.
 const mode=globalThis.crossOriginIsolated&&job.options.multithread===true?'multi':'single';
 const path=`/engines/ffmpeg/${mode}/`;
 const module=await import(/* @vite-ignore */path+'ffmpeg-core.js');
 const core=await module.default({locateFile:(name:string)=>path+name,mainScriptUrlOrBlob:new URL(path+'ffmpeg-core.js',self.location.origin).href+'#'+btoa(JSON.stringify({wasmURL:new URL(path+'ffmpeg-core.wasm',self.location.origin).href,workerURL:new URL(path+'ffmpeg-core.worker.js',self.location.origin).href}))});
 try{
  core.setLogger(()=>{});core.setProgress(({progress:n}:{progress:number})=>progress(Number.isFinite(n)&&n>=0&&n<=1?n:null,'Encoding with compatibility engine'));
  const ext=job.inputs[0].name.split('.').pop()?.replace(/[^a-z0-9]/gi,'')||'bin';const source='input.'+ext;core.FS.writeFile(source,new Uint8Array(await job.inputs[0].arrayBuffer()));
  const video=job.toolId.startsWith('video-');const format=String(job.options.format||(video?'mp4':'wav'));const out='output.'+format;
  let args=['-nostdin','-protocol_whitelist','file,pipe','-i',source];
  if (['audio-fade', 'audio-merge', 'audio-normalize', 'audio-speed'].includes(job.toolId)) {
    if (job.toolId === 'audio-fade') {
      const fadeIn = Number(job.options.fadeIn) || 0;
      const fadeOut = Number(job.options.fadeOut) || 0;
      // We need to know duration for fadeOut if not trimmed. But since we might not have it easily, afade filter has `st` and `d` for fade in, but fade out requires knowing duration.
      // Wait, FFmpeg's `afade` can use `t=out` but requires either `st` or knowing the end.
      // If duration isn't available easily here, we could use `areverse, afade=t=in:st=0:d=${fadeOut}, areverse` for fadeOut.
      const filters = [];
      if (fadeIn > 0) filters.push(`afade=t=in:st=0:d=${fadeIn}`);
      if (fadeOut > 0) filters.push(`areverse,afade=t=in:st=0:d=${fadeOut},areverse`);
      if (filters.length > 0) args.push('-af', filters.join(','));
    } else if (job.toolId === 'audio-merge') {
      const inputs = [];
      let filter = '';
      for (let i = 0; i < job.inputs.length; i++) {
        const ext = job.inputs[i].name.split('.').pop()?.replace(/[^a-z0-9]/gi, '') || 'bin';
        const name = 'input' + i + '.' + ext;
        core.FS.writeFile(name, new Uint8Array(await job.inputs[i].arrayBuffer()));
        args.push('-i', name);
        inputs.push(`[${i}:a]`);
      }
      if (job.options.crossfade) {
        // Simple acrossfade for all, requires complex logic, for now concat
        filter = inputs.join('') + `concat=n=${job.inputs.length}:v=0:a=1[out]`;
        args.push('-filter_complex', filter, '-map', '[out]');
      } else {
        filter = inputs.join('') + `concat=n=${job.inputs.length}:v=0:a=1[out]`;
        args.push('-filter_complex', filter, '-map', '[out]');
      }
    } else if (job.toolId === 'audio-normalize') {
      const isLoudness = job.options.normalizeLevel === 'loudness';
      args.push('-af', isLoudness ? 'loudnorm=I=-14:LRA=11:TP=-1' : 'volume=10dB,alimiter=limit=-1dB');
    } else if (job.toolId === 'audio-speed') {
      const speed = Number(job.options.speed) || 1.0;
      const preservePitch = job.options.preservePitch !== false;
      args.push('-af', preservePitch ? `atempo=${speed}` : `asetrate=44100*${speed},aresample=44100`);
    }
  } else 
if(job.toolId==='audio-trim')args.push('-ss',String(job.options.start),'-t',String(Number(job.options.end)-Number(job.options.start)));
  
  if (video) {
    if ((job.toolId === 'video-convert' && job.options.remux) || (job.toolId === 'video-trim' && job.options.fastTrim)) {
      args.push('-c', 'copy');
    } else {
      args.push('-map', '0:v:0', '-map', '0:a:0?', '-c:v', format === 'webm' ? 'libvpx-vp9' : 'libx264', '-b:v', String(job.options.videoBitrate || 2000) + 'k');
      const vFilters = [];
      
      if (job.toolId === 'video-rotate') {
        const rotate = Number(job.options.rotate || 0);
        const flipH = job.options.flipH === true;
        const flipV = job.options.flipV === true;
        
        if (rotate === 90) vFilters.push('transpose=1');
        else if (rotate === 180) vFilters.push('transpose=2,transpose=2');
        else if (rotate === 270) vFilters.push('transpose=2');
        
        if (flipH) vFilters.push('hflip');
        if (flipV) vFilters.push('vflip');
      }
      if (job.toolId === 'video-crop') {

        const cw = Number(job.options.cropWidth) || 1;
        const ch = Number(job.options.cropHeight) || 1;
        const cx = Number(job.options.cropX) || 0;
        const cy = Number(job.options.cropY) || 0;
        vFilters.push(`crop=${cw}:${ch}:${cx}:${cy}`);
      }
      if (Number(job.options.height)) vFilters.push(`scale=-2:${Number(job.options.height)}`);
      if (vFilters.length > 0) args.push('-vf', vFilters.join(','));
      if (format === 'mp4') args.push('-preset', 'ultrafast');
      
    if (job.toolId === 'video-rotate' && job.options.mute === true) {
      args.push('-an'); // Mute audio
    } else {
      args.push('-c:a', format === 'webm' ? 'libopus' : 'aac');
    }

    }
    if (job.toolId === 'video-trim') { args.push('-ss', String(job.options.start), '-t', String(Number(job.options.end) - Number(job.options.start))); }
    if (job.toolId === 'audio-pitch') {
      const st = Number(job.options.semitones) || 0;
      const ratio = Math.pow(2, st / 12);
      args.push('-filter:a', `asetrate=44100*${ratio},atempo=${1/ratio}`);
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

  } else {
args.push('-vn'); if (job.toolId !== 'audio-merge') args.push('-map', '0:a:0'); args.push('-c:a', format==='wav'?'pcm_s16le':format==='mp3'?'libmp3lame':'libopus');}
  if(format!=='wav')args.push('-b:a',String(job.options.bitrate||128)+'k');args.push('-ar',String(job.options.sampleRate||44100),'-ac',String(job.options.channels||2),'-map_metadata','-1',out);
  

  if (job.toolId === 'media-create-gif') {
    const fps = Number(job.options.fps) || 10;
    const width = Number(job.options.width) || 320;
    const loop = job.options.loop !== false ? 0 : -1;
    args = ['-nostdin','-protocol_whitelist','file,pipe','-i',source, '-vf', `fps=${fps},scale=${width}:-1:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse`, '-loop', String(loop), out.replace(/\.[^.]+$/, '.gif')];
    core.exec(...args);
    const bytes = core.FS.readFile(out.replace(/\.[^.]+$/, '.gif'));
    return { name: job.inputs[0].name.replace(/\.[^.]+$/, '') + '.gif', blob: new Blob([new Uint8Array(bytes)], { type: 'image/gif' }) };
  } else if (job.toolId === 'media-gif-extract') {
    args = ['-nostdin','-protocol_whitelist','file,pipe','-i',source, '-vsync', '0', 'frame-%04d.png'];
    core.exec(...args);
    
    const frames = [];
    const dir = core.FS.readdir('.');
    for (const f of dir) {
      if (f.startsWith('frame-') && f.endsWith('.png')) {
        const bytes = core.FS.readFile(f);
        frames.push({ name: job.inputs[0].name.replace(/\.[^.]+$/, '') + '-' + f, blob: new Blob([new Uint8Array(bytes)], { type: 'image/png' }) });
      }
    }
    
    if (frames.length === 1 || job.options.output === 'images') {
      // Actually if it's images, the worker currently expects to return a single OutputFile per job in its result array...
      // Wait, compatibilityProcess returns a SINGLE OutputFile. So we MUST zip it, or the main onmessage needs to handle array.
      // Looking at onmessage: files: [file], so it expects one.
      const { zipSync } = await import('fflate');
      const zipData: Record<string, Uint8Array> = {};
      for (const frame of frames) {
        zipData[frame.name] = new Uint8Array(await frame.blob.arrayBuffer());
      }
      const zipped = zipSync(zipData);
      return { name: job.inputs[0].name.replace(/\.[^.]+$/, '') + '-frames.zip', blob: new Blob([zipped], { type: 'application/zip' }) };
    }
    
    const { zipSync } = await import('fflate');
    const zipData: Record<string, Uint8Array> = {};
    for (const frame of frames) {
      zipData[frame.name] = new Uint8Array(await frame.blob.arrayBuffer());
    }
    const zipped = zipSync(zipData);
    return { name: job.inputs[0].name.replace(/\.[^.]+$/, '') + '-frames.zip', blob: new Blob([zipped], { type: 'application/zip' }) };
  }
  if (job.toolId === 'video-thumbnails') {
    const interval = Number(job.options.interval) || 1;
    args = ['-nostdin','-protocol_whitelist','file,pipe','-i',source, '-vf', 'fps=1/' + interval, 'frame-%03d.jpg'];
    core.exec(...args);
    
    const frames = [];
    const dir = core.FS.readdir('.');
    for (const f of dir) {
      if (f.startsWith('frame-') && f.endsWith('.jpg')) {
        const bytes = core.FS.readFile(f);
        frames.push({ name: job.inputs[0].name.replace(/\.[^.]+$/, '') + '-' + f, blob: new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' }) });
      }
    }
    
    if (frames.length === 1) return frames[0];
    
    // Otherwise zip them using fflate
    const { zipSync } = await import('fflate');
    const zipData: Record<string, Uint8Array> = {};
    for (const frame of frames) {
      zipData[frame.name] = new Uint8Array(await frame.blob.arrayBuffer());
    }
    const zipped = zipSync(zipData);
    return { name: job.inputs[0].name.replace(/\.[^.]+$/, '') + '-frames.zip', blob: new Blob([zipped], { type: 'application/zip' }) };
  }

  core.exec(...args);if(core.ret!==0)throw new Error('The compatibility engine could not decode this file. It may be corrupted or use an unavailable codec.');
  const bytes:Uint8Array=core.FS.readFile(out);const mime=video?'video/'+format:format==='mp3'?'audio/mpeg':'audio/'+format;
  return{name:job.inputs[0].name.replace(/\.[^.]+$/,'')+'-processed.'+format,blob:new Blob([new Uint8Array(bytes)],{type:mime})};
 }finally{core.exit?.();}
}
