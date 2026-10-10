type Tool = { id: string; slug: string; name: string; category: string; shortDescription: string };
export function routeCommand(command: string, tools: Tool[], apiKey: string): Promise<{
  tool: Pick<Tool, 'id' | 'slug' | 'name' | 'category' | 'shortDescription'> | null;
  confidence: number;
  other: boolean;
}>;
