import { Approval, Exposure, Interaction, TokenHolding } from '@sentinel/shared';
import { createPublicClient, decodeEventLog, getAddress, http, parseAbiItem, type Log } from 'viem';
import { protocolCatalog, tokenCatalog } from './catalog.js';

const approvalEvent = parseAbiItem('event Approval(address indexed owner, address indexed spender, uint256 value)');
const maxUint = (2n ** 256n - 1n).toString();

export async function buildExposure(walletAddress: string, chainId: number): Promise<Exposure> {
  const rpcUrl = process.env.MONAD_RPC_URL;
  if (!rpcUrl) throw new Error('MONAD_RPC_URL not configured');

  const owner = getAddress(walletAddress);
  const client = createPublicClient({ transport: http(rpcUrl) });

  const [blockNumber, nativeBalance] = await Promise.all([
    client.getBlockNumber(),
    client.getBalance({ address: owner }),
  ]);

  const fromBlock = blockNumber > 50_000n ? blockNumber - 50_000n : 0n;
  const approvals = await fetchApprovals(client, owner, chainId, fromBlock, blockNumber);

  const interactions: Interaction[] = approvals.slice(0, 5).map((a, idx) => ({
    counterparty: a.spender,
    txHash: `approval-derived-${idx}`,
    timestamp: new Date().toISOString(),
  }));

  const holdings: TokenHolding[] = [
    {
      tokenAddress: '0x0000000000000000000000000000000000000000',
      symbol: 'MON',
      balance: nativeBalance.toString(),
    },
  ];

  return {
    walletAddress: owner,
    chainId,
    holdings,
    approvals,
    interactions,
    protocols: protocolCatalog.filter((p) => p.chainId === chainId || p.chainId === 0),
  };
}

async function fetchApprovals(
  client: ReturnType<typeof createPublicClient>,
  owner: `0x${string}`,
  chainId: number,
  fromBlock: bigint,
  toBlock: bigint,
): Promise<Approval[]> {
  const byPair = new Map<string, Approval>();

  const chainTokens = tokenCatalog.filter((t) => t.chainId === chainId || t.chainId === 0);
  for (const token of chainTokens) {
    const logs = await client.getLogs({
      address: token.address,
      event: approvalEvent,
      args: { owner },
      fromBlock,
      toBlock,
    });

    for (const log of logs) {
      const decoded = safeDecode(log);
      if (!decoded) continue;
      const spender = getAddress(decoded.args.spender as string);
      const value = (decoded.args.value as bigint).toString();
      const key = `${token.address}:${spender}`;
      byPair.set(key, {
        tokenAddress: token.address,
        tokenSymbol: token.symbol,
        spender,
        allowanceRaw: value,
        isUnlimited: value === maxUint,
      });
    }
  }

  return [...byPair.values()];
}

function safeDecode(log: Log) {
  try {
    return decodeEventLog({ abi: [approvalEvent], data: log.data, topics: log.topics });
  } catch {
    return null;
  }
}
