import { Alert, Approval, ScoreBreakdown } from './types.js';

const clamp = (n: number, min = 0, max = 100) => Math.max(min, Math.min(max, n));

export function scoreAttackSurface(approvals: Approval[]): number {
  let penalty = 0;
  for (const a of approvals) {
    if (a.isUnlimited) penalty += 6;
    else penalty += 1;
  }
  return clamp(100 - penalty);
}

export function scoreActiveThreatExposure(alerts: Alert[]): number {
  let penalty = 0;
  for (const a of alerts) {
    const sev = a.severity === 'critical' ? 20 : a.severity === 'high' ? 12 : a.severity === 'medium' ? 6 : 2;
    const matchBoost = a.matchType === 'direct' ? 1 : a.matchType === 'indirect' ? 0.6 : 0.25;
    penalty += sev * matchBoost * a.confidence;
  }
  return clamp(100 - penalty);
}

export function scorePermissionHygiene(approvals: Approval[]): number {
  // Placeholder: deduct if last used is unknown/stale in future iteration.
  const unknownUsage = approvals.filter((a) => !a.lastUsedAt).length;
  return clamp(100 - unknownUsage * 2);
}

export function scoreUnresolvedCriticalAging(alerts: Alert[]): number {
  const critical = alerts.filter((a) => a.severity === 'critical').length;
  return clamp(100 - critical * 8);
}

export function computeScore(approvals: Approval[], alerts: Alert[]): ScoreBreakdown {
  const attackSurface = scoreAttackSurface(approvals);
  const activeThreatExposure = scoreActiveThreatExposure(alerts);
  const permissionHygiene = scorePermissionHygiene(approvals);
  const unresolvedCriticalAging = scoreUnresolvedCriticalAging(alerts);

  const total = clamp(
    attackSurface * 0.35 +
      activeThreatExposure * 0.4 +
      permissionHygiene * 0.15 +
      unresolvedCriticalAging * 0.1,
  );

  return {
    total,
    attackSurface,
    activeThreatExposure,
    permissionHygiene,
    unresolvedCriticalAging,
  };
}
