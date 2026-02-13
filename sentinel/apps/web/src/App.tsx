import { useEffect, useMemo, useRef, useState } from 'react';
import { apiGet, apiPost } from './api.js';

type Exposure = {
  approvals?: Array<{ tokenAddress: string; spender: string; isUnlimited?: boolean; lastUsedAt?: string }>;
  protocols?: Array<{ name: string }>;
  holdings?: Array<{ symbol: string }>;
};

type Alert = {
  id: string;
  protocolName?: string;
  threatTitle?: string;
  threatSummary?: string;
  sourceUrl?: string;
  severity: string;
  matchType: string;
  confidence: number;
  rationale: string;
  // Local UI override: warning can be shown without reducing wallet score yet.
  scoreImpact?: boolean;
  // Optional direct penalty contribution for very high-confidence incidents.
  scorePenalty?: number;
};
type FixAction = {
  id: string;
  type: 'revoke-approval' | 'pause-protocol' | 'watch-only';
  targetProtocol?: string;
  reason: string;
  urgency: 'now' | 'today' | 'monitor';
  revoke?: { tokenAddress: string; spender: string };
};

type ExecuteResponse = {
  txs: Array<{ actionId: string; to: string; data: string; status: string }>;
  localPolicies?: Array<{ actionId: string; protocol: string; policy: string; status: string }>;
};

// Demo seed UI removed.

type MonitorStatus = {
  running: boolean;
  lastRunAt?: string;
  lastScore?: number;
  lastSource?: string;
  lastCriticalCount?: number;
  lastError?: string;
  alertCount?: number;
};

type MonitorAlert = {
  id: string;
  createdAt: string;
  severity: string;
  title: string;
  message: string;
  sourceUrl?: string;
  score?: number;
};

type DemoEvent = {
  id: string;
  createdAt: string;
  kind: 'tweet' | 'risky-tx';
  severity: string;
  title: string;
  message: string;
  sourceUrl?: string;
};

type AiExplainResult = {
  mode: 'disabled' | 'template' | 'ai';
  summary: string;
  actions: string[];
};

type AiStatus = {
  enabled: boolean;
  model: string;
  hasKey: boolean;
  zeroCostMode: boolean;
};

declare global {
  interface Window {
    ethereum?: {
      request: (args: { method: string }) => Promise<string[]>;
    };
  }
}

function severityPlain(severity: string) {
  if (severity === 'critical') return 'High risk';
  if (severity === 'high') return 'Important';
  if (severity === 'medium') return 'Watch';
  return 'Low';
}

function matchPlain(matchType: string) {
  if (matchType === 'direct') return 'Direct match';
  if (matchType === 'indirect') return 'Likely match';
  return 'Possible match';
}

function formatLocal(ts?: string) {
  if (!ts) return '-';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString();
}

function severityRank(sev: string) {
  if (sev === 'critical') return 4;
  if (sev === 'high') return 3;
  if (sev === 'medium') return 2;
  return 1;
}

function severityClass(sev: string) {
  if (sev === 'critical') return 'alert-card critical';
  if (sev === 'high') return 'alert-card high';
  if (sev === 'medium') return 'alert-card medium';
  return 'alert-card low';
}

function safetyLevel(score: number | null) {
  if (score === null) return { label: 'UNKNOWN', className: 'safety-unknown' };
  if (score >= 90) return { label: 'VERY SAFE', className: 'safety-very-safe' };
  if (score >= 75) return { label: 'SAFE', className: 'safety-safe' };
  if (score >= 60) return { label: 'CAUTION', className: 'safety-caution' };
  if (score >= 40) return { label: 'RISKY', className: 'safety-risky' };
  if (score >= 20) return { label: 'UNSAFE', className: 'safety-unsafe' };
  return { label: 'VERY UNSAFE', className: 'safety-very-unsafe' };
}

function safetyReason(score: number | null) {
  if (score === null) return 'Run monitor to calculate wallet safety.';
  if (score >= 90) return 'No urgent threats detected. Current approvals look controlled.';
  if (score >= 75) return 'Wallet looks healthy. Only minor hygiene improvements may be needed.';
  if (score >= 60) return 'Some permissions are broader than needed. Tightening approvals is recommended.';
  if (score >= 40) return 'High-risk approvals or protocol exposure detected. Action recommended now.';
  if (score >= 20) return 'Wallet is unsafe right now. Revoke risky approvals immediately.';
  return 'Critical exposure detected. Immediate cleanup is required.';
}

function clamp(n: number, min = 0, max = 100) {
  return Math.max(min, Math.min(max, n));
}

function monitorAlertKey(a: { id?: string; title: string; message: string; sourceUrl?: string }): string {
  return `${a.id ?? ''}|${a.title}|${a.message}|${a.sourceUrl ?? ''}`;
}

function normalizeProtocolKey(v: string) {
  return v.trim().toLowerCase();
}

function computeLiveScore(exposure: Exposure | null, alerts: Alert[]): number | null {
  if (!exposure) return null;
  const approvals = exposure.approvals ?? [];
  const scoreAlerts = alerts.filter((a) => a.scoreImpact !== false);
  if (scoreAlerts.length === 0) return null;

  let attackPenalty = 0;
  for (const a of approvals) {
    attackPenalty += a.isUnlimited ? 6 : 1;
  }
  const attackSurface = clamp(100 - attackPenalty);

  let threatPenalty = 0;
  for (const a of scoreAlerts) {
    if (typeof a.scorePenalty === 'number') {
      threatPenalty += a.scorePenalty;
      continue;
    }
    const sev = a.severity === 'critical' ? 20 : a.severity === 'high' ? 12 : a.severity === 'medium' ? 6 : 2;
    const matchBoost = a.matchType === 'direct' ? 1 : a.matchType === 'indirect' ? 0.6 : 0.25;
    threatPenalty += sev * matchBoost * a.confidence;
  }
  const activeThreatExposure = clamp(100 - threatPenalty);

  const unknownUsage = approvals.filter((a) => !a.lastUsedAt).length;
  const permissionHygiene = clamp(100 - unknownUsage * 2);

  const critical = scoreAlerts.filter((a) => a.severity === 'critical').length;
  const unresolvedCriticalAging = clamp(100 - critical * 8);

  return clamp(
    attackSurface * 0.35 +
    activeThreatExposure * 0.4 +
    permissionHygiene * 0.15 +
    unresolvedCriticalAging * 0.1,
  );
}

function conciseAlertDetail(a: Alert) {
  const summary = (a.threatSummary ?? '').trim();
  if (!summary) return a.rationale;
  const firstSentence = summary.split('. ')[0]?.trim();
  if (!firstSentence) return a.rationale;
  return firstSentence.endsWith('.') ? firstSentence : `${firstSentence}.`;
}

function shortAddress(addr?: string) {
  if (!addr) return '';
  if (addr.length <= 12) return addr;
  return `${addr.slice(0, 8)}...${addr.slice(-6)}`;
}

function actionTitle(a: FixAction) {
  if (a.type === 'revoke-approval') return 'Remove risky token access';
  if (a.type === 'pause-protocol') return `Pause ${a.targetProtocol ?? 'this app'} for now`;
  return 'Keep watching';
}

function actionDescription(a: FixAction) {
  if (a.type === 'revoke-approval' && a.revoke) {
    const protocol = a.targetProtocol ? ` for ${a.targetProtocol}` : '';
    return `This removes token access${protocol} from ${shortAddress(a.revoke.spender)}.`;
  }
  if (a.type === 'pause-protocol') {
    return `Avoid new transactions on ${a.targetProtocol ?? 'this protocol'} until things are safe again.`;
  }
  return 'No wallet change needed right now — just keep an eye on this.';
}

// (urgency copy removed from action cards by design)

export function App() {
  const [walletAddress, setWalletAddress] = useState('0x1234567890abcdef1234567890abcdef12345678');
  const [demoMode, setDemoMode] = useState(true);
  const [loading, setLoading] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [exposure, setExposure] = useState<Exposure | null>(null);
  const [intelSource, setIntelSource] = useState<string | null>(null);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [actions, setActions] = useState<FixAction[]>([]);
  const [selectedActionIds, setSelectedActionIds] = useState<Record<string, boolean>>({});
  const [executionTxs, setExecutionTxs] = useState<ExecuteResponse['txs']>([]);
  const [appliedPolicies, setAppliedPolicies] = useState<ExecuteResponse['localPolicies']>([]);
  const [recommendedSteps, setRecommendedSteps] = useState<string[]>([]);
  const [monitorStatus, setMonitorStatus] = useState<MonitorStatus>({ running: false });
  const [monitorAlerts, setMonitorAlerts] = useState<MonitorAlert[]>([]);
  const [monitorStarting, setMonitorStarting] = useState(false);
  const [scoreBefore, setScoreBefore] = useState<{ total: number } | null>(null);
  const [scoreAfterAlerts, setScoreAfterAlerts] = useState<{ total: number } | null>(null);
  const [expectedDelta, setExpectedDelta] = useState<number | null>(null);
  const [voiceAlertsEnabled, setVoiceAlertsEnabled] = useState(false);
  const [alertModeActive, setAlertModeActive] = useState(false);
  const [demoAlertActive, setDemoAlertActive] = useState(false);
  const [showAllAlerts, setShowAllAlerts] = useState(false);
  const [incidentHistory, setIncidentHistory] = useState<Array<{
    id: string;
    title: string;
    message: string;
    sourceUrl?: string;
    resolved: boolean;
    createdAt: string;
  }>>([]);
  const [incidentViewIndex, setIncidentViewIndex] = useState(0);
  const [showWalletRejectModal, setShowWalletRejectModal] = useState(false);
  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null);
  const [incidentExplain, setIncidentExplain] = useState<AiExplainResult | null>(null);
  const [incidentExplainLoading, setIncidentExplainLoading] = useState(false);

  const seenMonitorAlertIdsRef = useRef(new Set<string>());
  const seenDemoEventIdsRef = useRef(new Set<string>());
  const dismissedMonitorAlertKeysRef = useRef(new Set<string>());
  const trustedProtocolsRef = useRef(new Set<string>());
  const lastDemoPollAtRef = useRef<string>('');
  const alertTimerRef = useRef<number | null>(null);
  const alertAudioRef = useRef<HTMLAudioElement | null>(null);

  const openIncidents = useMemo(
    () => incidentHistory.filter((incident) => !incident.resolved),
    [incidentHistory],
  );
  const activeIncident = openIncidents[incidentViewIndex] ?? null;

  function inferIncidentProtocol(incident: { title: string; message: string; sourceUrl?: string }): string | null {
    const fromUrl = alerts.find((a) => a.sourceUrl && incident.sourceUrl && a.sourceUrl === incident.sourceUrl)?.protocolName;
    if (fromUrl) return fromUrl;

    const fromTitle = alerts.find((a) => a.protocolName && incident.title.toLowerCase().includes(a.protocolName.toLowerCase()))?.protocolName;
    if (fromTitle) return fromTitle;

    const raw = incident.title.split(':')[0]?.trim();
    if (!raw || raw.length < 2) return null;
    return raw;
  }

  function isTrustedIncident(incident: { title: string; message: string; sourceUrl?: string }) {
    const p = inferIncidentProtocol(incident);
    if (!p) return false;
    return trustedProtocolsRef.current.has(normalizeProtocolKey(p));
  }

  function persistTrustedProtocols() {
    try {
      localStorage.setItem(`pristine.trustedProtocols.${walletAddress || 'default'}`, JSON.stringify(Array.from(trustedProtocolsRef.current)));
    } catch {
      // ignore storage errors
    }
  }

  function addIncident(incident: { id: string; title: string; message: string; sourceUrl?: string }) {
    if (dismissedMonitorAlertKeysRef.current.has(monitorAlertKey(incident))) return;
    if (isTrustedIncident(incident)) return;

    setIncidentHistory((prev) => {
      const semanticDup = prev.find(
        (x) => !x.resolved && x.title === incident.title && x.message === incident.message && x.sourceUrl === incident.sourceUrl,
      );
      if (semanticDup) return prev;

      const withoutDuplicate = prev.filter((x) => x.id !== incident.id);
      return [{ ...incident, resolved: false, createdAt: new Date().toISOString() }, ...withoutDuplicate];
    });
    setIncidentViewIndex(0);
  }

  function resolveActiveIncident() {
    if (!activeIncident) return;

    const dismissedKey = monitorAlertKey(activeIncident);
    dismissedMonitorAlertKeysRef.current.add(dismissedKey);

    setIncidentHistory((prev) => prev.map((x) => (x.id === activeIncident.id ? { ...x, resolved: true } : x)));

    // Clear the corresponding live monitor alert so "resolved" also removes
    // the alert row shown below.
    setMonitorAlerts((prev) => prev.filter((a) => monitorAlertKey(a) !== dismissedKey));

    // Also clear related exposure-alert cards in the "I found these wallet exposure alerts" section.
    setAlerts((prev) => prev.filter((a) => {
      if (activeIncident.sourceUrl && a.sourceUrl && a.sourceUrl === activeIncident.sourceUrl) return false;
      if (a.threatTitle && a.threatTitle === activeIncident.title) return false;
      if (a.threatSummary && a.threatSummary === activeIncident.message) return false;
      if (a.protocolName && activeIncident.title.toLowerCase().includes(a.protocolName.toLowerCase())) return false;
      return true;
    }));

    // Resolve should feel immediate: stop the temporary flashing/alert pose now.
    if (alertTimerRef.current) {
      window.clearTimeout(alertTimerRef.current);
      alertTimerRef.current = null;
    }
    setAlertModeActive(false);
    setDemoAlertActive(false);

    setIncidentViewIndex(0);
  }

  function acknowledgeActiveRisk() {
    resolveActiveIncident();
  }

  function trustActiveProtocol() {
    if (!activeIncident) return;
    const p = inferIncidentProtocol(activeIncident);
    if (!p) {
      acknowledgeActiveRisk();
      return;
    }

    trustedProtocolsRef.current.add(normalizeProtocolKey(p));
    persistTrustedProtocols();
    resolveActiveIncident();
  }

  const criticalAlerts = useMemo(() => alerts.filter((a) => a.severity === 'critical').length, [alerts]);
  const monitorCriticalAlerts = useMemo(
    () => monitorAlerts.filter((a) => a.severity === 'critical').length,
    [monitorAlerts],
  );
  const selectedActions = useMemo(
    () => actions.filter((a) => selectedActionIds[a.id]),
    [actions, selectedActionIds],
  );
  const revokeActions = useMemo(
    () => actions.filter((a) => a.type === 'revoke-approval'),
    [actions],
  );

  const effectiveChainId = 0;
  const liveScoreFromAlerts = useMemo(
    () => (alerts.length > 0 ? computeLiveScore(exposure, alerts) : null),
    [exposure, alerts],
  );
  const currentScore = liveScoreFromAlerts ?? scoreAfterAlerts?.total ?? monitorStatus.lastScore ?? scoreBefore?.total ?? null;
  const projectedScore = currentScore !== null && expectedDelta !== null ? Math.min(100, currentScore + expectedDelta) : null;
  const safety = safetyLevel(currentScore);
  const safetySummary = safetyReason(currentScore);
  const topAlert = useMemo<{ severity: string; title: string; sourceUrl?: string } | undefined>(() => {
    if (activeIncident) {
      return { severity: 'critical', title: activeIncident.title, sourceUrl: activeIncident.sourceUrl };
    }

    const fromMatched = alerts
      .map((a) => ({ severity: a.severity, title: `${a.protocolName ?? 'Protocol'}: ${a.threatTitle ?? 'Security risk found'}`, sourceUrl: a.sourceUrl }))
      .sort((a, b) => severityRank(b.severity) - severityRank(a.severity))[0];
    if (fromMatched) return fromMatched;

    const fromMonitor = monitorAlerts
      .map((a) => ({ severity: a.severity, title: a.title, sourceUrl: a.sourceUrl }))
      .sort((a, b) => severityRank(b.severity) - severityRank(a.severity))[0];
    return fromMonitor;
  }, [activeIncident, alerts, monitorAlerts]);

  const sortedAlerts = useMemo(
    () =>
      alerts
        .slice()
        .sort((a, b) => severityRank(b.severity) - severityRank(a.severity) || b.confidence - a.confidence),
    [alerts],
  );

  const displayedAlerts = useMemo(
    () => (showAllAlerts ? sortedAlerts : sortedAlerts.slice(0, 3)),
    [showAllAlerts, sortedAlerts],
  );

  const pristineEnabled = aiStatus?.enabled === true;

  const hasHighRisk = useMemo(() => {
    if (!pristineEnabled) return false;
    // Keep Pristine in urgent mode while at least one incident remains unresolved.
    if (openIncidents.length > 0) return true;

    // Pristine's urgent mode should reflect live monitor incidents, not baseline scan matches.
    const hasLiveMonitorRisk = monitorAlerts.some((a) => a.severity === 'high' || a.severity === 'critical');
    return hasLiveMonitorRisk || (demoMode && demoAlertActive);
  }, [pristineEnabled, openIncidents.length, monitorAlerts, demoMode, demoAlertActive]);

  const pristineMessage = useMemo(() => {
    if (!pristineEnabled) {
      return 'Pristine is getting some rest and is offline right now. Monitoring and guidance will be back once she wakes up.';
    }

    if (hasHighRisk) {
      return 'Heads up — I found an urgent wallet hygiene issue. A high-risk permission or contract is exposed right now. Let’s disinfect this immediately.';
    }

    return 'Hi! I’m Pristine — your personal wallet hygienist. Drop your wallet address and I’ll sniff out unsafe permissions, questionable contracts, and anything that needs disinfecting. If anything looks dirty, we’ll scrub it clean together.';
  }, [pristineEnabled, hasHighRisk]);

  const pristineImage = !pristineEnabled
    ? '/Pristine_sleep.png'
    : alertModeActive
      ? '/Pristine_alert.png'
      : hasHighRisk
        ? '/Pristine_under%20pressure.png'
        : '/Pristine_hover.png';

  function triggerPristineAlert(title: string, body: string) {
    if (!pristineEnabled) return;
    setAlertModeActive(true);
    setDemoAlertActive(true);
    if (alertTimerRef.current) window.clearTimeout(alertTimerRef.current);
    alertTimerRef.current = window.setTimeout(() => {
      setAlertModeActive(false);
      setDemoAlertActive(false);
    }, 20000);

    if (voiceAlertsEnabled) {
      const audio = alertAudioRef.current ?? new Audio('/hey_listen.mp3');
      alertAudioRef.current = audio;
      audio.currentTime = 0;
      void audio.play().catch(() => {
        // browser may block autoplay until user gesture
      });
    }

    if (typeof Notification !== 'undefined') {
      if (Notification.permission === 'granted') {
        new Notification(title, { body });
      } else if (Notification.permission === 'default') {
        void Notification.requestPermission().then((permission) => {
          if (permission === 'granted') new Notification(title, { body });
        });
      }
    }
  }

  function togglePristineAlerts() {
    const next = !voiceAlertsEnabled;
    setVoiceAlertsEnabled(next);

    if (next) {
      const audio = alertAudioRef.current ?? new Audio('/hey_listen.mp3');
      alertAudioRef.current = audio;
      audio.currentTime = 0;
      void audio.play().catch(() => {
        // browser may block autoplay until user gesture
      });

      if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        void Notification.requestPermission();
      }
    }
  }

  async function connectInjectedWallet() {
    setError(null);
    if (!window.ethereum) {
      setError('No injected wallet found. Install MetaMask/Rabby to connect quickly in this prototype.');
      return;
    }

    try {
      const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
      if (accounts?.[0]) setWalletAddress(accounts[0]);
    } catch (e: any) {
      setError(e.message || 'Wallet connection failed');
    }
  }
  async function runScanFlow() {
    setLoading(true);
    setError(null);
    setExecutionTxs([]);

    try {
      const scan = await apiPost<{ exposure: Exposure; scoreBefore: { total: number } }>('/scan', {
        walletAddress,
        chainId: effectiveChainId,
      });
      setExposure(scan.exposure);
      setScoreBefore(scan.scoreBefore);

      const protocols = (scan.exposure.protocols ?? []).map((p) => p.name);
      const intel = await apiPost<{ threats: Array<unknown>; source: string }>('/intel/poll', { protocols, demoMode });
      setIntelSource(intel.source);

      const match = await apiPost<{ alerts: Alert[]; scoreAfterAlerts: { total: number } }>('/match', {
        exposure: scan.exposure,
        threats: intel.threats,
      });
      setAlerts(match.alerts);
      setScoreAfterAlerts(match.scoreAfterAlerts);

      const plan = await apiPost<{ actions: FixAction[]; expectedDelta: number }>('/plan', {
        alerts: match.alerts,
      });
      setActions(plan.actions);
      setExpectedDelta(plan.expectedDelta);
      setSelectedActionIds(Object.fromEntries(plan.actions.map((a) => [a.id, a.type === 'revoke-approval'])));
      return true;
    } catch (e: any) {
      setError(e.message || String(e));
      return false;
    } finally {
      setLoading(false);
    }
  }

  async function executeActions(actionsToRun: FixAction[]) {
    if (actionsToRun.length === 0) {
      setError('No actions available to execute.');
      return;
    }

    setExecuting(true);
    setError(null);
    try {
      const result = await apiPost<ExecuteResponse>('/execute/actions', {
        walletAddress,
        actions: actionsToRun,
      });
      setExecutionTxs(result.txs ?? []);
      setAppliedPolicies(result.localPolicies ?? []);
    } catch (e: any) {
      setError(e.message || String(e));
    } finally {
      setExecuting(false);
    }
  }

  async function executeSelected() {
    if (selectedActions.length === 0) {
      setError('Select at least one action first.');
      return;
    }
    await executeActions(selectedActions);
  }

  async function revokeAllRiskyApprovals() {
    if (revokeActions.length === 0) {
      setError('No risky approvals found to revoke.');
      return;
    }
    await executeActions(revokeActions);
  }

  async function refreshMonitor() {
    try {
      const status = await apiGet<MonitorStatus>(`/monitor/status?walletAddress=${walletAddress}&chainId=${effectiveChainId}`);
      setMonitorStatus(status);
      const alerts = await apiGet<{ alerts: MonitorAlert[] }>(`/monitor/alerts?walletAddress=${walletAddress}&chainId=${effectiveChainId}`);
      const dismissed = dismissedMonitorAlertKeysRef.current;
      setMonitorAlerts(alerts.alerts.filter((a) => !dismissed.has(monitorAlertKey(a)) && !isTrustedIncident(a)));
    } catch {
      // ignore refresh errors in UI polling path
    }
  }

  async function pollDemoEvents() {
    try {
      const q = lastDemoPollAtRef.current ? `?since=${encodeURIComponent(lastDemoPollAtRef.current)}` : '';
      const res = await apiGet<{ events: DemoEvent[] }>(`/demo/events${q}`);
      if (!res.events?.length) return;

      for (const ev of res.events) {
        if (seenDemoEventIdsRef.current.has(ev.id)) continue;
        seenDemoEventIdsRef.current.add(ev.id);
        setMonitorAlerts((prev) => {
          const nextAlert = {
            id: ev.id,
            createdAt: ev.createdAt,
            severity: ev.severity,
            title: ev.title,
            message: ev.message,
            sourceUrl: ev.sourceUrl,
          };
          if (dismissedMonitorAlertKeysRef.current.has(monitorAlertKey(nextAlert))) return prev;
          if (isTrustedIncident(nextAlert)) return prev;
          const exists = prev.some((a) =>
            a.severity === ev.severity && a.title === ev.title && a.message === ev.message && a.sourceUrl === ev.sourceUrl,
          );
          if (exists) return prev;
          return [nextAlert, ...prev];
        });
        addIncident({ id: ev.id, title: ev.title, message: ev.message, sourceUrl: ev.sourceUrl });
        triggerPristineAlert('⚠️ Pristine instant alert', ev.title);
      }

      lastDemoPollAtRef.current = res.events[0]?.createdAt ?? lastDemoPollAtRef.current;
    } catch {
      // ignore demo event polling errors
    }
  }

  async function triggerTweetIncidentDemo() {
    if (!pristineEnabled) {
      setError('Pristine is disabled until AI is enabled by admin.');
      return;
    }
    setError(null);
    try {
      const result = await apiPost<{ ok: boolean; event?: DemoEvent }>('/demo/trigger-tweet', {
        protocolName: 'LI.FI',
        sourceUrl: 'https://x.com/lifiprotocol/status/1813207291778215955',
      });
      if (result.event) {
        seenDemoEventIdsRef.current.add(result.event.id);
        setMonitorAlerts((prev) => {
          const nextAlert = {
            id: result.event!.id,
            createdAt: result.event!.createdAt,
            severity: result.event!.severity,
            title: result.event!.title,
            message: result.event!.message,
            sourceUrl: result.event!.sourceUrl,
          };
          if (dismissedMonitorAlertKeysRef.current.has(monitorAlertKey(nextAlert))) return prev;
          if (isTrustedIncident(nextAlert)) return prev;
          const exists = prev.some((a) =>
            a.severity === result.event!.severity &&
            a.title === result.event!.title &&
            a.message === result.event!.message &&
            a.sourceUrl === result.event!.sourceUrl,
          );
          if (exists) return prev;
          return [nextAlert, ...prev];
        });
        addIncident({
          id: result.event.id,
          title: result.event.title,
          message: result.event.message,
          sourceUrl: result.event.sourceUrl,
        });

        // Ensure score comes from live demo alerts, not stale scan-derived score.
        setScoreAfterAlerts(null);

        // Add LI.FI incident details without wiping other active demo alerts.
        const tweetAlert: Alert = {
          id: 'demo-alert-lifi-incident',
          protocolName: 'LI.FI',
          threatTitle: 'Live incident reported',
          threatSummary: 'LI.FI reported a live incident. Wallets with active approvals may be exposed.',
          sourceUrl: result.event.sourceUrl,
          severity: 'critical',
          matchType: 'direct',
          confidence: 1,
          rationale: 'Protocol incident report matches monitored wallet exposure.',
          scorePenalty: 60,
        };
        setAlerts((prev) => [tweetAlert, ...prev.filter((a) => a.id !== tweetAlert.id)]);

        const tweetActions: FixAction[] = [
          {
            id: 'demo-revoke-lifi-a',
            type: 'revoke-approval',
            targetProtocol: 'LI.FI',
            reason: 'Remove token access from the affected LI.FI spender.',
            urgency: 'now',
            revoke: {
              tokenAddress: '0xtokenaaaa',
              spender: '0x1231DEB6f5749EF6cE6943a275A1D3E7486F4EaE',
            },
          },
          {
            id: 'demo-revoke-lifi-b',
            type: 'revoke-approval',
            targetProtocol: 'LI.FI',
            reason: 'Remove token access from the second affected LI.FI spender.',
            urgency: 'now',
            revoke: {
              tokenAddress: '0xtokenbbbb',
              spender: '0x341e94069f53234fE6DabeF707aD424830525715',
            },
          },
        ];
        const tweetIds = new Set(tweetActions.map((a) => a.id));
        setActions((prev) => [...tweetActions, ...prev.filter((a) => !tweetIds.has(a.id))]);
        setSelectedActionIds((prev) => ({
          ...prev,
          ...Object.fromEntries(tweetActions.map((a) => [a.id, true])),
        }));
        setExpectedDelta((prev) => Math.max(prev ?? 0, 10));

        triggerPristineAlert('⚠️ Pristine instant alert', result.event.title);
      }
    } catch (e: any) {
      setError(e.message || 'Failed to trigger tweet incident demo');
    }
  }

  async function triggerRiskyTxDemo() {
    if (!pristineEnabled) {
      setError('Pristine is disabled until AI is enabled by admin.');
      return;
    }
    setError(null);
    try {
      const result = await apiPost<{ ok: boolean; event?: DemoEvent }>('/demo/trigger-risky-tx', {
        protocolName: 'Stargate',
        spender: '0xD5FaAa459e5B3A709A3D6f89fF8c4B2fC23A1d91',
      });
      if (result.event) {
        seenDemoEventIdsRef.current.add(result.event.id);
        setMonitorAlerts((prev) => {
          const nextAlert = {
            id: result.event!.id,
            createdAt: result.event!.createdAt,
            severity: result.event!.severity,
            title: result.event!.title,
            message: result.event!.message,
            sourceUrl: result.event!.sourceUrl,
          };
          if (dismissedMonitorAlertKeysRef.current.has(monitorAlertKey(nextAlert))) return prev;
          if (isTrustedIncident(nextAlert)) return prev;
          const exists = prev.some((a) =>
            a.severity === result.event!.severity &&
            a.title === result.event!.title &&
            a.message === result.event!.message &&
            a.sourceUrl === result.event!.sourceUrl,
          );
          if (exists) return prev;
          return [nextAlert, ...prev];
        });
        addIncident({
          id: result.event.id,
          title: result.event.title,
          message: result.event.message,
          sourceUrl: result.event.sourceUrl,
        });

        // Ensure score comes from live demo alerts, not stale scan-derived score.
        setScoreAfterAlerts(null);

        // Stargate demo is a pre-sign warning: user has NOT approved yet.
        // Show warning context only; do not auto-create revoke actions.
        const riskyAlert: Alert = {
          id: 'demo-alert-stargate-approval',
          protocolName: 'Stargate',
          threatTitle: 'Suspicious approval request',
          threatSummary: 'This approval could let the spender move your tokens later without asking again.',
          sourceUrl: result.event.sourceUrl,
          severity: 'critical',
          matchType: 'direct',
          confidence: 0.97,
          rationale: 'Pending transaction requests broad token allowance to an untrusted spender.',
          scoreImpact: false,
        };
        setAlerts((prev) => [riskyAlert, ...prev.filter((a) => a.id !== riskyAlert.id)]);

        // Remove stale Stargate demo revoke action if present from earlier runs.
        setActions((prev) => prev.filter((a) => a.id !== 'demo-revoke-stargate'));
        setSelectedActionIds((prev) => {
          const next = { ...prev };
          delete next['demo-revoke-stargate'];
          return next;
        });

        triggerPristineAlert('⚠️ Pristine instant alert', result.event.title);
      }
    } catch (e: any) {
      setError(e.message || 'Failed to trigger risky transaction demo');
    }
  }

  async function startBackgroundMonitor() {
    if (!pristineEnabled) {
      setError('Pristine is disabled until AI is enabled by admin.');
      return;
    }
    setMonitorStarting(true);
    setError(null);
    try {
      // Baseline-only wallet scan (no threat matching) so monitor start stays calm.
      const scan = await apiPost<{ exposure: Exposure; scoreBefore: { total: number } }>('/scan', {
        walletAddress,
        chainId: effectiveChainId,
      });
      setExposure(scan.exposure);
      setScoreBefore(scan.scoreBefore);
      setScoreAfterAlerts(null);
      setExpectedDelta(null);
      setActions([]);
      setSelectedActionIds({});
      setAlerts([]);
      setIntelSource(null);
      setIncidentHistory([]);
      setIncidentViewIndex(0);

      // Reset local live-alert tracking when starting a fresh monitor session.
      seenMonitorAlertIdsRef.current.clear();
      seenDemoEventIdsRef.current.clear();
      dismissedMonitorAlertKeysRef.current.clear();
      // Important: skip historical demo events already stored by backend.
      // We only want truly new events after monitor starts.
      lastDemoPollAtRef.current = new Date().toISOString();
      setAlertModeActive(false);
      setDemoAlertActive(false);

      const status = await apiPost<MonitorStatus>('/monitor/start', {
        walletAddress,
        chainId: effectiveChainId,
        demoMode,
        intervalSec: 60,
      });
      setMonitorStatus(status);
      await refreshMonitor();
      await pollDemoEvents();
    } catch (e: any) {
      setError(e.message || 'Failed to start monitor');
    } finally {
      setMonitorStarting(false);
    }
  }

  async function stopBackgroundMonitor() {
    setError(null);
    try {
      await apiPost('/monitor/stop', { walletAddress, chainId: effectiveChainId });
      setMonitorStatus({ running: false });
      setMonitorAlerts([]);
      setIncidentHistory([]);
      setIncidentViewIndex(0);
      seenMonitorAlertIdsRef.current.clear();
      seenDemoEventIdsRef.current.clear();
      dismissedMonitorAlertKeysRef.current.clear();
      lastDemoPollAtRef.current = '';
      setAlertModeActive(false);
      setDemoAlertActive(false);
    } catch (e: any) {
      setError(e.message || 'Failed to stop monitor');
    }
  }

  useEffect(() => {
    let cancelled = false;
    void apiGet<AiStatus>('/ai/status')
      .then((status) => {
        if (!cancelled) setAiStatus(status);
      })
      .catch(() => {
        if (!cancelled) setAiStatus(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!pristineEnabled || !activeIncident) {
      setIncidentExplain(null);
      setIncidentExplainLoading(false);
      return;
    }

    let cancelled = false;
    setIncidentExplainLoading(true);
    void apiPost<AiExplainResult>('/ai/explain-incident', {
      title: activeIncident.title,
      message: activeIncident.message,
      severity: 'critical',
      sourceUrl: activeIncident.sourceUrl,
      protocolName: inferIncidentProtocol(activeIncident) ?? undefined,
    })
      .then((result) => {
        if (!cancelled) setIncidentExplain(result);
      })
      .catch(() => {
        if (!cancelled) setIncidentExplain(null);
      })
      .finally(() => {
        if (!cancelled) setIncidentExplainLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeIncident, pristineEnabled]);

  useEffect(() => {
    if (!pristineEnabled || !monitorStatus.running) return;
    const timer = setInterval(() => {
      void refreshMonitor();
      void pollDemoEvents();
    }, 3000);
    return () => clearInterval(timer);
  }, [pristineEnabled, monitorStatus.running, walletAddress, effectiveChainId]);

  useEffect(() => {
    setShowAllAlerts(false);
  }, [walletAddress]);

  useEffect(() => {
    if (aiStatus && !pristineEnabled) {
      setAlertModeActive(false);
      setDemoAlertActive(false);
      setMonitorAlerts([]);
      setIncidentHistory([]);
      setIncidentViewIndex(0);
      setIncidentExplain(null);
      setIncidentExplainLoading(false);
      setMonitorStatus((prev) => (prev.running ? { running: false } : prev));
    }
  }, [aiStatus, pristineEnabled]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(`pristine.trustedProtocols.${walletAddress || 'default'}`);
      const list = raw ? (JSON.parse(raw) as string[]) : [];
      trustedProtocolsRef.current = new Set((list ?? []).map((x) => normalizeProtocolKey(x)));
    } catch {
      trustedProtocolsRef.current = new Set();
    }
  }, [walletAddress]);

  useEffect(() => {
    if (openIncidents.length === 0 && incidentViewIndex !== 0) {
      setIncidentViewIndex(0);
      return;
    }
    if (incidentViewIndex > openIncidents.length - 1) {
      setIncidentViewIndex(Math.max(0, openIncidents.length - 1));
    }
  }, [openIncidents.length, incidentViewIndex]);

  useEffect(() => {
    const seen = seenMonitorAlertIdsRef.current;

    // First snapshot after monitor start is baseline context, not an instant alert.
    if (seen.size === 0) {
      for (const a of monitorAlerts) seen.add(a.id);
      return;
    }

    const newestRisk = monitorAlerts.find(
      (a) => !seen.has(a.id) && (a.severity === 'high' || a.severity === 'critical'),
    );

    for (const a of monitorAlerts) seen.add(a.id);

    if (newestRisk) {
      triggerPristineAlert('⚠️ Pristine: risky Monad activity detected', newestRisk.title);
    }
  }, [monitorAlerts]);

  useEffect(() => () => {
    if (alertTimerRef.current) window.clearTimeout(alertTimerRef.current);
  }, []);

  async function toggleMonitor() {
    if (!pristineEnabled) {
      setError('Pristine is disabled until AI is enabled by admin.');
      return;
    }
    if (monitorStarting || loading) return;
    if (monitorStatus.running) {
      await stopBackgroundMonitor();
      return;
    }
    await startBackgroundMonitor();
  }

  return (
    <div className="page">
      <header className="hero">
        <img src="/MyWallet%20Hygiene%20logo.png" alt="My Wallet Hygiene logo" className="pristine-avatar" />
        <div>
          <h1>My Wallet Hygiene</h1>
        </div>
      </header>

      <section className="pristine-hero" aria-live="polite">
        <div className={`pristine-float-bubble ${!pristineEnabled ? 'pristine-float-bubble-offline' : hasHighRisk ? 'pristine-float-bubble-alert' : 'pristine-float-bubble-greeting'}`}>
          {hasHighRisk ? (
            <>
              <h3>{activeIncident?.title ?? '⚠️ I found something urgent'}</h3>
              <p>
                {activeIncident?.message ?? (topAlert ? topAlert.title : pristineMessage)}
                {' '}
                {topAlert?.sourceUrl ? (
                  <a href={topAlert.sourceUrl} target="_blank" rel="noreferrer">Read source</a>
                ) : (
                  <span className="muted-inline">Source: wallet transaction</span>
                )}
              </p>

              {incidentExplainLoading ? (
                <p className="muted">Preparing explanation…</p>
              ) : incidentExplain ? (
                <div className="card" style={{ marginTop: 10, marginBottom: 0, padding: 10 }}>
                  <div className="muted-inline" style={{ marginBottom: 6 }}>
                    {incidentExplain.mode === 'ai'
                      ? `AI explanation${aiStatus?.model ? ` (${aiStatus.model})` : ''}`
                      : 'Template explanation (AI off / fallback)'}
                  </div>
                  <p>{incidentExplain.summary}</p>
                  {incidentExplain.actions?.length ? (
                    <ul>
                      {incidentExplain.actions.map((step) => (
                        <li key={step}>{step}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : null}

              {openIncidents.length > 1 ? (
                <div className="incident-nav">
                  <button
                    type="button"
                    className="inline-link-btn"
                    onClick={() => setIncidentViewIndex((v) => Math.min(openIncidents.length - 1, v + 1))}
                    disabled={incidentViewIndex >= openIncidents.length - 1}
                  >
                    ← Older
                  </button>
                  <span>{incidentViewIndex + 1} / {openIncidents.length}</span>
                  <button
                    type="button"
                    className="inline-link-btn"
                    onClick={() => setIncidentViewIndex((v) => Math.max(0, v - 1))}
                    disabled={incidentViewIndex <= 0}
                  >
                    Newer →
                  </button>
                </div>
              ) : null}

              <div className="incident-actions">
                {revokeActions.length > 0 ? (
                  <button type="button" onClick={revokeAllRiskyApprovals} disabled={executing}>
                    {executing ? 'Preparing revokes…' : `✅ Recommended: Revoke all risky approvals (${revokeActions.length})`}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowWalletRejectModal(true)}
                    title="Recommended action for this pre-sign warning."
                  >
                    ✅ Recommended: Reject pending transaction in wallet
                  </button>
                )}
                <button
                  type="button"
                  className="state-off"
                  onClick={acknowledgeActiveRisk}
                  disabled={!activeIncident}
                  title="Only if you fully understand and accept the risk for this specific transaction."
                >
                  I understand the risk (advanced)
                </button>
                <button
                  type="button"
                  className="state-off"
                  onClick={trustActiveProtocol}
                  disabled={!activeIncident}
                  title="Only for advanced users: trust this protocol to mute similar alerts."
                >
                  Trust protocol (advanced)
                </button>
              </div>
            </>
          ) : (
            <>
              <p>{pristineMessage}</p>
            </>
          )}
        </div>
        <img src={pristineImage} alt="Pristine assistant" className="pristine-float-image" />
      </section>

      <section className="card controls">
        <label>
          Wallet Address
          <input value={walletAddress} onChange={(e) => setWalletAddress(e.target.value)} />
        </label>
        <label className="toggle">
          Demo Mode
          <input type="checkbox" checked={demoMode} onChange={(e) => setDemoMode(e.target.checked)} />
        </label>
        <button
          type="button"
          onClick={connectInjectedWallet}
          title="Connect your browser wallet (MetaMask/Rabby) and autofill your address."
        >
          Connect Wallet
        </button>
        <button
          type="button"
          className={voiceAlertsEnabled ? 'state-on' : 'state-off'}
          onClick={togglePristineAlerts}
          disabled={!pristineEnabled}
          title={pristineEnabled ? 'Turn Pristine sound + browser notification alerts on or off.' : 'Pristine disabled while AI is off.'}
        >
          {voiceAlertsEnabled ? 'Pristine alerts ON' : 'Pristine alerts OFF'}
        </button>
        <div className="monitor-control-group">
          <button
            type="button"
            className={monitorStatus.running ? 'state-on' : 'state-off'}
            onClick={toggleMonitor}
            disabled={!pristineEnabled || monitorStarting || loading}
            title={pristineEnabled
              ? (monitorStatus.running
                ? 'Stop background monitoring for this wallet.'
                : 'Start background monitoring for this wallet.')
              : 'Pristine disabled while AI is off.'}
          >
            {monitorStarting
              ? 'Starting monitor…'
              : monitorStatus.running
                ? 'Stop Monitor'
                : 'Start Monitor'}
          </button>
          <div className="monitor-last-checked">Last checked: {formatLocal(monitorStatus.lastRunAt)}</div>
        </div>
        <button
          type="button"
          onClick={triggerTweetIncidentDemo}
          disabled={!pristineEnabled}
          title={pristineEnabled ? 'Simulate a live exploit tweet incident so you can test alert flow.' : 'Pristine disabled while AI is off.'}
        >
          Demo: exploit tweet alert
        </button>
        <button
          type="button"
          onClick={triggerRiskyTxDemo}
          disabled={!pristineEnabled}
          title={pristineEnabled ? 'Simulate a risky approval transaction alert for testing.' : 'Pristine disabled while AI is off.'}
        >
          Demo: risky transaction alert
        </button>
      </section>

      {error && <section className="card error">{error}</section>}

      <section className="card">
        <h3>
          Safety score{' '}
          <span className={`safety-pill ${safety.className}`}>[{safety.label}]</span>
        </h3>
        <div className="score-bar" aria-label="Safety score bar">
          <div className="score-marker current" style={{ left: `${Math.max(0, Math.min(100, currentScore ?? 0))}%` }}>
            <span>Now {currentScore !== null ? currentScore.toFixed(1) : '-'}</span>
          </div>
          {projectedScore !== null ? (
            <div className="score-marker projected" style={{ left: `${Math.max(0, Math.min(100, projectedScore))}%` }}>
              <span>After fixes {projectedScore.toFixed(1)}</span>
            </div>
          ) : null}
        </div>
        <p className="safety-summary">{safetySummary}</p>
      </section>

      <section className="layout-main">
        <div className="primary-col">
      {recommendedSteps.length > 0 && (
        <section className="card">
          <h3>Demo Steps</h3>
          <ol>
            {recommendedSteps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </section>
      )}

      <section className="card">
        <h3>I found these wallet exposure alerts</h3>
        <p className="alerts-meta">Critical alerts: <strong>{monitorCriticalAlerts}</strong></p>
        <div className="alert-grid">
          {sortedAlerts.length === 0 ? (
            <p className="muted">No matched alerts yet. Run a scan first.</p>
          ) : (
            displayedAlerts.map((a) => (
              <article key={a.id} className={severityClass(a.severity)}>
                <div className="alert-head">
                  <strong>{severityPlain(a.severity)}</strong>
                  <span>{a.protocolName ?? 'Protocol'}</span>
                </div>
                <div className="muted">{matchPlain(a.matchType)} · {Math.round(a.confidence * 100)}%</div>
                {a.threatTitle ? <div><strong>{a.threatTitle}</strong></div> : null}
                <div>{conciseAlertDetail(a)}</div>
                {a.sourceUrl ? <a href={a.sourceUrl} target="_blank" rel="noreferrer">Source</a> : null}
              </article>
            ))
          )}
        </div>
        {sortedAlerts.length > 3 ? (
          <button type="button" className="inline-link-btn" onClick={() => setShowAllAlerts((v) => !v)}>
            {showAllAlerts ? '▲ Show less' : `▼ View more (${sortedAlerts.length - 3})`}
          </button>
        ) : null}
      </section>

      <section className="card">
        <h3>What you can do now</h3>
        <ul>
          {actions.map((a) => (
            <li key={a.id}>
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={!!selectedActionIds[a.id]}
                  onChange={(e) => setSelectedActionIds((prev) => ({ ...prev, [a.id]: e.target.checked }))}
                />
                <span>
                  <strong>{actionTitle(a)}</strong>
                  <div>{actionDescription(a)}</div>
                </span>
              </label>
            </li>
          ))}
        </ul>
        <button type="button" onClick={executeSelected} disabled={executing || selectedActions.length === 0}>
          {executing ? 'Preparing txs…' : `Execute selected (${selectedActions.length})`}
        </button>
      </section>

      <section className="card">
        <h3>What I will execute</h3>
        {executionTxs.length === 0 ? (
          <p>No revoke transactions generated yet.</p>
        ) : (
          <ul>
            {executionTxs.map((tx) => (
              <li key={tx.actionId}>
                <code>{tx.data}</code> on <code>{tx.to}</code> — {tx.status}
              </li>
            ))}
          </ul>
        )}

        {appliedPolicies && appliedPolicies.length > 0 ? (
          <>
            <h4>Local protections enabled</h4>
            <ul>
              {appliedPolicies.map((p) => (
                <li key={p.actionId}>
                  {p.protocol}: block new transactions in Sentinel UI ({p.status})
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </section>

      <section className="card">
        <h3>What I have been monitoring</h3>
        {monitorAlerts.length === 0 ? (
          <p>No monitor alerts yet. Start Monitor and wait for first cycle.</p>
        ) : (
          <ul>
            {monitorAlerts.map((a) => (
              <li key={a.id}>
                <strong>[{severityPlain(a.severity)}] {a.title}</strong> — {a.message} {a.score !== undefined ? `(score: ${a.score.toFixed(1)})` : ''}
                <div>{formatLocal(a.createdAt)}</div>
                {a.sourceUrl ? (
                  <div><a href={a.sourceUrl} target="_blank" rel="noreferrer">Read source</a></div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
        </div>

        <aside className="sidebar-col">
          <section className="card side-card">
            <h3>Exposure summary</h3>
            <p>
              Approvals: <strong>{exposure?.approvals?.length ?? 0}</strong>
              <span className="hint" data-tip="Token permissions your wallet has granted to contracts. More active approvals = larger attack surface."> ⓘ</span>
            </p>
            <p>
              Protocols used: <strong>{exposure?.protocols?.length ?? 0}</strong>
              <span className="hint" data-tip="Projects your wallet is exposed to via approvals or interactions."> ⓘ</span>
            </p>
            <p>
              Holdings tracked: <strong>{exposure?.holdings?.length ?? 0}</strong>
              <span className="hint" data-tip="Assets detected in the selected scan scope."> ⓘ</span>
            </p>
            {(exposure?.approvals?.length ?? 0) === 0 && (exposure?.protocols?.length ?? 0) === 0 ? (
              <p className="muted">No wallet exposure loaded yet. Click <strong>Start Monitor</strong> to run your first analysis.</p>
            ) : null}
          </section>
        </aside>
      </section>

      {showWalletRejectModal ? (
        <div className="pristine-modal-overlay" onClick={() => setShowWalletRejectModal(false)}>
          <div className="pristine-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Reject transaction in wallet">
            <div className="pristine-modal-content">
              <img src="/pristine_face.png?v=2" alt="Pristine" className="pristine-modal-image" />
              <div className="pristine-modal-main">
                <p>Open MetaMask/Rabby and reject the pending transaction.</p>
                <button type="button" onClick={() => setShowWalletRejectModal(false)}>Got it</button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
