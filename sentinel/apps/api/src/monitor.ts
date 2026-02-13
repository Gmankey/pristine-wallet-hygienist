import { Alert, Exposure, ThreatEvent, computeScore } from '@sentinel/shared';
import { matchThreats } from './logic.js';
import { buildMockExposure, buildMockThreats } from './mockData.js';
import { buildExposure } from './scanner.js';
import { pollOfficialIntel } from './intel.js';
import { protocolCatalog } from './catalog.js';

type MonitorConfig = {
  walletAddress: string;
  chainId: number;
  demoMode: boolean;
  intervalSec: number;
};

type MonitorState = {
  key: string;
  config: MonitorConfig;
  timer: NodeJS.Timeout;
  ttlTimer?: NodeJS.Timeout;
  running: boolean;
  lastRunAt?: string;
  lastScore?: number;
  lastError?: string;
  lastSource?: 'demo-mock' | 'official' | 'mock-fallback';
  lastCriticalCount?: number;
  initialized: boolean;
  seenAlertKeys: Set<string>;
  alertsLog: Array<{
    id: string;
    createdAt: string;
    severity: string;
    title: string;
    message: string;
    sourceUrl?: string;
    score?: number;
  }>;
};

const monitors = new Map<string, MonitorState>();
const DEFAULT_ALL_CHAINS = [10143, 1, 8453, 42161];

const FREE_MODE = String(process.env.FREE_MODE ?? 'true').toLowerCase() === 'true';
const MAX_ACTIVE_MONITORS = Number(process.env.MAX_ACTIVE_MONITORS ?? (FREE_MODE ? 5 : 100));
const MIN_MONITOR_INTERVAL_SEC = Number(process.env.MIN_MONITOR_INTERVAL_SEC ?? (FREE_MODE ? 300 : 60));
const MONITOR_TTL_SEC = Number(process.env.MONITOR_TTL_SEC ?? (FREE_MODE ? 1800 : 86400));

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

function keyFor(walletAddress: string, chainId: number) {
  return `${walletAddress.toLowerCase()}:${chainId}`;
}

async function buildMonitorExposure(config: MonitorConfig): Promise<Exposure> {
  if (config.chainId !== 0) {
    try {
      return await buildExposure(config.walletAddress, config.chainId);
    } catch {
      return buildMockExposure(config.walletAddress, config.chainId);
    }
  }

  // All-chains mode: aggregate across configured chains (best-effort)
  const aggregated: Exposure = {
    walletAddress: config.walletAddress,
    chainId: 0,
    holdings: [],
    approvals: [],
    interactions: [],
    protocols: [...protocolCatalog],
  };

  for (const cid of DEFAULT_ALL_CHAINS) {
    try {
      const e = await buildExposure(config.walletAddress, cid);
      aggregated.holdings.push(...e.holdings);
      aggregated.approvals.push(...e.approvals);
      aggregated.interactions.push(...e.interactions);
      aggregated.protocols.push(...e.protocols);
    } catch {
      const e = buildMockExposure(config.walletAddress, cid);
      aggregated.holdings.push(...e.holdings);
      aggregated.approvals.push(...e.approvals);
      aggregated.interactions.push(...e.interactions);
      aggregated.protocols.push(...e.protocols);
    }
  }

  return dedupeExposure(aggregated);
}

async function runCycle(state: MonitorState) {
  try {
    const exposure = await buildMonitorExposure(state.config);

    let threats: ThreatEvent[] = [];
    let source: MonitorState['lastSource'] = 'mock-fallback';

    if (state.config.demoMode) {
      threats = buildMockThreats();
      source = 'demo-mock';
    } else {
      const official = await pollOfficialIntel(exposure.protocols);
      if (official.length > 0) {
        threats = official;
        source = 'official';
      } else {
        threats = buildMockThreats();
        source = 'mock-fallback';
      }
    }

    const alerts: Alert[] = matchThreats(exposure, threats);
    const score = computeScore(exposure.approvals, alerts).total;

    const critical = alerts.filter((a) => a.severity === 'critical');
    const criticalCount = critical.length;
    const scoreDrop = state.lastScore !== undefined ? state.lastScore - score : 0;

    // First cycle is baseline context only: seed seen keys without emitting alerts.
    if (!state.initialized) {
      for (const c of critical) {
        state.seenAlertKeys.add(`${c.threatId}:${c.matchType}`);
      }
      state.initialized = true;
    } else {
      // New critical alert detection after baseline is established
      for (const c of critical) {
        const key = `${c.threatId}:${c.matchType}`;
        if (!state.seenAlertKeys.has(key)) {
          state.seenAlertKeys.add(key);
          state.alertsLog.unshift({
            id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            createdAt: new Date().toISOString(),
            severity: c.severity,
            title: `${c.protocolName ?? 'Protocol'}: ${c.threatTitle ?? 'Critical security alert'}`,
            message: c.threatSummary ?? c.rationale,
            sourceUrl: c.sourceUrl,
            score,
          });
        }
      }

      if (scoreDrop >= 8) {
        state.alertsLog.unshift({
          id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          createdAt: new Date().toISOString(),
          severity: 'high',
          title: 'Wallet risk score worsened',
          message: `Score dropped by ${scoreDrop.toFixed(1)} points since last monitor cycle.`,
          score,
        });
      }

      if (state.lastCriticalCount !== undefined && criticalCount > state.lastCriticalCount) {
        state.alertsLog.unshift({
          id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          createdAt: new Date().toISOString(),
          severity: 'high',
          title: 'Critical alert count increased',
          message: `Critical matches increased from ${state.lastCriticalCount} to ${criticalCount}.`,
          score,
        });
      }
    }

    state.lastRunAt = new Date().toISOString();
    state.lastScore = score;
    state.lastSource = source;
    state.lastCriticalCount = criticalCount;
    state.lastError = undefined;

    // cap log
    state.alertsLog = state.alertsLog.slice(0, 50);
  } catch (err: any) {
    state.lastRunAt = new Date().toISOString();
    state.lastError = err?.message ?? String(err);
  }
}

export async function startMonitor(config: MonitorConfig) {
  const key = keyFor(config.walletAddress, config.chainId);

  const existing = monitors.get(key);
  if (existing) {
    clearInterval(existing.timer);
    if (existing.ttlTimer) clearTimeout(existing.ttlTimer);
    monitors.delete(key);
  }

  if (monitors.size >= MAX_ACTIVE_MONITORS) {
    throw new Error(`monitor-cap-reached:${MAX_ACTIVE_MONITORS}`);
  }

  const effectiveConfig: MonitorConfig = {
    ...config,
    intervalSec: Math.max(config.intervalSec, MIN_MONITOR_INTERVAL_SEC),
  };

  const state: MonitorState = {
    key,
    config: effectiveConfig,
    timer: setInterval(() => {
      void runCycle(state);
    }, effectiveConfig.intervalSec * 1000),
    ttlTimer: setTimeout(() => {
      try {
        stopMonitor(effectiveConfig.walletAddress, effectiveConfig.chainId);
      } catch {
        // ignore auto-stop errors
      }
    }, MONITOR_TTL_SEC * 1000),
    running: true,
    initialized: false,
    seenAlertKeys: new Set<string>(),
    alertsLog: [],
  };

  monitors.set(key, state);
  await runCycle(state); // immediate first cycle
  return getMonitorStatus(effectiveConfig.walletAddress, effectiveConfig.chainId);
}

export function stopMonitor(walletAddress: string, chainId: number) {
  const key = keyFor(walletAddress, chainId);
  const state = monitors.get(key);
  if (!state) return { stopped: false, reason: 'not-running' };
  clearInterval(state.timer);
  if (state.ttlTimer) clearTimeout(state.ttlTimer);
  monitors.delete(key);
  return { stopped: true };
}

export function getMonitorStatus(walletAddress: string, chainId: number) {
  const key = keyFor(walletAddress, chainId);
  const state = monitors.get(key);
  if (!state) return { running: false };
  return {
    running: true,
    config: state.config,
    lastRunAt: state.lastRunAt,
    lastScore: state.lastScore,
    lastSource: state.lastSource,
    lastCriticalCount: state.lastCriticalCount,
    lastError: state.lastError,
    alertCount: state.alertsLog.length,
  };
}

export function getMonitorAlerts(walletAddress: string, chainId: number) {
  const key = keyFor(walletAddress, chainId);
  const state = monitors.get(key);
  if (!state) return [];
  return state.alertsLog;
}
