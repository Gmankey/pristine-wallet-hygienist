# Build Checklist (Execution)

## Phase 0 — Setup
- [ ] Initialize pnpm/npm workspaces
- [ ] Configure TypeScript + linting
- [ ] Add env schema for RPC/API keys

## Phase 1 — Core Backend
- [ ] `POST /scan` wallet exposure scan
- [ ] `POST /intel/poll` threat fetch (allowlisted sources)
- [ ] `POST /match` exposure-threshold matching
- [ ] `POST /plan` fix action generation
- [ ] Revoke tx builder utility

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
