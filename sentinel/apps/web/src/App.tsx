import { useMemo, useState } from 'react';
import { apiGet, apiPost } from './api.js';

type Exposure = {
  approvals?: Array<{ tokenAddress: string; spender: string }>;
  protocols?: Array<{ name: string }>;
  holdings?: Array<{ symbol: string }>;
};

type ThreatEvent = { id: string; severity: string; title: string; sourceUrl: string };
type Alert = { id: string; severity: string; matchType: string; confidence: number; rationale: string };
type FixAction = {
  id: string;
  type: 'revoke-approval' | 'pause-protocol' | 'watch-only';
  reason: string;
  urgency: 'now' | 'today' | 'monitor';
  revoke?: { tokenAddress: string; spender: string };
};

type ExecuteResponse = {
  txs: Array<{ actionId: string; to: string; data: string; status: string }>;
};

type DemoSeed = {
  walletAddress: string;
  chainId: number;
  recommendedSteps: string[];
};

declare global {
  interface Window {
    ethereum?: {
      request: (args: { method: string }) => Promise<string[]>;
    };
  }
}

export function App() {
  const [walletAddress, setWalletAddress] = useState('0x1234567890abcdef1234567890abcdef12345678');
  const [chainId, setChainId] = useState(10143);
  const [demoMode, setDemoMode] = useState(true);
  const [loading, setLoading] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [exposure, setExposure] = useState<Exposure | null>(null);
  const [threats, setThreats] = useState<ThreatEvent[]>([]);
  const [intelSource, setIntelSource] = useState<string | null>(null);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [actions, setActions] = useState<FixAction[]>([]);
  const [selectedActionIds, setSelectedActionIds] = useState<Record<string, boolean>>({});
  const [executionTxs, setExecutionTxs] = useState<ExecuteResponse['txs']>([]);
  const [recommendedSteps, setRecommendedSteps] = useState<string[]>([]);
  const [scoreBefore, setScoreBefore] = useState<{ total: number } | null>(null);
  const [scoreAfterAlerts, setScoreAfterAlerts] = useState<{ total: number } | null>(null);
  const [expectedDelta, setExpectedDelta] = useState<number | null>(null);

  const criticalAlerts = useMemo(() => alerts.filter((a) => a.severity === 'critical').length, [alerts]);
  const selectedActions = useMemo(
    () => actions.filter((a) => selectedActionIds[a.id]),
    [actions, selectedActionIds],
  );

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

  async function loadDemoSeed() {
    setError(null);
    try {
      const seed = await apiGet<DemoSeed>('/demo/seed');
      setWalletAddress(seed.walletAddress);
      setChainId(seed.chainId);
      setRecommendedSteps(seed.recommendedSteps);
      setDemoMode(true);
    } catch (e: any) {
      setError(e.message || 'Failed to load demo seed');
    }
  }

  async function runScanFlow() {
    setLoading(true);
    setError(null);
    setExecutionTxs([]);

    try {
      const scan = await apiPost<{ exposure: Exposure; scoreBefore: { total: number } }>('/scan', {
        walletAddress,
        chainId,
      });
      setExposure(scan.exposure);
      setScoreBefore(scan.scoreBefore);

      const protocols = (scan.exposure.protocols ?? []).map((p) => p.name);
      const intel = await apiPost<{ threats: ThreatEvent[]; source: string }>('/intel/poll', { protocols, demoMode });
      setThreats(intel.threats);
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
    } catch (e: any) {
      setError(e.message || String(e));
    } finally {
      setLoading(false);
    }
  }

  async function executeSelected() {
    const revokeActions = selectedActions.filter((a) => a.type === 'revoke-approval');
    if (revokeActions.length === 0) {
      setError('Select at least one revoke action to execute.');
      return;
    }

    setExecuting(true);
    setError(null);
    try {
      const result = await apiPost<ExecuteResponse>('/execute/revokes', {
        walletAddress,
        actions: revokeActions,
      });
      setExecutionTxs(result.txs);
    } catch (e: any) {
      setError(e.message || String(e));
    } finally {
      setExecuting(false);
    }
  }

  return (
    <div className="page">
      <header>
        <h1>Sentinel</h1>
        <p>Exploit Intelligence + Wallet Auto-Defense</p>
      </header>

      <section className="card controls">
        <label>
          Wallet Address
          <input value={walletAddress} onChange={(e) => setWalletAddress(e.target.value)} />
        </label>
        <label>
          Chain ID
          <input type="number" value={chainId} onChange={(e) => setChainId(Number(e.target.value))} />
        </label>
        <label className="toggle">
          Demo Mode
          <input type="checkbox" checked={demoMode} onChange={(e) => setDemoMode(e.target.checked)} />
        </label>
        <button type="button" onClick={loadDemoSeed}>Load Demo Seed</button>
        <button type="button" onClick={connectInjectedWallet}>Connect Wallet</button>
        <button type="button" onClick={runScanFlow} disabled={loading}>
          {loading ? 'Scanning…' : 'Scan + Match + Plan'}
        </button>
      </section>

      {error && <section className="card error">{error}</section>}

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

      <section className="grid">
        <div className="card">
          <h3>Score</h3>
          <p>Before threats: <strong>{scoreBefore?.total ?? '-'} </strong></p>
          <p>After threat matching: <strong>{scoreAfterAlerts?.total ?? '-'}</strong></p>
          <p>Expected improvement: <strong>{expectedDelta ?? '-'} pts</strong></p>
          <p>Critical alerts: <strong>{criticalAlerts}</strong></p>
        </div>

        <div className="card">
          <h3>Exposure</h3>
          <p>Approvals: {exposure?.approvals?.length ?? 0}</p>
          <p>Protocols: {exposure?.protocols?.length ?? 0}</p>
          <p>Holdings: {exposure?.holdings?.length ?? 0}</p>
        </div>
      </section>

      <section className="card">
        <h3>Threat Feed</h3>
        <p>Source mode: <strong>{intelSource ?? '-'}</strong></p>
        <ul>
          {threats.map((t) => (
            <li key={t.id}>
              <strong>[{t.severity}]</strong> {t.title} —{' '}
              <a href={t.sourceUrl} target="_blank" rel="noreferrer">
                source
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section className="card">
        <h3>Matched Alerts</h3>
        <ul>
          {alerts.map((a) => (
            <li key={a.id}>
              <strong>{a.severity}</strong> · {a.matchType} · conf {Math.round(a.confidence * 100)}% — {a.rationale}
            </li>
          ))}
        </ul>
      </section>

      <section className="card">
        <h3>Fix Plan</h3>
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
                  <strong>{a.type}</strong> — {a.reason} ({a.urgency})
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
        <h3>Execution Preview</h3>
        {executionTxs.length === 0 ? (
          <p>No tx payloads yet.</p>
        ) : (
          <ul>
            {executionTxs.map((tx) => (
              <li key={tx.actionId}>
                <code>{tx.data}</code> on <code>{tx.to}</code> — {tx.status}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
