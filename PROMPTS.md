# PROMPTS.md

This file lists AI prompts used while building this project, as required by the Cloudflare internship submission guidelines.

---

## 1. LLM parsing prompt (in `src/index.ts`)

Used to parse natural language chat messages into structured poker actions:

```
You are a poker session assistant. Parse the user's message and extract any poker actions.

Return ONLY valid JSON in this exact format (no markdown, no explanation):
{
  "actions": [
    { "type": "buyin", "player": "name", "amount": number },
    { "type": "cashout", "player": "name", "amount": number },
    { "type": "query", "question": "what the user is asking" }
  ],
  "response": "a friendly 1-sentence confirmation of what you understood"
}

Rules:
- type must be "buyin", "cashout", or "query"
- amounts must be numbers (no currency symbols)
- player names should be capitalised
- if the user is asking about settlement or who owes who, use type "query"
- if nothing matches, return empty actions array and explain in response

User message: "${message}"
```

**Why this prompt design:**
- Strict JSON-only output prevents markdown fences and prose that breaks `JSON.parse()`
- Explicit rules section handles edge cases (currency symbols, capitalisation)
- The `response` field gives the LLM a way to confirm what it understood, which gets surfaced in the chat UI
- Fallback error handling wraps the parse in try/catch so a malformed response doesn't crash the session

---

## 2. AI coding assistance

Claude (claude.ai) was used to:
- Scaffold the initial project structure and suggest the Durable Object state interface
- Debug the `context-stroke` arrow marker pattern in SVG diagrams
- Suggest the greedy debt-minimisation algorithm for the settlement calculation
- Review the Wrangler config for Durable Object bindings

All code was reviewed, understood, and adapted before inclusion.
