# cf_ai_poker_tracker

An AI-powered poker session tracker built on Cloudflare's platform. Type buy-ins and cash-outs in plain English — the LLM parses your input, a Durable Object tracks session state, and the settlement algorithm tells you exactly who owes who at the end of the night.

**Live demo:** [your-worker.workers.dev] *(add after deploy)*

---

## What it does

- **Natural language input** — say "Alice bought in for £20" or "Bob cashed out £45", the AI understands it
- **Persistent session state** — Durable Objects remember every buy-in and cash-out across the session
- **Debt settlement** — minimises the number of transactions needed to settle up at the end
- **Real-time updates** — panel updates instantly as you log actions

This is a Cloudflare AI assignment submission. It's also a real tool I built to run live poker events with 30+ players.

---

## Architecture

```
┌─────────────────────────────┐
│  Frontend (Cloudflare Pages) │  React + Vite
│  Chat input + state panel    │
└──────────────┬──────────────┘
               │ HTTP POST /api/chat
┌──────────────▼──────────────┐
│  Cloudflare Worker           │  API layer
│  Routes requests             │
│  ┌───────────────────────┐  │
│  │  Workers AI            │  │  Llama 3.3 — parses natural
│  │  (Llama 3.3-70b)      │  │  language into structured JSON
│  └───────────┬───────────┘  │
│              │ structured data
│  ┌───────────▼───────────┐  │
│  │  Durable Object        │  │  Persistent session state
│  │  Per-session state     │  │  buy-ins, cashouts, balances
│  └───────────────────────┘  │
└─────────────────────────────┘
```

**The 4 required components:**
1. **LLM** — Llama 3.3 via Workers AI parses chat messages into `{ type, player, amount }` actions
2. **Workflow/coordination** — Cloudflare Worker routes requests; Durable Objects manage state per session
3. **User input via chat** — React chat interface deployed on Cloudflare Pages
4. **Memory/state** — Durable Object persists all buy-ins and cash-outs, survives page reloads

---

## How to run locally

### Prerequisites
- Node.js 18+
- Cloudflare account (free tier works)
- `wrangler` CLI: `npm install -g wrangler`

### 1. Clone and install

```bash
git clone https://github.com/YOUR_USERNAME/cf_ai_poker_tracker
cd cf_ai_poker_tracker

# Install worker deps
npm install

# Install frontend deps
cd frontend && npm install && cd ..
```

### 2. Run the Worker locally

```bash
npm run dev
# Worker runs on http://localhost:8787
```

### 3. Run the frontend

```bash
cd frontend
npm run dev
# Frontend runs on http://localhost:5173
# Vite proxies /api/* to localhost:8787
```

Open `http://localhost:5173` and start typing.

---

## Deploy to Cloudflare

### Deploy the Worker

```bash
wrangler deploy
# Note your worker URL e.g. cf-ai-poker-tracker.YOUR_SUBDOMAIN.workers.dev
```

### Deploy the frontend

```bash
cd frontend

# Set the API URL env var
echo "VITE_API_URL=https://cf-ai-poker-tracker.YOUR_SUBDOMAIN.workers.dev" > .env.production

npm run build

# Deploy to Pages
wrangler pages deploy dist --project-name cf-ai-poker-tracker
```

---

## Example session

```
You:       Alice bought in for £20
Assistant: Got it — Alice is in for £20.

You:       Bob and Charlie both bought in for £30
Assistant: Added Bob (£30) and Charlie (£30).

You:       Alice cashed out with £55
Assistant: Alice cashed out £55. She's up £35.

You:       Bob cashed out £10, Charlie cashed out £15
Assistant: Updated. Bob is down £20, Charlie is down £15.

Settlement panel:
  Bob owes Alice £20
  Charlie owes Alice £15
```

---

## Project background

This is a Cloudflare AI internship submission. The original version of this tracker is a full-stack Java/Spring Boot + React app I built to run live poker events at Loughborough University. That project handles the same data model — buy-ins, cash-outs, settlement — but on a traditional REST API backend.

This version ports the core logic to Cloudflare's edge platform and replaces the form-based UI with a natural language chat interface powered by Llama 3.3.

The settlement algorithm is a greedy debt-minimisation approach: it separates players into creditors (net positive) and debtors (net negative) and matches them greedily, minimising the total number of transactions.

---

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 18, Vite, Cloudflare Pages |
| API | Cloudflare Workers (TypeScript) |
| LLM | Llama 3.3 70B via Workers AI |
| State | Cloudflare Durable Objects |
| Auth | Session ID stored in localStorage |
