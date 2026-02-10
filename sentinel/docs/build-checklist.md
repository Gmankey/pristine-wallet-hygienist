# Build Checklist (Execution)

## Phase 0 — Setup
- [ ] Initialize pnpm/npm workspaces
- [ ] Configure TypeScript + linting
- [ ] Add env schema for RPC/API keys

## Phase 1 — Core Backend
- [~] `POST /scan` wallet exposure scan (RPC-native balance + Approval-log scanner for token catalog, with mock fallback)
- [x] `POST /intel/poll` threat fetch (allowlisted-source model, mocked feed)
- [x] `POST /match` exposure-threshold matching
- [x] `POST /plan` fix action generation
- [x] Revoke tx builder utility (`POST /execute/revokes`)

## Phase 2 — Frontend
- [~] Wallet connect (prototype injected-wallet connect; wagmi/Monad network wiring pending)
- [x] Scan dashboard
- [x] Alerts table (severity/confidence/source)
- [x] Fix planner UI with toggles
- [x] Execute revokes flow (tx payload preview wired)
- [x] Before/after score view

## Phase 3 — Demo + Submission
- [x] Seeded deterministic demo mode with known risky approval incident pattern
- [ ] Record 2-3 min demo
- [ ] README with architecture + originality disclosure
- [ ] Submission copy optimized for rolling judging

## Agentic Enhancements
- [x] In-app autonomous background monitor loop (start/stop/status/alerts)
- [x] Proactive alert log for new critical matches / score deterioration
- [ ] External notification channels (Telegram/Discord)
