# Sentinel Web (Phase 2)

## Run

From `sentinel/`:

```bash
npm install
npm run dev:api
npm run dev:web
```

- API: http://localhost:8787
- Web: http://localhost:5173

Current UI supports:
- Wallet address + chain input
- One-click scan → intel poll → match → plan
- Score card (before/after + expected delta)
- Threat feed, matched alerts, fix action list

Pending in next slice:
- Real wallet connect (wagmi/viem)
- Action toggles + execution endpoint wiring
