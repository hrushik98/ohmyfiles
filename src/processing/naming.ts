import type { OutputFile } from './types';

const splitName = (name: string) => {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? { base: name.slice(0, dot), ext: name.slice(dot) } : { base: name, ext: '' };
};

// Characters no desktop or mobile file system accepts in a file name, plus control characters.
const clean = (name: string) => name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').replace(/\s+/g, ' ').trim().replace(/^\.+/, '');

export interface NameContext { inputName: string; outputExt: string; toolSlug: string; index: number; date?: Date; }

/**
 * Fills a user naming template.
 * {name} is the original file name without its extension, {tool} the tool slug,
 * {ext} the extension of the produced file, {date} today as YYYY-MM-DD and {n} the 1-based output number.
 * The produced file's extension is always kept, so a renamed file still opens.
 */
export function fillNameTemplate(template: string, context: NameContext): string {
  const date = (context.date ?? new Date()).toISOString().slice(0, 10);
  const values: Record<string, string> = { name: splitName(context.inputName).base, tool: context.toolSlug, ext: context.outputExt, date, n: String(context.index + 1) };
  let name = clean(template.replace(/\{(name|tool|ext|date|n)\}/g, (_, key: string) => values[key]));
  if (context.outputExt && !name.toLowerCase().endsWith(context.outputExt.toLowerCase())) name += context.outputExt;
  return name === context.outputExt ? `file${name}` : name;
}

/**
 * Applies the template to every output and keeps names unique.
 * With one output per input, {name} follows the matching input; otherwise it is the first input.
 */
export function renameOutputs(outputs: OutputFile[], template: string, inputNames: string[], toolSlug: string, date?: Date): OutputFile[] {
  if (!template.trim() || !inputNames.length) return outputs;
  const paired = outputs.length === inputNames.length;
  const used = new Map<string, number>();
  return outputs.map((file, index) => {
    const outputExt = splitName(file.name).ext;
    let name = fillNameTemplate(template, { inputName: paired ? inputNames[index] : inputNames[0], outputExt, toolSlug, index, date });
    const seen = used.get(name.toLowerCase()) ?? 0;
    used.set(name.toLowerCase(), seen + 1);
    if (seen || (outputs.length > 1 && !paired && !template.includes('{n}'))) {
      const parts = splitName(name);
      name = `${parts.base}-${paired ? seen + 1 : index + 1}${parts.ext}`;
    }
    return { ...file, name };
  });
}
