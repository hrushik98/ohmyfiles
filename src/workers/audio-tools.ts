// Audio tools of the media worker: convert, compress, trim, merge, normalize, speed, fade, pitch, reverse
// and "extract audio from video". Each tool runs with the browser's own codecs when that is enough and
// with the local FFmpeg build when it needs filters or an encoder the browser does not have.
import { Input, ALL_FORMATS, BlobSource, Output, BufferTarget, StreamTarget, Conversion, WebMOutputFormat, WavOutputFormat } from 'mediabunny';
import { jobDirectory } from '../storage/jobs';
import type { FileJob, OutputFile } from '../processing/types';

type Report = (value: number | null, stage: string) => void;
type AudioFormat = 'wav' | 'mp3' | 'webm';
type Probe = { sampleRate: number; channels: number; duration: number };

/** The input or the settings are the problem. Shown to the person as is, never retried with another engine. */
export class MediaInputError extends Error {}
/** The job is fine but only the FFmpeg engine can do it. Not worth a console warning. */
export class NeedsCompatibilityEngine extends Error {}

export const isAudioTool = (toolId: string) => toolId.startsWith('audio-') || toolId === 'video-extract-audio';

const NATIVE_TOOLS = ['audio-convert', 'audio-compress', 'audio-trim', 'video-extract-audio'];
const MIME: Record<AudioFormat, string> = { wav: 'audio/wav', mp3: 'audio/mpeg', webm: 'audio/webm' };
const PEAK_TARGET_DB = -1;
const LOUDNESS_TARGET = 'I=-14:TP=-1:LRA=11';

const formatOf = (job: FileJob): AudioFormat => job.options.format === 'mp3' || job.options.format === 'webm' ? job.options.format : 'wav';
const numberOption = (job: FileJob, key: string, fallback: number) => { const value = Number(job.options[key] ?? fallback); return Number.isFinite(value) ? value : fallback; };
const outputName = (job: FileJob, format: AudioFormat) => job.inputs[0].name.replace(/\.[^.]+$/, '') + '-' + job.toolId.split('-').slice(1).join('-') + '.' + format;
const noAudio = (job: FileJob) => new MediaInputError(job.toolId === 'video-extract-audio' ? 'This video has no audio track to extract.' : 'No audio track was found in this file.');

function trimRange(job: FileJob, duration: number) {
  const start = numberOption(job, 'start', 0);
  const end = numberOption(job, 'end', duration);
  if (start < 0 || end <= start) throw new MediaInputError('Choose an end time greater than the start time.');
  if (start >= duration) throw new MediaInputError(`The start time is after the end of this ${duration.toFixed(2)} second file.`);
  return { start, end: Math.min(end, duration) };
}

export async function nativeAudio(job: FileJob, progress: Report): Promise<OutputFile> {
  const format = formatOf(job);
  if (!NATIVE_TOOLS.includes(job.toolId) || format === 'mp3') {
    if (job.options.compatibility === false) throw new MediaInputError('This needs the local compatibility engine. Turn on "Use local compatibility engine if needed" and try again.');
    throw new NeedsCompatibilityEngine();
  }
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(job.inputs[0]) });
  let writable: FileSystemWritableFileStream | undefined;
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track) throw noAudio(job);
    const trim = job.toolId === 'audio-trim' ? trimRange(job, await track.computeDuration()) : undefined;
    let target: BufferTarget | StreamTarget; let handle: FileSystemFileHandle | undefined;
    if ('storage' in navigator && 'getDirectory' in navigator.storage) {
      const dir = await jobDirectory(job.id); handle = await dir.getFileHandle('output.bin', { create: true }); writable = await handle.createWritable();
      target = new StreamTarget(writable as unknown as WritableStream<{ type: 'write'; data: Uint8Array<ArrayBuffer>; position: number }>);
    } else {
      if (job.inputs[0].size > 128 * 1024 ** 2) throw new Error('OPFS is unavailable. Use files smaller than 128 MB.');
      target = new BufferTarget();
    }
    const output = new Output({ target, format: format === 'webm' ? new WebMOutputFormat() : new WavOutputFormat() });
    const conversion = await Conversion.init({
      input, output, tracks: 'primary', showWarnings: false, tags: {}, trim, video: { discard: true },
      audio: { codec: format === 'wav' ? 'pcm-s16' : 'opus', bitrate: numberOption(job, 'bitrate', 128) * 1000, sampleRate: numberOption(job, 'sampleRate', 0) || undefined, numberOfChannels: numberOption(job, 'channels', 0) || undefined },
    });
    if (!conversion.isValid || conversion.discardedTracks.some(t => t.reason !== 'discarded_by_user' && t.reason !== 'max_track_count_reached' && t.reason !== 'max_track_count_of_type_reached')) throw new Error('This browser cannot decode or encode the required tracks.');
    conversion.onProgress = n => progress(n, 'Encoding audio');
    await conversion.execute();
    writable = undefined;
    const blob = handle ? await handle.getFile() : new Blob([(target as BufferTarget).buffer!]);
    return { name: outputName(job, format), blob: blob.slice(0, blob.size, MIME[format]) };
  } finally { if (writable) await writable.abort().catch(() => {}); input.dispose(); }
}

/** atempo accepts 0.5 to 2 per instance, so wider changes are split into several steps. */
function tempoFilters(factor: number) {
  const filters: string[] = [];
  let rest = factor;
  while (rest > 2) { filters.push('atempo=2'); rest /= 2; }
  while (rest < 0.5) { filters.push('atempo=0.5'); rest /= 0.5; }
  filters.push(`atempo=${rest.toFixed(6)}`);
  return filters;
}

export async function compatibilityAudio(job: FileJob, progress: Report): Promise<OutputFile> {
  if (job.inputs.reduce((sum, f) => sum + f.size, 0) > 128 * 1024 ** 2) throw new Error('INSUFFICIENT_MEMORY: The compatibility engine accepts files up to 128 MB. Use a browser with native codec support for larger files.');
  if (job.toolId === 'audio-merge' && job.inputs.length < 2) throw new MediaInputError('Select at least two audio files to merge.');
  // Direct core invocation keeps FFmpeg inside this dedicated worker, so termination cancels all work.
  const mode = globalThis.crossOriginIsolated && job.options.multithread === true ? 'multi' : 'single';
  const path = `/engines/ffmpeg/${mode}/`;
  const module = await import(/* @vite-ignore */path + 'ffmpeg-core.js');
  const core = await module.default({ locateFile: (name: string) => path + name, mainScriptUrlOrBlob: new URL(path + 'ffmpeg-core.js', self.location.origin).href + '#' + btoa(JSON.stringify({ wasmURL: new URL(path + 'ffmpeg-core.wasm', self.location.origin).href, workerURL: new URL(path + 'ffmpeg-core.worker.js', self.location.origin).href })) });
  try {
    let log = '';
    core.setLogger(({ message }: { message: string }) => { log += message + '\n'; });
    core.setProgress(({ progress: n }: { progress: number }) => progress(Number.isFinite(n) && n >= 0 && n <= 1 ? n : null, 'Encoding with compatibility engine'));
    // The log level is process-wide inside the engine, so every call sets the one it needs.
    const run = (...args: string[]) => { log = ''; core.exec('-nostdin', '-loglevel', 'info', '-protocol_whitelist', 'file,pipe', ...args); const code = core.ret; core.reset(); return code; };

    const sources: string[] = [];
    const probes: Probe[] = [];
    for (const [index, file] of job.inputs.entries()) {
      const name = `input${index}.` + (file.name.split('.').pop()?.replace(/[^a-z0-9]/gi, '') || 'bin');
      core.FS.writeFile(name, new Uint8Array(await file.arrayBuffer()));
      log = '';
      core.ffprobe('-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=sample_rate,channels:format=duration', '-of', 'default=noprint_wrappers=1', name);
      core.reset();
      const read = (key: string) => Number(log.match(new RegExp(`^${key}=([0-9.]+)`, 'm'))?.[1]);
      const probe = { sampleRate: read('sample_rate'), channels: read('channels'), duration: read('duration') };
      if (!(probe.sampleRate > 0) || !(probe.channels > 0)) {
        if (!Number.isFinite(probe.duration)) throw new Error(`The compatibility engine could not read ${job.inputs.length > 1 ? file.name : 'this file'}. It may be corrupted or use an unavailable codec.`);
        throw job.inputs.length > 1 ? new MediaInputError(`No audio track was found in ${file.name}.`) : noAudio(job);
      }
      sources.push(name); probes.push(probe);
    }
    const first = probes[0];

    const format = formatOf(job);
    const requestedRate = numberOption(job, 'sampleRate', 0);
    const requestedChannels = numberOption(job, 'channels', 0);
    // Opus is always 48 kHz. Other encoders take the requested rate, or pick the closest one they support.
    const rate = format === 'webm' ? 48000 : requestedRate || Math.max(...probes.map(p => p.sampleRate));
    const channels = requestedChannels || Math.min(2, Math.max(...probes.map(p => p.channels)));
    // FFmpeg lowers a mono signal by 3 dB when it spreads it over two channels. Copy it to both instead.
    const layout = (probe: Probe) => probe.channels === 1 && channels === 2 ? ['pan=stereo|c0=c0|c1=c0'] : [];

    const filters: string[] = [];
    let graph: string[] | null = null;
    if (job.toolId === 'audio-trim') {
      const { start, end } = trimRange(job, first.duration);
      filters.push(`atrim=start=${start}:end=${end}`, 'asetpts=PTS-STARTPTS');
    } else if (job.toolId === 'audio-fade') {
      const fadeIn = Math.min(first.duration, Math.max(0, numberOption(job, 'fadeIn', 0)));
      const fadeOut = Math.min(first.duration, Math.max(0, numberOption(job, 'fadeOut', 0)));
      if (!fadeIn && !fadeOut) throw new MediaInputError('Set a fade in or a fade out longer than 0 seconds.');
      if (fadeIn) filters.push(`afade=t=in:st=0:d=${fadeIn}`);
      if (fadeOut) filters.push(`afade=t=out:st=${(first.duration - fadeOut).toFixed(6)}:d=${fadeOut}`);
    } else if (job.toolId === 'audio-speed') {
      const speed = numberOption(job, 'speed', 1);
      if (!(speed >= 0.25 && speed <= 4)) throw new MediaInputError('Choose a speed between 0.25 and 4.');
      if (speed === 1) throw new MediaInputError('Choose a speed other than 1 to change the audio.');
      if (job.options.preservePitch !== false) filters.push(...tempoFilters(speed));
      else filters.push(`asetrate=${Math.round(first.sampleRate * speed)}`, `aresample=${first.sampleRate}`);
    } else if (job.toolId === 'audio-pitch') {
      const semitones = numberOption(job, 'semitones', 0);
      if (!(semitones >= -24 && semitones <= 24)) throw new MediaInputError('Choose a pitch shift between -24 and 24 semitones.');
      if (semitones === 0) throw new MediaInputError('Choose a pitch shift other than 0 semitones.');
      const ratio = 2 ** (semitones / 12);
      // Playing the samples faster raises the pitch and shortens the audio; the tempo filter restores the length.
      filters.push(`asetrate=${Math.round(first.sampleRate * ratio)}`, `aresample=${first.sampleRate}`, ...tempoFilters(first.sampleRate / Math.round(first.sampleRate * ratio)));
    } else if (job.toolId === 'audio-reverse') {
      filters.push('areverse');
    } else if (job.toolId === 'audio-normalize') {
      progress(null, 'Measuring loudness');
      if (job.options.normalizeLevel === 'loudness') {
        if (run('-i', sources[0], '-map', '0:a:0', '-af', `loudnorm=${LOUDNESS_TARGET}:print_format=json`, '-f', 'null', '-') !== 0) throw new Error('The compatibility engine could not decode this file. It may be corrupted or use an unavailable codec.');
        const measured = (key: string) => Number(log.match(new RegExp(`"${key}"\\s*:\\s*"(-?[0-9.]+)"`))?.[1]);
        const m = { i: measured('input_i'), tp: measured('input_tp'), lra: measured('input_lra'), thresh: measured('input_thresh'), offset: measured('target_offset') };
        if (!Object.values(m).every(Number.isFinite)) throw new MediaInputError('This file is silent or too short to measure its loudness.');
        // loudnorm works at 192 kHz internally, so the result is brought back to the source rate.
        // WAV files often carry no channel layout, and this filter chain cannot be built until one is named on both sides.
        const named = first.channels <= 2 ? [`aformat=channel_layouts=${first.channels === 1 ? 'mono' : 'stereo'}`] : [];
        filters.push(...named, `loudnorm=${LOUDNESS_TARGET}:measured_I=${m.i}:measured_TP=${m.tp}:measured_LRA=${m.lra}:measured_thresh=${m.thresh}:offset=${m.offset}:linear=true`, `aresample=${first.sampleRate}`, ...named);
      } else {
        if (run('-i', sources[0], '-map', '0:a:0', '-af', 'volumedetect', '-f', 'null', '-') !== 0) throw new Error('The compatibility engine could not decode this file. It may be corrupted or use an unavailable codec.');
        const peak = Number(log.match(/max_volume:\s*(-?[0-9.]+) dB/)?.[1]);
        if (!Number.isFinite(peak) || peak <= -90) throw new MediaInputError('This file is silent, so there is nothing to normalize.');
        filters.push(`volume=${(PEAK_TARGET_DB - peak).toFixed(2)}dB`);
      }
    } else if (job.toolId === 'audio-merge') {
      const shortest = Math.min(...probes.map(p => p.duration));
      const crossfade = job.options.crossfade === true ? Math.min(Math.max(0, numberOption(job, 'crossfadeSeconds', 2)), shortest / 2) : 0;
      graph = probes.map((probe, index) => `[${index}:a:0]${[`aresample=${rate}`, ...layout(probe), `aformat=sample_fmts=fltp:channel_layouts=${channels === 1 ? 'mono' : 'stereo'}`].join(',')}[a${index}]`);
      if (crossfade > 0) {
        let previous = 'a0';
        for (let index = 1; index < probes.length; index += 1) { const next = index === probes.length - 1 ? 'out' : `x${index}`; graph.push(`[${previous}][a${index}]acrossfade=d=${crossfade.toFixed(3)}:c1=tri:c2=tri[${next}]`); previous = next; }
      } else graph.push(probes.map((_, index) => `[a${index}]`).join('') + `concat=n=${probes.length}:v=0:a=1[out]`);
    }

    const out = 'output.' + format;
    const args = sources.flatMap(source => ['-i', source]);
    if (graph) args.push('-filter_complex', graph.join(';'), '-map', '[out]');
    else { args.push('-map', '0:a:0'); const chain = [...filters, ...layout(first)]; if (chain.length) args.push('-af', chain.join(',')); }
    args.push('-vn', '-c:a', format === 'wav' ? 'pcm_s16le' : format === 'mp3' ? 'libmp3lame' : 'libopus');
    if (format !== 'wav') args.push('-b:a', numberOption(job, 'bitrate', 128) + 'k');
    if (format === 'webm' || requestedRate) args.push('-ar', String(rate));
    if (requestedChannels) args.push('-ac', String(channels));
    args.push('-map_metadata', '-1', out);
    progress(null, 'Encoding with compatibility engine');
    if (run(...args) !== 0) throw new Error('The compatibility engine could not decode this file. It may be corrupted or use an unavailable codec.');
    const bytes: Uint8Array = core.FS.readFile(out);
    return { name: outputName(job, format), blob: new Blob([new Uint8Array(bytes)], { type: MIME[format] }) };
  } finally { core.exit?.(); }
}
