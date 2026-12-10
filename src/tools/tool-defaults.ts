export const TOOL_DEFAULTS: Record<string, Record<string, string | number | boolean>> = {
  'pdf-to-jpg': { dpi: 150 },
};
export const toolDefaults = (id: string) => TOOL_DEFAULTS[id] ?? {};
