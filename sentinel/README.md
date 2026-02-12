# Pristine — The AI Wallet Hygienist

Most wallets aren’t “hacked in one click” — they get **messy over time**.

People jump across protocols, sign approvals they barely read, forget old permissions, and leave dusty unlimited access hanging around for months. That is sadly normal behavior. It’s also exactly how wallets become vulnerable.

**Pristine** is built to be your wallet’s cleaner, but is not just another static checker.

It’s designed to:
1. **Spot danger early** — monitor exploit signals and suspicious approval activity.
2. **Speak like a human** — turn scary, technical security events into clear “what this means” + “what to do now.”
3. **Help you clean up fast** — generate practical fixes (especially approval revokes) and guide action immediately.

## Why Pristine is different

Unlike a one-off wallet checker page, Pristine aims to be **agentic and continuous**:
- It doesn’t just take a snapshot — it watches for new incidents (on project's official socials, news reports, etc).
- It correlates wallet exposure with emerging threat signals.
- It warns before you make a bad move (like signing risky approvals).

## Vision beyond MVP

This demo is the first step. The direction is:
- push notifications for urgent incidents,
- better real-time signal ingestion from official/security sources,
- stronger transaction pre-signing defense,
- richer remediation playbooks and auto-defense policies.

This repository is the full demo/MVP implementation (monorepo) behind Pristine.

---

## What this MVP demonstrates (story mode)

### 1) Pristine on standby
You start monitoring and Pristine stays calm. No fake panic, no noisy spam — just quiet background hygiene checks.

### 2) Demo story A — an exploit post drops
You’re away from the dashboard. A protocol your wallet has touched posts an urgent exploit update.

Pristine reacts like a human teammate:
- raises a loud alert to get your attention,
- tells you plainly what this means for your wallet,
- links you directly to the source,
- lines up cleanup actions so you can act fast.

Because this is a confirmed external incident, wallet safety score drops meaningfully until resolved.

### 3) Demo story B — risky signature before damage happens
You’re about to sign a broad token approval.

Pristine interrupts with a hard **STOP** warning and explains the real risk:
this signature could let a spender move tokens later without asking again.

Key difference from story A:
- this is still a **pending action** (not executed),
- so it is treated as urgent warning context,
- but it does **not** reduce wallet safety score yet.

### 4) Multi-incident memory + cleanup flow
- Incidents stack instead of replacing each other.
- Duplicate triggers are deduplicated.
- Issues stay visible until marked resolved.
- Suggested remediations are ready to execute.

---

## Monorepo layout

- `apps/api` — Express API (scan, intel, match, plan, monitor, demo triggers)
- `apps/web` — React/Vite dashboard UI
- `packages/shared` — shared types and scoring logic
- `docs` — extra notes/architecture docs

---

## Run locally

### Requirements
- Node.js 20+
- npm

### Install
```bash
npm install
```

### Start API + Web together
```bash
npm run dev
```

- Web: `http://localhost:5173`
- API: `http://localhost:8787`

### Build
```bash
npm run build
```

---

## What is mocked vs real

### Mocked/demo
- Demo incident generation endpoints (`/demo/trigger-*`)
- Mock threat feed fallback
- Some exposure/scanner fallback paths

### Real-ish plumbing
- End-to-end UI/API flow
- Matching/planning structure
- Monitor lifecycle and alert history behavior
