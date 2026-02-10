import { ThreatEvent, ProtocolProfile, Severity } from '@sentinel/shared';

const KEYWORDS: Array<{ pattern: RegExp; severity: Severity }> = [
  { pattern: /exploit|hacked|compromis(ed|e)/i, severity: 'critical' },
  { pattern: /incident|paused|suspend(ed)?|emergency/i, severity: 'high' },
  { pattern: /warning|phishing|advisory|revoke/i, severity: 'medium' },
];

function stripHtml(input: string): string {
  return input.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function classifySeverity(text: string): Severity | null {
  for (const k of KEYWORDS) {
    if (k.pattern.test(text)) return k.severity;
  }
  return null;
}

async function fetchText(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: { 'user-agent': 'Sentinel-Agent/0.1 (+security-monitoring)' },
  });
  if (!res.ok) throw new Error(`fetch failed ${res.status}`);
  return await res.text();
}

export async function pollOfficialIntel(protocols: ProtocolProfile[]): Promise<ThreatEvent[]> {
  const out: ThreatEvent[] = [];

  await Promise.all(
    protocols.map(async (protocol) => {
      const candidates: Array<{ url?: string; sourceType: ThreatEvent['sourceType']; label: string }> = [
        { url: protocol.officialChannels.statusPage, sourceType: 'status-page', label: 'status' },
        { url: protocol.officialChannels.blog, sourceType: 'official-social', label: 'blog' },
        { url: protocol.officialChannels.x, sourceType: 'official-social', label: 'x' },
      ];

      for (const c of candidates) {
        if (!c.url) continue;
        try {
          const html = await fetchText(c.url);
          const text = stripHtml(html).slice(0, 6000);
          const severity = classifySeverity(text);
          if (!severity) continue;

          const sentence = text.split(/[.!?]/).find((s) => classifySeverity(s) !== null) ?? text.slice(0, 220);
          out.push({
            id: `intel-${protocol.id}-${c.label}-${Date.now()}`,
            occurredAt: new Date().toISOString(),
            sourceUrl: c.url,
            sourceType: c.sourceType,
            protocolName: protocol.name,
            relatedContracts: protocol.contracts,
            relatedTokens: [],
            title: `${protocol.name}: security-relevant update detected from official ${c.label}`,
            summary: sentence.trim(),
            severity,
          });
        } catch {
          // ignore source failures; we'll still return what we can
        }
      }
    }),
  );

  return dedupeThreats(out);
}

function dedupeThreats(events: ThreatEvent[]): ThreatEvent[] {
  const seen = new Set<string>();
  const out: ThreatEvent[] = [];
  for (const e of events) {
    const key = `${e.protocolName}:${e.sourceUrl}:${e.severity}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(e);
  }
  return out;
}
