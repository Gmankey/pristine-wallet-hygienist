import { ProtocolProfile } from '@sentinel/shared';

export type TokenCatalogEntry = {
  symbol: string;
  address: `0x${string}`;
  chainId: number;
  protocolId: string;
};

export const protocolCatalog: ProtocolProfile[] = [
  {
    id: 'shmonad',
    name: 'shMonad',
    chainId: 10143,
    contracts: [
      '0x1B68626dCa36c7fE922fD2d55E4f631d962dE19c',
    ],
    officialChannels: {
      x: 'https://x.com/0xFastlane',
      discordAnnouncements: 'https://discord.fastlane.xyz',
      blog: 'https://www.fastlane.xyz/blog',
      statusPage: 'https://shmonad.xyz',
    },
  },
  {
    id: 'lifi',
    name: 'LI.FI',
    chainId: 10143,
    contracts: [
      // Known LI.FI contracts cited in official incident/revoke communications
      '0x1231DEB6f5749EF6cE6943a275A1D3E7486F4EaE',
      '0x341e94069f53234fE6DabeF707aD424830525715',
      '0xDE1E598b81620773454588B85D6b5D4eEC32573e',
      '0x24ca98fB6972F5eE05f0dB00595c7f68D9FaFd68',
    ],
    officialChannels: {
      x: 'https://x.com/lifiprotocol',
      blog: 'https://li.fi/knowledge-hub/incident-report-16th-july/',
      statusPage: 'https://li.fi',
    },
  },
];

export const tokenCatalog: TokenCatalogEntry[] = [
  {
    symbol: 'shMON',
    address: '0x1B68626dCa36c7fE922fD2d55E4f631d962dE19c',
    chainId: 10143,
    protocolId: 'shmonad',
  },
  {
    symbol: 'LIFI',
    // TODO: replace with real LI.FI-related token/spender target for your chosen network
    address: '0x0000000000000000000000000000000000002b22',
    chainId: 10143,
    protocolId: 'lifi',
  },
];
