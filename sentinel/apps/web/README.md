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
- Demo Mode toggle (ON by default for reliable hackathon demo alerts)
- Load Demo Seed button (pre-fills wallet/chain + recommended narrative steps)
- One-click scan → intel poll → match → plan
- Score card (before/after + expected delta)
- Threat feed, matched alerts, fix action list
- Action toggles + execution payload preview

Pending in next slice:
- Full wallet connect with wagmi/viem + Monad chain config
- Onchain transaction signing for revoke actions
