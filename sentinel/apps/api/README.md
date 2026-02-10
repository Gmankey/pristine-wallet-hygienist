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
- `POST /scan`
  - body: `{ "walletAddress": "0x...", "chainId": 10143 }`
- `POST /intel/poll`
  - body: `{ "protocols": ["ProtoA Dex"] }`
- `POST /match`
  - body: `{ "exposure": { ... }, "threats": [ ... ] }`
- `POST /plan`
  - body: `{ "alerts": [ ... ] }`
- `POST /execute/revokes`
  - body: `{ "walletAddress": "0x...", "actions": [ ... ] }`

## Notes

Current implementation uses mocked exposure + threat feed to lock API contracts before real chain/source integration.
