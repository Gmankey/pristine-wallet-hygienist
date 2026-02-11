import { Alert, Exposure, FixAction, ThreatEvent } from '@sentinel/shared';

const SEVERITY_PRIORITY = { critical: 1, high: 2, medium: 3, low: 4 } as const;

export function matchThreats(exposure: Exposure, threats: ThreatEvent[]): Alert[] {
  const alerts: Alert[] = [];

  for (const threat of threats) {
    const affectedApprovals = exposure.approvals.filter((a) =>
      threat.relatedContracts.some((c) => c.toLowerCase() === a.spender.toLowerCase()),
    );

    let matchType: Alert['matchType'] = 'watchlist';
    let confidence = 0.35;
    let rationale = 'You use this protocol, and there is a reported issue. We have not yet matched an exact contract in your wallet approvals.';

    if (affectedApprovals.length > 0) {
      matchType = 'direct';
      confidence = 0.95;
      rationale = 'Direct match: a contract you approved appears in the incident/advisory data.';
    } else {
      const protocolMatch = exposure.protocols.some(
        (p) => p.name.toLowerCase() === (threat.protocolName ?? '').toLowerCase(),
      );
      if (protocolMatch) {
        matchType = 'indirect';
        confidence = 0.7;
        rationale = 'Likely exposure: you have activity with this protocol, and there is a related security report.';
      }
    }

    alerts.push({
      id: `alert-${threat.id}`,
      threatId: threat.id,
      protocolName: threat.protocolName,
      threatTitle: threat.title,
      threatSummary: threat.summary,
      sourceUrl: threat.sourceUrl,
      matchType,
      confidence,
      severity: threat.severity,
      rationale,
      affectedApprovals,
    });
  }

  alerts.sort((a, b) => SEVERITY_PRIORITY[a.severity] - SEVERITY_PRIORITY[b.severity]);
  return alerts;
}

export function buildFixPlan(alerts: Alert[]): { actions: FixAction[]; expectedDelta: number } {
  const actions: FixAction[] = [];

  for (const alert of alerts) {
    if (alert.affectedApprovals.length > 0) {
      for (const approval of alert.affectedApprovals) {
        actions.push({
          id: `action-revoke-${approval.tokenAddress}-${approval.spender}`,
          type: 'revoke-approval',
          priority: alert.severity === 'critical' ? 1 : 2,
          reason: `Revoke ${approval.tokenSymbol} approval for affected spender ${approval.spender}`,
          urgency: alert.severity === 'critical' ? 'now' : 'today',
          expectedRiskReduction: alert.severity === 'critical' ? 18 : 10,
          revoke: {
            tokenAddress: approval.tokenAddress,
            spender: approval.spender,
          },
        });
      }
    } else {
      actions.push({
        id: `action-watch-${alert.id}`,
        type: 'watch-only',
        targetProtocol: alert.protocolName,
        priority: 4,
        reason: `No active approvals found to revoke for ${alert.protocolName ?? 'this protocol'}. Keep monitoring and avoid new approvals until updates are clear.`,
        urgency: 'monitor',
        expectedRiskReduction: 2,
      });
    }
  }

  const deduped = dedupeActions(actions);
  const expectedDelta = Math.min(40, deduped.reduce((sum, a) => sum + a.expectedRiskReduction, 0));
  return { actions: deduped, expectedDelta };
}

function dedupeActions(actions: FixAction[]): FixAction[] {
  const seen = new Set<string>();
  const out: FixAction[] = [];
  for (const action of actions) {
    const key = action.type === 'revoke-approval' ? `${action.revoke?.tokenAddress}:${action.revoke?.spender}` : action.id;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(action);
  }
  return out.sort((a, b) => a.priority - b.priority);
}
