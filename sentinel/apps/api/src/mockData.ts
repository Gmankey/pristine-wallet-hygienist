import { Exposure, ThreatEvent } from '@sentinel/shared';
import { protocolCatalog } from './catalog.js';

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
        spender: '0x1231DEB6f5749EF6cE6943a275A1D3E7486F4EaE',
        allowanceRaw: '115792089237316195423570985008687907853269984665640564039457584007913129639935',
        isUnlimited: true,
        lastUsedAt: undefined,
      },
      {
        tokenAddress: '0xtokenbbbb',
        tokenSymbol: 'YLD',
        spender: '0x341e94069f53234fE6DabeF707aD424830525715',
        allowanceRaw: '500000000000000000000',
        isUnlimited: false,
        lastUsedAt: new Date(Date.now() - 86400_000 * 18).toISOString(),
      },
    ],
    interactions: [
      {
        counterparty: '0x1231DEB6f5749EF6cE6943a275A1D3E7486F4EaE',
        txHash: '0xabc123',
        timestamp: new Date(Date.now() - 3600_000 * 10).toISOString(),
      },
      {
        counterparty: '0x341e94069f53234fE6DabeF707aD424830525715',
        txHash: '0xdef456',
        timestamp: new Date(Date.now() - 3600_000 * 40).toISOString(),
      },
    ],
    protocols: protocolCatalog.filter((p) => p.chainId === chainId || p.chainId === 0),
  };
}

export function buildMockThreats(): ThreatEvent[] {
  return [
    {
      id: 'threat-lifi-incident',
      occurredAt: new Date(Date.now() - 3600_000 * 2).toISOString(),
      sourceUrl: 'https://li.fi/knowledge-hub/incident-report-16th-july/',
      sourceType: 'official-social',
      protocolName: 'LI.FI',
      relatedContracts: [
        '0x1231DEB6f5749EF6cE6943a275A1D3E7486F4EaE',
        '0x341e94069f53234fE6DabeF707aD424830525715',
      ],
      relatedTokens: ['USDC', 'USDT', 'DAI'],
      title: 'Possible LI.FI approval risk',
      summary:
        'LI.FI previously reported an exploit where wallets with unlimited approvals were at risk. If your wallet approved affected LI.FI spenders, revoke those approvals now.',
      severity: 'critical',
    },
  ];
}
