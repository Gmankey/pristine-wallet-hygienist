type IncidentInput = {
  title: string;
  message: string;
  severity?: string;
  sourceUrl?: string;
  protocolName?: string;
};

type ExplainResult = {
  mode: 'disabled' | 'ai' | 'template';
  summary: string;
  actions: string[];
};

const AI_ENABLED = String(process.env.AI_ENABLED ?? 'false').toLowerCase() === 'true';
const AI_MODEL = process.env.AI_MODEL ?? 'gpt-4o-mini';
const OPENAI_API_KEY = process.env.OPENAI_API_KEY ?? '';

const cache = new Map<string, ExplainResult>();

function cacheKey(input: IncidentInput) {
  return [
    input.severity ?? '',
    input.protocolName ?? '',
    input.title,
    input.message,
    input.sourceUrl ?? '',
  ].join('|');
}

function templateExplain(input: IncidentInput): ExplainResult {
  const protocol = input.protocolName ?? 'This protocol';
  const summary = `${protocol} triggered a ${input.severity ?? 'risk'} alert. ${input.message}`;
  const actions = [
    'If this action is unexpected, reject/cancel it in your wallet.',
    'Review active token approvals and revoke broad/unlimited ones.',
    input.sourceUrl ? `Check source details: ${input.sourceUrl}` : 'Check official protocol announcements for confirmation.',
  ];
  return { mode: 'template', summary, actions };
}

export function getAiStatus() {
  return {
    enabled: AI_ENABLED,
    model: AI_MODEL,
    hasKey: !!OPENAI_API_KEY,
    zeroCostMode: !AI_ENABLED,
  };
}

export async function explainIncident(input: IncidentInput): Promise<ExplainResult> {
  const key = cacheKey(input);
  const cached = cache.get(key);
  if (cached) return cached;

  // Zero-cost default mode until explicitly enabled.
  if (!AI_ENABLED) {
    const t = templateExplain(input);
    const out: ExplainResult = {
      mode: 'disabled',
      summary: t.summary,
      actions: t.actions,
    };
    cache.set(key, out);
    return out;
  }

  if (!OPENAI_API_KEY) {
    const out = templateExplain(input);
    cache.set(key, out);
    return out;
  }

  try {
    const prompt = `You are a crypto security assistant. Convert this incident into plain English and 3 concrete user actions. Keep concise. Return strict JSON with keys: summary (string), actions (string[]). Incident: ${JSON.stringify(input)}`;

    const resp = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: AI_MODEL,
        input: prompt,
        max_output_tokens: 220,
      }),
    });

    if (!resp.ok) throw new Error(`openai-error-${resp.status}`);
    const data: any = await resp.json();
    const text: string = data?.output_text ?? '';

    let parsed: { summary: string; actions: string[] } | null = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      // tolerate non-JSON output by falling back
    }

    if (!parsed || !parsed.summary || !Array.isArray(parsed.actions)) {
      const out = templateExplain(input);
      cache.set(key, out);
      return out;
    }

    const out: ExplainResult = {
      mode: 'ai',
      summary: parsed.summary,
      actions: parsed.actions.slice(0, 5),
    };
    cache.set(key, out);
    return out;
  } catch {
    const out = templateExplain(input);
    cache.set(key, out);
    return out;
  }
}
