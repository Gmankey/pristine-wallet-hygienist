import { FixAction } from '@sentinel/shared';

export type DemoSeed = {
  walletAddress: string;
  chainId: number;
  recommendedSteps: string[];
  defaultActions: FixAction[];
};

export function getDemoSeed(): DemoSeed {
  return {
    walletAddress: '0x1234567890abcdef1234567890abcdef12345678',
    chainId: 10143,
    recommendedSteps: [
      'Keep Demo Mode enabled for deterministic threat feed output',
      'Run Scan + Match + Plan',
      'Highlight critical LI.FI alert in Matched Alerts',
      'Execute selected revoke actions and show tx payload preview',
    ],
    defaultActions: [
      {
        id: 'demo-revoke-lifi-1',
        type: 'revoke-approval',
        priority: 1,
        reason: 'Revoke approval to LI.FI spender linked to incident communications',
        urgency: 'now',
        expectedRiskReduction: 18,
        revoke: {
          tokenAddress: '0x1B68626dCa36c7fE922fD2d55E4f631d962dE19c',
          spender: '0x1231DEB6f5749EF6cE6943a275A1D3E7486F4EaE',
        },
      },
    ],
  };
}
