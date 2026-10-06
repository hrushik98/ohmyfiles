import { pipeline, env } from '@xenova/transformers';

env.allowLocalModels = false;

let transcriber: any = null;

async function decodeAudioWithFFmpeg(file: File, progress: (p: number, msg: string) => void): Promise<Float32Array> {
  const mode = 'single';
  const path = `/engines/ffmpeg/${mode}/`;
  const module = await import(/* @vite-ignore */ path + 'ffmpeg-core.js');
  const core = await module.default({
    locateFile: (name: string) => path + name,
    mainScriptUrlOrBlob: new URL(path + 'ffmpeg-core.js', self.location.origin).href + '#' + btoa(JSON.stringify({
      wasmURL: new URL(path + 'ffmpeg-core.wasm', self.location.origin).href,
      workerURL: new URL(path + 'ffmpeg-core.worker.js', self.location.origin).href
    }))
  });
  
  try {
    core.setLogger(() => {});
    core.setProgress(({ progress: n }: { progress: number }) => {
      if (Number.isFinite(n) && n >= 0 && n <= 1) {
        progress(n, 'Decoding audio for transcription');
      }
    });

    const ext = file.name.split('.').pop()?.replace(/[^a-z0-9]/gi, '') || 'bin';
    const source = 'input.' + ext;
    core.FS.writeFile(source, new Uint8Array(await file.arrayBuffer()));
    
    // Decode to 16kHz, mono, PCM 16-bit
    const args = ['-i', source, '-ar', '16000', '-ac', '1', '-f', 'wav', 'output.wav'];
    core.exec(...args);
    if (core.ret !== 0) throw new Error('Could not decode audio.');
    
    const wavBytes: Uint8Array = core.FS.readFile('output.wav');
    // Parse WAV (skip 44 byte header)
    const i16 = new Int16Array(wavBytes.buffer, wavBytes.byteOffset + 44, (wavBytes.length - 44) / 2);
    const f32 = new Float32Array(i16.length);
    for (let i = 0; i < i16.length; i++) {
      f32[i] = i16[i] / 32768.0;
    }
    return f32;
  } finally {
    core.exit?.();
  }
}

self.onmessage = async (e: MessageEvent) => {
  const started = performance.now();
  const job = e.data?.job;
  if (!job || !job.inputs || job.inputs.length === 0) return;
  const jobId: string = job.id;
  const options = job.options ?? {};
  const file = job.inputs[0];
  const say = (progress: number | null, stage: string) => self.postMessage({ type: 'progress', jobId, value: { progress, stage } });

  try {
    if (!transcriber) {
      env.remoteHost = new URL('/engines/models/', self.location.origin).href;
      env.remotePathTemplate = '{model}/';

      say(null, 'Downloading transcription model (explicit, one-time, cached for offline use)');
      transcriber = await pipeline('automatic-speech-recognition', 'Xenova/whisper-tiny', {
        progress_callback: (info: any) => {
          if (info.status === 'progress') {
            say(info.progress / 100, `Downloading transcription model (${info.file})`);
          }
        }
      });
    }

    const audioData = await decodeAudioWithFFmpeg(file, (p, msg) => {
      say(p, msg);
    });

    say(null, 'Transcribing locally in 30s chunks (long audio is processed piece by piece)');

    const language = options?.language === 'auto' ? undefined : options?.language || 'en';
    
    // Run Whisper
    const result = await transcriber(audioData, {
      language,
      task: 'transcribe',
      return_timestamps: true,
      chunk_length_s: 30,
      stride_length_s: 5,
    });

    const format = String(options?.outputFormat || 'txt');
    let text = result.text;
    let mime = 'text/plain';

    if (format === 'srt' || format === 'vtt') {
      const chunks = result.chunks;
      const formatTime = (time: number, isVtt: boolean) => {
        const d = new Date(time * 1000);
        const h = String(d.getUTCHours()).padStart(2, '0');
        const m = String(d.getUTCMinutes()).padStart(2, '0');
        const s = String(d.getUTCSeconds()).padStart(2, '0');
        const ms = String(d.getUTCMilliseconds()).padStart(3, '0');
        return isVtt ? `${h}:${m}:${s}.${ms}` : `${h}:${m}:${s},${ms}`;
      };

      if (format === 'srt') {
        text = chunks.map((c: any, i: number) => {
          const start = formatTime(c.timestamp[0], false);
          const end = formatTime(c.timestamp[1] || (c.timestamp[0] + 1), false);
          return `${i + 1}\n${start} --> ${end}\n${c.text.trim()}\n`;
        }).join('\n');
      } else {
        mime = 'text/vtt';
        text = 'WEBVTT\n\n' + chunks.map((c: any, i: number) => {
          const start = formatTime(c.timestamp[0], true);
          const end = formatTime(c.timestamp[1] || (c.timestamp[0] + 1), true);
          return `${i + 1}\n${start} --> ${end}\n${c.text.trim()}\n`;
        }).join('\n');
      }
    }

    const langNote = (options?.language === 'auto' || !options?.language)
      ? '\n\n[Note: language was auto-detected and may be uncertain, especially with background noise, overlapping speakers, accents, music, code-switching or low-quality recordings. No speaker diarization is performed.]'
      : '';
    const resultBlob = new Blob([text + (format === 'txt' ? langNote : '')], { type: mime });

    self.postMessage({
      type: 'result',
      jobId,
      result: {
        files: [{ name: file.name.replace(/\.[^.]+$/, '') + '-transcript.' + format, blob: resultBlob }],
        inputBytes: file.size,
        outputBytes: resultBlob.size,
        processingTimeMs: performance.now() - started,
        engineUsed: 'whisper-tiny (local, 30s chunks; no translation or diarization claimed)',
      }
    });

  } catch (error: any) {
    self.postMessage({ type: 'error', jobId, error: error?.message || 'Transcription failed' });
  }
};
