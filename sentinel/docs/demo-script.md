# Sentinel Demo Script (2-3 minutes)

Use this exact script for your Moltiverse submission video.

## 0) Setup (before recording)

1. Start backend + web:
   - `npm run dev:api`
   - `npm run dev:web`
2. Open `http://localhost:5173`
3. Ensure **Demo Mode = ON**
4. Use demo wallet address: `0x1234567890abcdef1234567890abcdef12345678`
5. Chain ID: `10143`

## 1) Opening (15-20s)

Say:

> "Sentinel is an exploit-intelligence and auto-defense agent for wallets. It maps your onchain exposure, watches official project channels for incidents, and generates safe remediation actions like approval revokes."

## 2) Trigger scan (25-35s)

Action:
- Click **Scan + Match + Plan**.

Narration:

> "Sentinel scans the wallet’s approvals and protocol exposure, then cross-checks that against threat intelligence from official channels."

Point at:
- Score card
- Threat Feed source mode (`demo-mock`)
- Critical alerts count

## 3) Explain risk match (30-40s)

Point at matched alerts list.

Narration:

> "Here Sentinel detects a critical LI.FI incident pattern tied to approval risk and maps it to wallet exposure with confidence scoring and rationale."

## 4) Execute remediation (30-40s)

Action:
- In **Fix Plan**, keep revoke actions selected.
- Click **Execute selected**.

Narration:

> "Instead of just warning, Sentinel creates concrete remediation transactions. Here it prepares revoke calls for risky spender approvals."

Point at:
- Execution Preview (`approve(spender,0)`) payloads

## 5) Close (15-20s)

Narration:

> "Sentinel turns fragmented incident news into actionable wallet defense. The same architecture supports cross-network monitoring and continuous security posture updates."

## Optional closing line

> "Our goal is not portfolio advice — it’s exploitability reduction, fast."
