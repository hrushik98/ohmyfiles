import type { ReactNode } from 'react';
import type { ToolDefinition } from './registry';

type Options = Record<string, string | number | boolean>;
type Setter = (key: string, value: string | number | boolean) => void;

const VIDEO_SETTINGS_TOOLS = ['video-compress', 'video-convert', 'video-trim', 'video-mix-audio', 'video-crop', 'video-rotate', 'video-thumbnails', 'video-merge', 'video-loop', 'video-reverse', 'video-metadata', 'media-metadata', 'media-gif-extract', 'media-create-gif'];
export const hasVideoSettings = (toolId: string) => VIDEO_SETTINGS_TOOLS.includes(toolId);

/** Settings for the video and GIF tools. Each tool only shows the options it really uses. */
export function VideoSettings({ tool, options: o, set }: { tool: ToolDefinition; options: Options; set: Setter }) {
  const number = (key: string, label: string, min: number, max: number, step = 1) => <label>{label}<input type="number" value={Number(o[key] ?? 0)} min={min} max={max} step={step} onChange={e => set(key, Number(e.target.value))} /></label>;
  const select = (key: string, label: string, items: [string, string][]) => <label>{label}<select value={String(o[key] ?? items[0][0])} onChange={e => set(key, e.target.value)}>{items.map(([value, name]) => <option value={value} key={value}>{name}</option>)}</select></label>;
  const checkbox = (key: string, label: string, checked: boolean) => <label className="checkbox"><input type="checkbox" checked={checked} onChange={e => set(key, e.target.checked)} />{label}</label>;
  const note = (text: string) => <p className="small">{text}</p>;
  // Browser codecs write VP9 with Opus. The local FFmpeg engine, which the filter-based tools always use, writes VP8 with Vorbis.
  const format = (webm: string) => select('format', 'Output format', [['mp4', 'MP4 (H.264)'], ['webm', webm]]);
  const resolution = select('height', 'Maximum resolution', [['0', 'Original'], ['1080', '1080p'], ['720', '720p'], ['480', '480p'], ['360', '360p']]);
  const videoBitrate = number('videoBitrate', 'Video bitrate (kbps)', 100, 50000);
  const audioBitrate = select('bitrate', 'Audio bitrate', [['64', '64 kbps'], ['96', '96 kbps'], ['128', '128 kbps'], ['192', '192 kbps'], ['256', '256 kbps'], ['320', '320 kbps']]);
  const compatibility = checkbox('compatibility', 'Use local compatibility engine if needed', o.compatibility === true);
  const quality = <>{resolution}{videoBitrate}{audioBitrate}</>;

  let fields: ReactNode;
  switch (tool.id) {
    case 'video-compress':
      fields = <>{format('WebM (VP9)')}{quality}{compatibility}</>;
      break;
    case 'video-convert':
      fields = <>{format('WebM (VP9)')}{checkbox('remux', 'Attempt fast remux (no re-encoding, may fail if codecs are incompatible)', o.remux === true)}{o.remux !== true && quality}{compatibility}</>;
      break;
    case 'video-trim':
      fields = <>{number('start', 'Start (seconds)', 0, 86400, .1)}{number('end', 'End (seconds)', .1, 86400, .1)}{checkbox('fastTrim', 'Fast mode (cut at nearest keyframe, no re-encoding)', o.fastTrim === true)}{format('WebM (VP9)')}{o.fastTrim !== true && quality}{compatibility}{note('An end time past the end of the video trims up to the end.')}</>;
      break;
    case 'video-mix-audio':
      fields = <>{select('mixMode', 'Audio mode', [['replace', 'Replace video audio'], ['mix', 'Mix with video audio']])}{format('WebM (VP8)')}{videoBitrate}{audioBitrate}{note('Select one video and one audio file. The new audio starts with the video and the result keeps the video\'s length. The picture is copied without re-encoding when the output format allows it.')}</>;
      break;
    case 'video-crop':
      fields = <>{number('cropWidth', 'Crop width (px)', 2, 8192)}{number('cropHeight', 'Crop height (px)', 2, 8192)}{number('cropX', 'X offset (px)', 0, 8192)}{number('cropY', 'Y offset (px)', 0, 8192)}{format('WebM (VP9)')}{quality}{compatibility}{note('Odd sizes are rounded down to even numbers, which video encoders require.')}</>;
      break;
    case 'video-rotate':
      fields = <>{select('rotate', 'Rotate', [['0', '0°'], ['90', '90° Clockwise'], ['270', '90° Counter-Clockwise'], ['180', '180°']])}{format('WebM (VP9)')}{checkbox('flipH', 'Flip Horizontally', o.flipH === true)}{checkbox('flipV', 'Flip Vertically', o.flipV === true)}{checkbox('mute', 'Remove Audio', o.mute === true)}{quality}{compatibility}</>;
      break;
    case 'video-thumbnails':
      fields = <>{number('interval', 'Extract a frame every N seconds', 0.1, 3600, 0.1)}{note('Frames are saved as JPG images, starting with the first frame. Up to 500 frames per run.')}</>;
      break;
    case 'video-merge':
      fields = <>{format('WebM (VP8)')}{videoBitrate}{audioBitrate}{note('Videos are joined in the order shown above. Use the arrows to reorder them. Every clip is fitted to the size and frame rate of the first one.')}</>;
      break;
    case 'video-loop':
      fields = <>{number('count', 'Loop Count', 2, 100)}{format('WebM (VP8)')}{videoBitrate}{audioBitrate}{note('The loop count is how many times the video plays in total. The video is copied without re-encoding when the output format allows it.')}</>;
      break;
    case 'video-reverse':
      fields = <>{format('WebM (VP8)')}{videoBitrate}{audioBitrate}{checkbox('audio', 'Reverse Audio as well', o.audio !== false)}{note('Reversing keeps every frame in memory, so it works best on short clips. With the box unticked, the audio plays forwards over the reversed picture.')}</>;
      break;
    case 'video-metadata':
      fields = <>{select('action', 'Action', [['view', 'View Metadata'], ['strip', 'Strip Metadata (Export Clean Video)']])}{note(o.action === 'strip' ? 'Video and audio are copied bit for bit into the same kind of file. Tags, chapters and data tracks such as GPS logs are left out.' : 'Creates a text report of the container, streams, codecs and tags.')}</>;
      break;
    case 'media-metadata':
      fields = note('Creates a text report of the container, streams, codecs and tags. Your file is only read, never changed.');
      break;
    case 'media-gif-extract':
      fields = select('output', 'Output', [['zip', 'ZIP Archive'], ['images', 'Individual Images']]);
      break;
    case 'media-create-gif':
      fields = <>{number('fps', 'Frames per second (video)', 1, 60)}{number('frameSeconds', 'Seconds per image (images)', 0.02, 60, 0.1)}{number('width', 'Maximum width (px)', 10, 1920)}{checkbox('loop', 'Loop infinitely', o.loop !== false)}{note('Select one video, or one or more images. Images become frames in the order shown above.')}</>;
      break;
  }
  return <fieldset className="settings"><legend>Make it yours</legend><div className="settings-grid">{fields}</div></fieldset>;
}
