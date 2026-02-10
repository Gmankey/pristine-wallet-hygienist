import { Exposure, ProtocolProfile, ThreatEvent } from '@sentinel/shared';

const protocolCatalog: ProtocolProfile[] = [
  {
    id: 'proto-a',
    name: 'ProtoA Dex',
    chainId: 10143,
    contracts: ['0x1111111111111111111111111111111111111111', '0xaaaa00000000000000000000000000000000aaaa'],
    officialChannels: {
      x: 'https://x.com/protoa',
      statusPage: 'https://status.protoa.example',
      blog: 'https://blog.protoa.example',
    },
  },
  {
    id: 'yield-vault',
    name: 'YieldVault',
    chainId: 10143,
    contracts: ['0x2222222222222222222222222222222222222222'],
    officialChannels: {
      x: 'https://x.com/yieldvault',
      discordAnnouncements: 'https://discord.gg/yieldvault',
      statusPage: 'https://status.yieldvault.example',
    },
  },
];

export function buildMockExposure(walletAddress: string, chainId: number): Exposure {
  return {
    walletAddress,
    chainId,
    holdings: [
      { tokenAddress: '0xtokenaaaa', symbol: 'PRA', balance: '1200000000000000000000' },
      { tokenAddress: '0xtokenbbbb', symbol: 'YLD', balance: '500000000000000000000' },
    ],
    approvals: [
      {
        tokenAddress: '0xtokenaaaa',
        tokenSymbol: 'PRA',
        spender: '0x1111111111111111111111111111111111111111',
        allowanceRaw: '115792089237316195423570985008687907853269984665640564039457584007913129639935',
        isUnlimited: true,
        lastUsedAt: undefined,
      },
      {
        tokenAddress: '0xtokenbbbb',
        tokenSymbol: 'YLD',
        spender: '0x2222222222222222222222222222222222222222',
        allowanceRaw: '500000000000000000000',
        isUnlimited: false,
        lastUsedAt: new Date(Date.now() - 86400_000 * 18).toISOString(),
      },
    ],
    interactions: [
      {
        counterparty: '0x1111111111111111111111111111111111111111',
        txHash: '0xabc123',
        timestamp: new Date(Date.now() - 3600_000 * 10).toISOString(),
      },
      {
        counterparty: '0x2222222222222222222222222222222222222222',
        txHash: '0xdef456',
        timestamp: new Date(Date.now() - 3600_000 * 40).toISOString(),
      },
    ],
    protocols: protocolCatalog.filter((p) => p.chainId === chainId),
  };
}

export function buildMockThreats(): ThreatEvent[] {
  return [
    {
      id: 'threat-1',
      occurredAt: new Date(Date.now() - 3600_000 * 2).toISOString(),
      sourceUrl: 'https://x.com/protoa/status/123',
      sourceType: 'official-social',
      protocolName: 'ProtoA Dex',
      relatedContracts: ['0x1111111111111111111111111111111111111111'],
      relatedTokens: ['PRA'],
      title: 'Emergency advisory: revoke approvals to legacy router',
      summary: 'ProtoA announced a compromised integration path on the legacy router and recommends immediate revoke.',
      severity: 'critical',
    },
    {
      id: 'threat-2',
      occurredAt: new Date(Date.now() - 3600_000 * 6).toISOString(),
      sourceUrl: 'https://status.yieldvault.example/incidents/42',
      sourceType: 'status-page',
      protocolName: 'YieldVault',
      relatedContracts: ['0x2222222222222222222222222222222222222222'],
      relatedTokens: ['YLD'],
      title: 'Withdrawals paused during incident review',
      summary: 'YieldVault temporarily paused withdrawals while reviewing anomalous accounting behavior.',
      severity: 'high',
    },
  ];
}
