# Build Checklist (Execution)

## Phase 0 — Setup
- [ ] Initialize pnpm/npm workspaces
- [ ] Configure TypeScript + linting
- [ ] Add env schema for RPC/API keys

## Phase 1 — Core Backend
- [x] `POST /scan` wallet exposure scan (mocked onchain data for now)
- [x] `POST /intel/poll` threat fetch (allowlisted-source model, mocked feed)
- [x] `POST /match` exposure-threshold matching
- [x] `POST /plan` fix action generation
- [x] Revoke tx builder utility (`POST /execute/revokes`)

## Phase 2 — Frontend
- [ ] Wallet connect (Monad testnet)
- [ ] Scan dashboard
- [ ] Alerts table (severity/confidence/source)
- [ ] Fix planner UI with toggles
- [ ] Execute revokes flow
- [ ] Before/after score view

## Phase 3 — Demo + Submission
- [ ] Seed test wallet with known risky approvals
- [ ] Record 2-3 min demo
- [ ] README with architecture + originality disclosure
- [ ] Submission copy optimized for rolling judging
