# Sentinel MVP Spec (Moltiverse)

## 1) Product statement

Sentinel is an agentic wallet-defense system that combines:

- Onchain exposure analysis
- Monitoring of official protocol announcements + curated security sources
- Actionable, user-approved remediation transactions

## 2) In-scope

### Exposure Scanner
- ERC-20 balances (top N for UI)
- ERC-20 approvals (spender + allowance)
- Recent tx interaction counterparties

### Protocol Resolver
- Map contracts/spenders/tokens to protocol identity
- Attach official channels:
  - X/Twitter
  - Discord announcements
  - Telegram announcements
  - Status page
  - Official blog/docs

### Threat Intelligence Ingestion
- Pull new posts/incidents from allowlisted sources
- Extract entities: protocol, contract, token, chain, action keywords
- Normalize to `ThreatEvent`

### Matching
- Direct: exact address/protocol overlap with exposure
- Indirect: ecosystem-level relation
- Watchlist: low confidence mention

### Recommendations
- Revoke risky approvals (MVP executable)
- Pause interactions with affected protocol
- Exit/migrate guidance (advice only for MVP)

### Execution
- Generate revoke txs
- User confirms each tx in wallet
- Record success/failure

### Scoring
Risk score weighted by:
- Approval attack surface
- Confirmed threat exposure
- Permission hygiene age/staleness
- Unresolved critical alert age

## 3) Out-of-scope (MVP)

- Autonomous swaps/bridges across all protocols
- Full cross-chain risk graph
- Fully automatic social account verification beyond allowlist

## 4) Core API shape

- `POST /scan`
  - input: `{ walletAddress, chainId }`
  - output: `{ exposure, scoreBefore }`

- `POST /intel/poll`
  - input: `{ protocols[] }`
  - output: `{ threats[] }`

- `POST /match`
  - input: `{ exposure, threats }`
  - output: `{ alerts[] }`

- `POST /plan`
  - input: `{ alerts[], preferences }`
  - output: `{ actions[], expectedDelta }`

- `POST /execute/revokes`
  - input: `{ walletAddress, actions[] }`
  - output: `{ txs[] }`

- `POST /report`
  - input: `{ before, alerts, actions, after }`
  - output: `{ reportId, reportUrl }`

## 5) Trust model / safety

- User signature required for every onchain action
- Show source links and timestamps for every threat alert
- Show confidence and exact matching rationale
- Never auto-execute without explicit user action

## 6) Hackathon submission assets checklist

- [ ] 2-3 minute demo video
- [ ] Public repo + README setup steps
- [ ] Architecture diagram
- [ ] “What is original vs reused” section
- [ ] Monad rationale section
- [ ] Sample report screenshots
