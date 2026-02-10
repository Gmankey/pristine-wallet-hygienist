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
      // TODO: replace with real shMonad contract(s) for your target network
      '0x0000000000000000000000000000000000001001',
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
      // TODO: replace with real LI.FI spender/router contracts relevant to Monad (or demo chain)
      '0x0000000000000000000000000000000000002001',
      '0x0000000000000000000000000000000000002002',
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
    // TODO: replace with real shMON token address on your chosen network
    address: '0x0000000000000000000000000000000000001a11',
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
