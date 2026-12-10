// Says what is still missing before a tool can run, so the action button can stay disabled
// with a plain reason next to it instead of failing after it is pressed.
type Options = Record<string, string | number | boolean>;

export function optionProblem(toolId: string, options: Options, files: File[]): string {
  if (!files.length) return '';
  if (toolId === 'text-search') {
    const query = String(options.query ?? '');
    if (!query) return 'Enter a search term to start.';
    if (options.regex === true) {
      try { new RegExp(query); } catch (error) { return `That regular expression is not valid: ${error instanceof Error ? error.message.replace(/^Invalid regular expression: (\/.*\/[a-z]*: )?/, '') : 'check the pattern'}.`; }
    }
  }
  if (toolId === 'text-diff' && files.length !== 2) {
    return files.length < 2 ? 'Two files are needed. Choose "Replace selection" and pick both files together.' : `Two files are needed, and ${files.length} are selected. Choose "Replace selection" and pick exactly two.`;
  }
  if (toolId === 'hex-view') {
    const offset = Number(options.offset ?? 0);
    if (!Number.isFinite(offset) || offset < 0) return 'The offset must be 0 or more.';
    if (offset >= files[0].size) return `The offset is past the end of this file. It has ${files[0].size.toLocaleString('en-US')} bytes, so the largest offset is ${(files[0].size - 1).toLocaleString('en-US')}.`;
  }
  return '';
}
