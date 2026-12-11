import { pipeline, env } from '@xenova/transformers';
import { Input, ALL_FORMATS, BlobSource, AudioSampleSink } from 'mediabunny';

// Everything Whisper needs is served from this origin: the model files and the ONNX Runtime WebAssembly
// binaries (copied by scripts/prepare-engines.mjs). Nothing is fetched from a CDN, so it also runs offline.
env.allowLocalModels = false;
env.remoteHost = new URL('/engines/models/', self.location.origin).href;
env.remotePathTemplate = '{model}/';
env.backends.onnx.wasm.wasmPaths = new URL('/engines/models/onnxruntime/', self.location.origin).href;
// Only the SIMD builds are shipped. One thread keeps the download to a single 10 MB binary and avoids nested workers.
env.backends.onnx.wasm.numThreads = 1;
// The published model carries unused initializers and ONNX Runtime prints one warning for each while it loads.
// transformers.js 2 gives no way to lower the session log level, so exactly that message is dropped here.
const warn = console.warn.bind(console);
console.warn = (...args: unknown[]) => { if (!String(args[0]).includes('CleanUnusedInitializersAndNodeArgs')) warn(...args); };

import { TRANSCRIBE_LANGUAGES, collapseLoops, hasSpeech } from '../tools/transcribe';

const MODEL = 'Xenova/whisper-tiny';
const MODEL_RATE = 16000;
const WINDOW_SECONDS = 30;
const STRIDE_SECONDS = 5;
// A chosen language is only overruled when the model is this sure that it hears another one.
const MISMATCH_CONFIDENCE = 0.9;
// Auto-detect names a language that is not offered only when the model is at least this sure. Below that (music,
// noise, a faint voice) the likeliest offered language is used.
const UNSUPPORTED_CONFIDENCE = 0.5;

type Say = (progress: number | null, stage: string) => void;
type Chunk = { timestamp: [number, number | null]; text: string };

let transcriber: any = null;

/** Streaming windowed-sinc resampler to the 16 kHz mono signal Whisper expects. */
class Resampler {
  private readonly step: number;
  private readonly half: number;
  private readonly cutoff: number;
  private pending = new Float32Array(0);
  private offset = 0; // absolute input index of pending[0]
  private next = 0; // index of the next output sample
  private readonly parts: Float32Array[] = [];
  constructor(private readonly inputRate: number) {
    this.step = inputRate / MODEL_RATE;
    this.cutoff = Math.min(1, MODEL_RATE / inputRate) * 0.95; // relative to the input Nyquist frequency
    this.half = Math.ceil(8 / this.cutoff);
  }
  push(samples: Float32Array) {
    if (this.inputRate === MODEL_RATE) { this.parts.push(samples); return; }
    const joined = new Float32Array(this.pending.length + samples.length);
    joined.set(this.pending); joined.set(samples, this.pending.length);
    this.pending = joined;
    this.drain(false);
  }
  finish(): Float32Array {
    if (this.inputRate !== MODEL_RATE) this.drain(true);
    const total = this.parts.reduce((sum, part) => sum + part.length, 0);
    const out = new Float32Array(total);
    let at = 0;
    for (const part of this.parts) { out.set(part, at); at += part.length; }
    return out;
  }
  private drain(last: boolean) {
    const end = this.offset + this.pending.length;
    const out: number[] = [];
    for (;;) {
      const centre = this.next * this.step;
      if (last ? centre >= end : centre + this.half >= end) break;
      const from = Math.max(this.offset, Math.ceil(centre - this.half));
      const to = Math.min(end - 1, Math.floor(centre + this.half));
      let value = 0;
      for (let index = from; index <= to; index += 1) {
        const distance = index - centre;
        const x = Math.PI * distance * this.cutoff;
        const sinc = x === 0 ? 1 : Math.sin(x) / x;
        const window = 0.5 + 0.5 * Math.cos(Math.PI * distance / this.half);
        value += this.pending[index - this.offset] * sinc * window * this.cutoff;
      }
      out.push(value);
      this.next += 1;
    }
    this.parts.push(Float32Array.from(out));
    const keepFrom = Math.max(this.offset, Math.floor(this.next * this.step - this.half));
    this.pending = this.pending.slice(keepFrom - this.offset);
    this.offset = keepFrom;
  }
}

/** Decodes with the browser's own codecs. Throws when the file has no audio or the codec is not available. */
async function decodeNative(file: File, say: Say): Promise<Float32Array> {
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track) throw new Error('NO_AUDIO');
    if (!(await track.canDecode())) throw new Error('This browser cannot decode the audio track.');
    const duration = await track.computeDuration();
    let resampler: Resampler | null = null;
    for await (const sample of new AudioSampleSink(track).samples()) {
      try {
        resampler ??= new Resampler(sample.sampleRate);
        const frames = sample.numberOfFrames;
        const mono = new Float32Array(frames);
        const plane = new Float32Array(frames);
        for (let channel = 0; channel < sample.numberOfChannels; channel += 1) {
          sample.copyTo(plane, { planeIndex: channel, format: 'f32-planar' });
          for (let index = 0; index < frames; index += 1) mono[index] += plane[index] / sample.numberOfChannels;
        }
        resampler.push(mono);
        if (duration > 0) say(Math.min(1, (sample.timestamp + sample.duration) / duration), 'Reading audio');
      } finally { sample.close(); }
    }
    if (!resampler) throw new Error('NO_AUDIO');
    return resampler.finish();
  } finally { input.dispose(); }
}

/** Fallback for formats the browser cannot decode: the local FFmpeg build writes raw 16 kHz mono floats. */
async function decodeWithFFmpeg(file: File, say: Say): Promise<Float32Array> {
  if (file.size > 128 * 1024 ** 2) throw new Error('This browser cannot decode the file, and the compatibility engine accepts files up to 128 MB.');
  say(null, 'Loading local compatibility engine (about 32 MB)');
  const path = '/engines/ffmpeg/single/';
  const module = await import(/* @vite-ignore */ path + 'ffmpeg-core.js');
  const core = await module.default({
    locateFile: (name: string) => path + name,
    mainScriptUrlOrBlob: new URL(path + 'ffmpeg-core.js', self.location.origin).href + '#' + btoa(JSON.stringify({
      wasmURL: new URL(path + 'ffmpeg-core.wasm', self.location.origin).href,
      workerURL: new URL(path + 'ffmpeg-core.worker.js', self.location.origin).href,
    })),
  });
  try {
    let log = '';
    core.setLogger(({ message }: { message: string }) => { log += message + '\n'; });
    core.setProgress(({ progress: n }: { progress: number }) => say(Number.isFinite(n) && n >= 0 && n <= 1 ? n : null, 'Reading audio with the compatibility engine'));
    const ext = file.name.split('.').pop()?.replace(/[^a-z0-9]/gi, '') || 'bin';
    const source = 'input.' + ext;
    core.FS.writeFile(source, new Uint8Array(await file.arrayBuffer()));
    core.exec('-nostdin', '-i', source, '-vn', '-map', '0:a:0', '-ar', String(MODEL_RATE), '-ac', '1', '-f', 'f32le', 'output.pcm');
    if (core.ret !== 0) {
      if (/does not contain any stream|matches no streams/i.test(log)) throw new Error('NO_AUDIO');
      throw new Error('This file could not be decoded. It may be corrupted or use an unsupported codec.');
    }
    const bytes: Uint8Array = core.FS.readFile('output.pcm');
    return new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength - bytes.byteLength % 4));
  } finally { core.exit?.(); }
}

async function decodeAudio(file: File, say: Say): Promise<Float32Array> {
  try { return await decodeNative(file, say); }
  catch (error) {
    if (error instanceof Error && error.message === 'NO_AUDIO') throw error;
    return decodeWithFFmpeg(file, say);
  }
}

const OFFERED = Object.keys(TRANSCRIBE_LANGUAGES);
const offeredNames = () => { const names = Object.values(TRANSCRIBE_LANGUAGES); return names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1]; };
const languageName = (code: string) => {
  if (TRANSCRIBE_LANGUAGES[code]) return TRANSCRIBE_LANGUAGES[code];
  try { const name = new Intl.DisplayNames(['en'], { type: 'language' }).of(code); return name && name !== code ? name : `another language (${code})`; } catch { return `another language (${code})`; }
};

/** The first 30 seconds that hold sound, so a silent lead-in does not decide which language is heard. */
function firstLoudWindow(audio: Float32Array) {
  const block = MODEL_RATE / 10;
  let from = 0;
  for (let start = 0; start + block <= audio.length; start += block) {
    let energy = 0;
    for (let index = start; index < start + block; index += 1) energy += audio[index] * audio[index];
    if (Math.sqrt(energy / block) > 0.01) { from = start; break; }
  }
  return audio.subarray(from, from + WINDOW_SECONDS * MODEL_RATE);
}

/**
 * Asks Whisper which language it hears, the way the reference implementation does: one decoder step after the
 * start token, looking only at the language tokens. transformers.js 2 has no language detection of its own. Leaving
 * the language open while asking for timestamps makes it force a timestamp where the task token belongs, and the
 * transcript comes back empty.
 */
async function detectLanguage(audio: Float32Array): Promise<{ code: string; confidence: number; offered: string }> {
  const languages = Object.entries(transcriber.model.generation_config.lang_to_id as Record<string, number>).map(([token, id]) => ({ code: token.replace(/[<|>]/g, ''), id }));
  const { input_features } = await transcriber.processor(firstLoudWindow(audio));
  let heard = { code: 'en', confidence: 0, offered: 'en' };
  await transcriber.model.generate(input_features, { max_new_tokens: 1 }, [(_ids: unknown, logits: { data: Float32Array }) => {
    const ranked = languages.map(language => ({ ...language, score: logits.data[language.id] })).sort((a, b) => b.score - a.score);
    const total = ranked.reduce((sum, language) => sum + Math.exp(language.score - ranked[0].score), 0);
    heard = { code: ranked[0].code, confidence: 1 / total, offered: ranked.find(language => OFFERED.includes(language.code))?.code ?? 'en' };
    logits.data.fill(-Infinity);
    logits.data[ranked[0].id] = 0;
    return logits;
  }]);
  return heard;
}

const clock = (seconds: number, separator: string) => {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const pad = (value: number, size = 2) => String(value).padStart(size, '0');
  return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)}${separator}${pad(ms % 1000, 3)}`;
};

function subtitles(chunks: Chunk[], duration: number, format: 'srt' | 'vtt') {
  const cues = chunks.filter(chunk => chunk.text.trim()).map((chunk, index) => {
    const start = chunk.timestamp[0] ?? 0;
    const end = Math.max(start + 0.2, chunk.timestamp[1] ?? duration);
    const separator = format === 'srt' ? ',' : '.';
    return `${index + 1}\n${clock(start, separator)} --> ${clock(end, separator)}\n${chunk.text.trim()}\n`;
  });
  return (format === 'vtt' ? 'WEBVTT\n\n' : '') + cues.join('\n');
}

self.onmessage = async (e: MessageEvent) => {
  const started = performance.now();
  const job = e.data?.job;
  if (!job || !job.inputs || job.inputs.length === 0) return;
  const jobId: string = job.id;
  const options = job.options ?? {};
  const file: File = job.inputs[0];
  const say: Say = (progress, stage) => self.postMessage({ type: 'progress', jobId, value: { progress, stage } });

  try {
    const audio = await decodeAudio(file, say);
    const duration = audio.length / MODEL_RATE;
    if (duration < 0.1) throw new Error('NO_AUDIO');

    if (!transcriber) {
      say(null, 'Loading the transcription model (one-time download, then cached for offline use)');
      transcriber = await pipeline('automatic-speech-recognition', MODEL, {
        progress_callback: (info: any) => {
          if (info.status === 'progress' && Number.isFinite(info.progress)) say(info.progress / 100, `Loading the transcription model (${info.file})`);
        },
      });
    }

    const windows = Math.max(1, Math.ceil((duration - 2 * STRIDE_SECONDS) / (WINDOW_SECONDS - 2 * STRIDE_SECONDS)));
    let done = 0;
    say(0, 'Transcribing on this device');
    // Only languages this model transcribes usably are offered. The language heard is checked first, so that a
    // recording in another language gets a clear message instead of invented text.
    const requested = OFFERED.includes(String(options.language)) ? String(options.language) : 'auto';
    const heard = await detectLanguage(audio);
    if (requested === 'auto' && !OFFERED.includes(heard.code) && heard.confidence >= UNSUPPORTED_CONFIDENCE) throw new Error(`This recording sounds like ${languageName(heard.code)}. The small model that runs on this device only gives usable text for ${offeredNames()}, so nothing was transcribed.`);
    if (requested !== 'auto' && heard.code !== requested && heard.confidence >= MISMATCH_CONFIDENCE) throw new Error(`This recording sounds like ${languageName(heard.code)}, but Language is set to ${languageName(requested)}. ${OFFERED.includes(heard.code) ? `Choose ${languageName(heard.code)} or Auto-detect and run it again.` : `The small model that runs on this device only gives usable text for ${offeredNames()}.`} Transcribing in the wrong language would produce invented text.`);
    const language = requested === 'auto' ? heard.offered : requested;
    const result = await transcriber(audio, {
      language,
      task: 'transcribe',
      return_timestamps: true,
      chunk_length_s: WINDOW_SECONDS,
      stride_length_s: STRIDE_SECONDS,
      chunk_callback: () => { done += 1; say(Math.min(0.99, done / windows), 'Transcribing on this device'); },
    });

    const format = options.outputFormat === 'srt' || options.outputFormat === 'vtt' ? options.outputFormat : 'txt';
    const transcript = collapseLoops(String(result.text ?? '').trim());
    if (!hasSpeech(transcript)) throw new Error('No speech was recognised in this file.');
    const chunks = ((result.chunks ?? []) as Chunk[]).map(chunk => ({ ...chunk, text: collapseLoops(chunk.text) }));
    const text = format === 'txt' ? transcript + '\n' : subtitles(chunks, duration, format);
    const blob = new Blob([text], { type: format === 'vtt' ? 'text/vtt' : 'text/plain' });

    self.postMessage({
      type: 'result',
      jobId,
      result: {
        files: [{ name: file.name.replace(/\.[^.]+$/, '') + '-transcript.' + format, blob }],
        inputBytes: file.size,
        outputBytes: blob.size,
        processingTimeMs: performance.now() - started,
        engineUsed: `Whisper tiny (on this device, ${languageName(language)}${requested === 'auto' ? ' detected' : ''})`,
      },
    });
  } catch (error: any) {
    const message = error?.message === 'NO_AUDIO' ? 'This file has no audio track to transcribe.' : error?.message || 'Transcription failed.';
    self.postMessage({ type: 'error', jobId, error: message });
  }
};
