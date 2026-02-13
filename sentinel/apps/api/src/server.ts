import cors from 'cors';
import express from 'express';
import { computeScore, Exposure, ThreatEvent } from '@sentinel/shared';
import { z } from 'zod';
import { buildFixPlan, matchThreats } from './logic.js';
import { buildMockExposure, buildMockThreats } from './mockData.js';
import { buildExposure } from './scanner.js';
import { pollOfficialIntel } from './intel.js';
import { protocolCatalog } from './catalog.js';
import { getDemoSeed } from './demo.js';
import { getMonitorAlerts, getMonitorStatus, startMonitor, stopMonitor } from './monitor.js';
import { explainIncident, getAiStatus } from './ai.js';

const app = express();
app.use(cors());
app.use(express.json({ limit: '50mb' }));

function dedupeExposure(exposure: Exposure): Exposure {
  return {
    ...exposure,
    holdings: Array.from(
      new Map(exposure.holdings.map((h) => [`${h.tokenAddress.toLowerCase()}:${h.symbol}`, h])).values(),
    ),
    approvals: Array.from(
      new Map(exposure.approvals.map((a) => [`${a.tokenAddress.toLowerCase()}:${a.spender.toLowerCase()}`, a])).values(),
    ),
    interactions: Array.from(
      new Map(exposure.interactions.map((i) => [`${i.txHash}:${i.counterparty.toLowerCase()}`, i])).values(),
    ),
    protocols: Array.from(new Map(exposure.protocols.map((p) => [p.id, p])).values()),
  };
}

const scanSchema = z.object({
  walletAddress: z.string().min(10),
  chainId: z.number().int().min(0).default(10143),
});

const intelSchema = z.object({
  protocols: z.array(z.string()).default([]),
  demoMode: z.boolean().optional(),
});

const matchSchema = z.object({
  exposure: z.any(),
  threats: z.any(),
});

const planSchema = z.object({
  alerts: z.any(),
});

const monitorStartSchema = z.object({
  walletAddress: z.string().min(10),
  chainId: z.number().int().min(0).default(10143),
  demoMode: z.boolean().default(true),
  intervalSec: z.number().int().min(10).max(3600).default(60),
});

const monitorStopSchema = z.object({
  walletAddress: z.string().min(10),
  chainId: z.number().int().min(0).default(10143),
});

const demoTweetSchema = z.object({
  protocolName: z.string().default('LI.FI'),
  sourceUrl: z.string().url().default('https://x.com/lifiprotocol/status/1813207291778215955'),
});

const demoRiskyTxSchema = z.object({
  protocolName: z.string().default('Stargate'),
  spender: z.string().default('0xD5FaAa459e5B3A709A3D6f89fF8c4B2fC23A1d91'),
});

const tweetWebhookSchema = z.object({
  text: z.string().min(1),
  sourceUrl: z.string().url().optional(),
  protocolName: z.string().optional(),
  author: z.string().optional(),
});

const aiExplainSchema = z.object({
  title: z.string().min(1),
  message: z.string().min(1),
  severity: z.string().optional(),
  sourceUrl: z.string().url().optional(),
  protocolName: z.string().optional(),
});

type DemoEvent = {
  id: string;
  createdAt: string;
  kind: 'tweet' | 'risky-tx';
  severity: 'high' | 'critical';
  title: string;
  message: string;
  sourceUrl?: string;
};

const demoEvents: DemoEvent[] = [];
app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'sentinel-api', ts: new Date().toISOString() });
});

app.get('/ai/status', (_req, res) => {
  res.json(getAiStatus());
});

app.post('/ai/explain-incident', async (req, res) => {
  const parsed = aiExplainSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const result = await explainIncident(parsed.data);
  return res.json(result);
});

app.get('/demo/seed', (_req, res) => {
  res.json(getDemoSeed());
});

app.post('/demo/trigger-tweet', (req, res) => {
  const parsed = demoTweetSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const ev: DemoEvent = {
    id: `demo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
    kind: 'tweet',
    severity: 'critical',
    title: `🚨 ${parsed.data.protocolName} reported a live security incident`,
    message: `If you have active ${parsed.data.protocolName} approvals, your wallet may be exposed right now. Open the source post, confirm impact, and revoke risky approvals immediately.`,
    sourceUrl: parsed.data.sourceUrl,
  };

  demoEvents.unshift(ev);
  while (demoEvents.length > 50) demoEvents.pop();
  return res.json({ ok: true, event: ev });
});

app.post('/demo/trigger-risky-tx', (req, res) => {
  const parsed = demoRiskyTxSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const ev: DemoEvent = {
    id: `demo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
    kind: 'risky-tx',
    severity: 'critical',
    title: `🛑 STOP! Suspicious ${parsed.data.protocolName} approval request`,
    message: `This approval can give ${parsed.data.spender.slice(0, 10)}... permission to move your tokens later without asking again. If you didn’t mean to do this, reject the transaction now and revoke any old unlimited approvals.`,
  };

  demoEvents.unshift(ev);
  while (demoEvents.length > 50) demoEvents.pop();
  return res.json({ ok: true, event: ev });
});

app.get('/demo/events', (req, res) => {
  const since = String(req.query.since ?? '');
  const out = since
    ? demoEvents.filter((e) => new Date(e.createdAt).getTime() > new Date(since).getTime())
    : demoEvents;
  res.json({ events: out.slice(0, 20) });
});

app.post('/demo/twitter-webhook', (req, res) => {
  const parsed = tweetWebhookSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const text = parsed.data.text.toLowerCase();
  const isIncident = ['hack', 'exploit', 'incident', 'drain', 'compromise', 'breach'].some((k) => text.includes(k));
  if (!isIncident) return res.json({ ok: true, ignored: true, reason: 'no-incident-keyword' });

  const protocol = parsed.data.protocolName ?? 'Protocol';
  const ev: DemoEvent = {
    id: `demo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
    kind: 'tweet',
    severity: 'critical',
    title: `🚨 ${protocol} reported a live security incident`,
    message: `Your monitored wallet may be exposed if ${protocol} approvals are active. Verify the incident post and revoke risky approvals immediately.`,
    sourceUrl: parsed.data.sourceUrl,
  };

  demoEvents.unshift(ev);
  while (demoEvents.length > 50) demoEvents.pop();
  return res.json({ ok: true, event: ev, author: parsed.data.author });
});

app.post('/monitor/start', async (req, res) => {
  const parsed = monitorStartSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  try {
    const status = await startMonitor(parsed.data);
    return res.json(status);
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    if (msg.startsWith('monitor-cap-reached')) {
      return res.status(429).json({ error: 'Monitor capacity reached. Please try again later.' });
    }
    return res.status(500).json({ error: msg || 'Failed to start monitor' });
  }
});

app.post('/monitor/stop', (req, res) => {
  const parsed = monitorStopSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  return res.json(stopMonitor(parsed.data.walletAddress, parsed.data.chainId));
});

app.get('/monitor/status', (req, res) => {
  const walletAddress = String(req.query.walletAddress ?? '');
  const chainId = Number(req.query.chainId ?? 10143);
  if (!walletAddress || Number.isNaN(chainId)) return res.status(400).json({ error: 'walletAddress and chainId required' });

  return res.json(getMonitorStatus(walletAddress, chainId));
});

app.get('/monitor/alerts', (req, res) => {
  const walletAddress = String(req.query.walletAddress ?? '');
  const chainId = Number(req.query.chainId ?? 10143);
  if (!walletAddress || Number.isNaN(chainId)) return res.status(400).json({ error: 'walletAddress and chainId required' });

  return res.json({ alerts: getMonitorAlerts(walletAddress, chainId) });
});

app.post('/scan', async (req, res) => {
  const parsed = scanSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const allChains = [10143, 1, 8453, 42161];

  if (parsed.data.chainId === 0) {
    const aggregated: Exposure = {
      walletAddress: parsed.data.walletAddress,
      chainId: 0,
      holdings: [],
      approvals: [],
      interactions: [],
      protocols: [],
    };

    let anyRpc = false;
    for (const cid of allChains) {
      try {
        const e = await buildExposure(parsed.data.walletAddress, cid);
        anyRpc = true;
        aggregated.holdings.push(...e.holdings);
        aggregated.approvals.push(...e.approvals);
        aggregated.interactions.push(...e.interactions);
        aggregated.protocols.push(...e.protocols);
      } catch {
        const e = buildMockExposure(parsed.data.walletAddress, cid);
        aggregated.holdings.push(...e.holdings);
        aggregated.approvals.push(...e.approvals);
        aggregated.interactions.push(...e.interactions);
        aggregated.protocols.push(...e.protocols);
      }
    }

    const deduped = dedupeExposure(aggregated);
    const scoreBefore = computeScore(deduped.approvals, []);
    return res.json({ exposure: deduped, scoreBefore, source: anyRpc ? 'rpc' : 'mock' });
  }

  try {
    const exposure = await buildExposure(parsed.data.walletAddress, parsed.data.chainId);
    const scoreBefore = computeScore(exposure.approvals, []);
    return res.json({ exposure, scoreBefore, source: 'rpc' });
  } catch {
    const exposure = buildMockExposure(parsed.data.walletAddress, parsed.data.chainId);
    const scoreBefore = computeScore(exposure.approvals, []);
    return res.json({ exposure, scoreBefore, source: 'mock' });
  }
});

app.post('/intel/poll', async (req, res) => {
  const parsed = intelSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const demoMode = parsed.data.demoMode ?? true;
  const selectedProtocols = protocolCatalog.filter((p) =>
    parsed.data.protocols.length > 0 ? parsed.data.protocols.some((name) => name.toLowerCase() === p.name.toLowerCase()) : true,
  );

  if (demoMode) {
    const threats = buildMockThreats().filter((t) =>
      parsed.data.protocols.length > 0 ? parsed.data.protocols.some((p) => p.toLowerCase() === (t.protocolName ?? '').toLowerCase()) : true,
    );

    return res.json({
      threats,
      polledAt: new Date().toISOString(),
      sourceCount: threats.length,
      source: 'demo-mock',
    });
  }

  try {
    const threats = await pollOfficialIntel(selectedProtocols);
    if (threats.length > 0) {
      return res.json({ threats, polledAt: new Date().toISOString(), sourceCount: threats.length, source: 'official' });
    }
  } catch {
    // fall through to mock
  }

  const threats = buildMockThreats().filter((t) =>
    parsed.data.protocols.length > 0 ? parsed.data.protocols.some((p) => p.toLowerCase() === (t.protocolName ?? '').toLowerCase()) : true,
  );

  return res.json({ threats, polledAt: new Date().toISOString(), sourceCount: threats.length, source: 'mock-fallback' });
});

app.post('/match', (req, res) => {
  const parsed = matchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const exposure = parsed.data.exposure as Exposure;
  const threats = parsed.data.threats as ThreatEvent[];

  const alerts = matchThreats(exposure, threats);
  const scoreAfterAlerts = computeScore(exposure.approvals, alerts);

  return res.json({ alerts, scoreAfterAlerts });
});

app.post('/plan', (req, res) => {
  const parsed = planSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const plan = buildFixPlan(parsed.data.alerts);
  return res.json(plan);
});

app.post('/execute/actions', (req, res) => {
  const actionSchema = z.object({
    walletAddress: z.string().min(10),
    actions: z.array(
      z.object({
        id: z.string(),
        type: z.enum(['revoke-approval', 'pause-protocol', 'watch-only']),
        targetProtocol: z.string().optional(),
        revoke: z.object({ tokenAddress: z.string(), spender: z.string() }).optional(),
      }),
    ),
  });

  const parsed = actionSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const txs = parsed.data.actions
    .filter((a) => a.type === 'revoke-approval' && a.revoke)
    .map((a, i) => ({
      actionId: a.id,
      to: a.revoke!.tokenAddress,
      data: `approve(${a.revoke!.spender},0)`,
      nonceHint: i,
      status: 'needs-signature',
    }));

  const localPolicies = parsed.data.actions
    .filter((a) => a.type === 'pause-protocol')
    .map((a) => ({
      actionId: a.id,
      protocol: a.targetProtocol ?? 'unknown',
      policy: 'block-new-transactions-in-sentinel-ui',
      status: 'enabled-locally',
    }));

  return res.json({ txs, localPolicies });
});

const port = Number(process.env.PORT ?? 8787);
app.listen(port, () => {
  console.log(`Sentinel API listening on http://localhost:${port}`);
});
