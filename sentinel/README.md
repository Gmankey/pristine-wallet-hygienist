# Sentinel — Exploit Intelligence + Wallet Auto-Defense Agent

Sentinel monitors wallet exposure, tracks protocol security announcements, and proposes actionable auto-fixes (starting with approval revokes).

## Hackathon Scope (MVP)

- Wallet exposure scanner (tokens, approvals, interactions)
- Protocol mapping + official socials/status channels
- Threat ingestion + normalization
- Exposure matching (direct/indirect/watchlist)
- Action recommendations
- Auto-fix execution for approvals (approve(spender, 0))
- Before/after risk score + shareable report

## Monorepo layout

- `apps/api` — backend agent API (scanner, matcher, planner)
- `apps/web` — dashboard UI (connect wallet, scan, fix)
- `packages/shared` — shared types + scoring constants
- `docs` — architecture, data model, build plan

## Immediate build order

1. Implement shared types + scoring model
2. Build API `/scan` endpoint with mocked threat feed
3. Build API `/match` + `/plan` endpoints
4. Build web scan + findings UI
5. Add revoke tx generation + execute flow
6. Add report export page

## Demo flow

1. Connect wallet
2. Scan exposure
3. Show active threat matches from official sources
4. Generate fix plan
5. Execute revokes
6. Re-scan and show score improvement
