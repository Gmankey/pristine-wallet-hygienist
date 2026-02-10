import { useMemo, useState } from 'react';
import { apiPost } from './api.js';

type Exposure = any;
type ThreatEvent = any;
type Alert = any;
type FixAction = any;

export function App() {
  const [walletAddress, setWalletAddress] = useState('0x1234567890abcdef1234567890abcdef12345678');
  const [chainId, setChainId] = useState(10143);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [exposure, setExposure] = useState<Exposure | null>(null);
  const [threats, setThreats] = useState<ThreatEvent[]>([]);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [actions, setActions] = useState<FixAction[]>([]);
  const [scoreBefore, setScoreBefore] = useState<any>(null);
  const [scoreAfterAlerts, setScoreAfterAlerts] = useState<any>(null);
  const [expectedDelta, setExpectedDelta] = useState<number | null>(null);

  const criticalAlerts = useMemo(() => alerts.filter((a) => a.severity === 'critical').length, [alerts]);

  async function runScanFlow() {
    setLoading(true);
    setError(null);

    try {
      const scan = await apiPost<{ exposure: Exposure; scoreBefore: any }>('/scan', {
        walletAddress,
        chainId,
      });
      setExposure(scan.exposure);
      setScoreBefore(scan.scoreBefore);

      const protocols = (scan.exposure.protocols ?? []).map((p: any) => p.name);
      const intel = await apiPost<{ threats: ThreatEvent[] }>('/intel/poll', { protocols });
      setThreats(intel.threats);

      const match = await apiPost<{ alerts: Alert[]; scoreAfterAlerts: any }>('/match', {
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
    } catch (e: any) {
      setError(e.message || String(e));
    } finally {
      setLoading(false);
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
        <button onClick={runScanFlow} disabled={loading}>
          {loading ? 'Scanning…' : 'Scan + Match + Plan'}
        </button>
      </section>

      {error && <section className="card error">{error}</section>}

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
        <ul>
          {threats.map((t) => (
            <li key={t.id}>
              <strong>[{t.severity}]</strong> {t.title} — <a href={t.sourceUrl} target="_blank">source</a>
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
              <strong>{a.type}</strong> — {a.reason} ({a.urgency})
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
