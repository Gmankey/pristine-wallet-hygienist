import { ProtocolProfile } from '@sentinel/shared';

export type TokenCatalogEntry = {
  symbol: string;
  address: `0x${string}`;
  chainId: number;
  protocolId: string;
};

export const protocolCatalog: ProtocolProfile[] = [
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

// Replace with real token contracts you care about for Monad testnet/mainnet demo.
export const tokenCatalog: TokenCatalogEntry[] = [
  {
    symbol: 'PRA',
    address: '0x0000000000000000000000000000000000000aaa',
    chainId: 10143,
    protocolId: 'proto-a',
  },
  {
    symbol: 'YLD',
    address: '0x0000000000000000000000000000000000000bbb',
    chainId: 10143,
    protocolId: 'yield-vault',
  },
];
