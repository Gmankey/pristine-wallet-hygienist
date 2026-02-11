export type Severity = 'low' | 'medium' | 'high' | 'critical';
export type MatchType = 'direct' | 'indirect' | 'watchlist';

export interface TokenHolding {
  tokenAddress: string;
  symbol: string;
  balance: string;
  usdValue?: number;
}

export interface Approval {
  tokenAddress: string;
  tokenSymbol: string;
  spender: string;
  allowanceRaw: string;
  isUnlimited: boolean;
  lastUsedAt?: string;
}

export interface Interaction {
  counterparty: string;
  txHash: string;
  timestamp: string;
}

export interface ProtocolProfile {
  id: string;
  name: string;
  chainId: number;
  contracts: string[];
  officialChannels: {
    x?: string;
    discordAnnouncements?: string;
    telegramAnnouncements?: string;
    statusPage?: string;
    blog?: string;
  };
}

export interface Exposure {
  walletAddress: string;
  chainId: number;
  holdings: TokenHolding[];
  approvals: Approval[];
  interactions: Interaction[];
  protocols: ProtocolProfile[];
}

export interface ThreatEvent {
  id: string;
  occurredAt: string;
  sourceUrl: string;
  sourceType: 'official-social' | 'status-page' | 'security-research';
  protocolName?: string;
  relatedContracts: string[];
  relatedTokens: string[];
  title: string;
  summary: string;
  severity: Severity;
}

export interface Alert {
  id: string;
  threatId: string;
  protocolName?: string;
  threatTitle?: string;
  threatSummary?: string;
  sourceUrl?: string;
  matchType: MatchType;
  confidence: number; // 0..1
  severity: Severity;
  rationale: string;
  affectedApprovals: Approval[];
}

export type ActionType = 'revoke-approval' | 'pause-protocol' | 'watch-only';

export interface FixAction {
  id: string;
  type: ActionType;
  targetProtocol?: string;
  priority: number;
  reason: string;
  urgency: 'now' | 'today' | 'monitor';
  expectedRiskReduction: number;
  revoke?: {
    tokenAddress: string;
    spender: string;
  };
}

export interface ScoreBreakdown {
  total: number; // 0..100, higher is safer
  attackSurface: number;
  activeThreatExposure: number;
  permissionHygiene: number;
  unresolvedCriticalAging: number;
}
