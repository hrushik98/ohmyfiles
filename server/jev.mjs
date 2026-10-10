export async function routeCommand(command, tools, apiKey) {
  if (!apiKey) {
    const error = new Error('Jev is not configured on this server.');
    error.status = 503;
    throw error;
  }
  const state = String(command || '').trim();
  if (state.length < 3 || state.length > 500) {
    const error = new Error('Enter a request between 3 and 500 characters.');
    error.status = 400;
    throw error;
  }
  const choices = Object.fromEntries(tools.map(tool => [tool.id, `${tool.name}. ${tool.shortDescription}`]));
  const response = await fetch('https://api.typesafe.ai/v1/systemone', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'jev-latest',
      state,
      questions: {
        tool: {
          type: 'choice',
          instructions: 'Which single OhMyFiles tool best performs the user\'s requested file operation? Select other if the request is unclear, asks for unsupported behavior, or cannot be done by one listed tool. Do not infer file contents or claim the operation has been performed.',
          criteria: { ...choices, other: 'The request is unclear or is not supported by one available tool.' },
        },
      },
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    const error = new Error(response.status === 401 ? 'Jev rejected the configured API key.' : `Jev request failed (${response.status}). Please try again.`);
    error.status = response.status === 401 ? 502 : 502;
    throw error;
  }
  const data = await response.json();
  const answer = data?.answers?.tool;
  const id = answer?.choice;
  const confidence = Number(answer?.confidence || 0);
  const tool = tools.find(item => item.id === id);
  if (!tool || confidence < 0.55) return { tool: null, confidence, other: true };
  return { tool: { id: tool.id, slug: tool.slug, name: tool.name, category: tool.category, shortDescription: tool.shortDescription }, confidence, other: false };
}
