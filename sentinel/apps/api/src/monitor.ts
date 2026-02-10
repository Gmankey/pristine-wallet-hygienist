import { Alert, Exposure, ThreatEvent, computeScore } from '@sentinel/shared';
import { matchThreats } from './logic.js';
import { buildMockThreats } from './mockData.js';
import { buildExposure } from './scanner.js';
import { pollOfficialIntel } from './intel.js';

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
  running: boolean;
  lastRunAt?: string;
  lastScore?: number;
  lastError?: string;
  lastSource?: 'demo-mock' | 'official' | 'mock-fallback';
  lastCriticalCount?: number;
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

function keyFor(walletAddress: string, chainId: number) {
  return `${walletAddress.toLowerCase()}:${chainId}`;
}

async function runCycle(state: MonitorState) {
  try {
    let exposure: Exposure;
    try {
      exposure = await buildExposure(state.config.walletAddress, state.config.chainId);
    } catch {
      // if RPC unavailable, we still produce meaningful monitoring in demo mode
      exposure = {
        walletAddress: state.config.walletAddress,
        chainId: state.config.chainId,
        holdings: [],
        approvals: [],
        interactions: [],
        protocols: [],
      };
    }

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

    // New critical alert detection
    for (const c of critical) {
      const key = `${c.threatId}:${c.matchType}`;
      if (!state.seenAlertKeys.has(key)) {
        state.seenAlertKeys.add(key);
        state.alertsLog.unshift({
          id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          createdAt: new Date().toISOString(),
          severity: c.severity,
          title: 'New critical exposure detected',
          message: c.rationale,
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
    monitors.delete(key);
  }

  const state: MonitorState = {
    key,
    config,
    timer: setInterval(() => {
      void runCycle(state);
    }, config.intervalSec * 1000),
    running: true,
    seenAlertKeys: new Set<string>(),
    alertsLog: [],
  };

  monitors.set(key, state);
  await runCycle(state); // immediate first cycle
  return getMonitorStatus(config.walletAddress, config.chainId);
}

export function stopMonitor(walletAddress: string, chainId: number) {
  const key = keyFor(walletAddress, chainId);
  const state = monitors.get(key);
  if (!state) return { stopped: false, reason: 'not-running' };
  clearInterval(state.timer);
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
