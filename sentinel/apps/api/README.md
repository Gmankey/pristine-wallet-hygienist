# Sentinel API (Phase 1)

## Run

From `sentinel/`:

```bash
npm install
npm run dev:api
```

Server: `http://localhost:8787`

## Endpoints

- `GET /health`
- `GET /demo/seed`
- `POST /monitor/start`
- `POST /monitor/stop`
- `GET /monitor/status?walletAddress=0x...&chainId=10143`
- `GET /monitor/alerts?walletAddress=0x...&chainId=10143`

Use `chainId=0` for all-chains monitoring profile.
- `POST /scan`
  - body: `{ "walletAddress": "0x...", "chainId": 10143 }`
- `POST /intel/poll`
  - body: `{ "protocols": ["shMonad"], "demoMode": true }`
- `POST /match`
  - body: `{ "exposure": { ... }, "threats": [ ... ] }`
- `POST /plan`
  - body: `{ "alerts": [ ... ] }`
- `POST /execute/actions`
  - body: `{ "walletAddress": "0x...", "actions": [ ... ] }`
  - returns `{ txs, localPolicies }`

## Notes

`/scan` now attempts RPC-based exposure scan first and falls back to mock data if RPC is unavailable.

Set environment variable for real scan:

```bash
export MONAD_RPC_URL=https://testnet-rpc.monad.xyz
```

Threat feed now attempts official-source polling first (`statusPage`, `blog`, `x`) and falls back to mock events if no security signal is detected.

## Important (for real results)

You should replace placeholder entries in:
- `src/catalog.ts` protocol URLs (official channels)
- `src/catalog.ts` token addresses

Note: `chainId: 0` in catalog means "all networks" (cross-chain/global monitoring profile).
