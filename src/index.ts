import { DurableObject } from 'cloudflare:workers';

export interface Env {
  POKER_SESSION: DurableObjectNamespace;
  AI: Ai;
}

// CORS headers
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders });
    }

    const url = new URL(request.url);

    // Route: POST /api/chat
    if (url.pathname === '/api/chat' && request.method === 'POST') {
      const body = await request.json() as { message: string; sessionId: string };
      const { message, sessionId } = body;

      if (!message || !sessionId) {
        return new Response(JSON.stringify({ error: 'Missing message or sessionId' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json', ...corsHeaders },
        });
      }

      // Step 1: Use LLM to parse the user's message into structured data
      const parsePrompt = `You are a poker session assistant. Parse the user's message and extract any poker actions.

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

User message: "${message}"`;

      let parsed: { actions: Array<{ type: string; player: string; amount: number; question?: string }>; response: string };

      try {
        const aiResponse = await env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
          messages: [{ role: 'user', content: parsePrompt }],
          max_tokens: 300,
        });

        const rawText = (aiResponse as { response: string }).response.trim();
        // Strip markdown code fences if present
        const jsonText = rawText.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
        parsed = JSON.parse(jsonText);
      } catch (e) {
        parsed = {
          actions: [{ type: 'query', player: '', amount: 0, question: message }],
          response: "I'll check the session state for you.",
        };
      }

      // Step 2: Forward to Durable Object for state management
      const sessionId_do = env.POKER_SESSION.idFromName(sessionId);
      const session = env.POKER_SESSION.get(sessionId_do);

      const doResponse = await session.fetch('https://poker-session/update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actions: parsed.actions, llmResponse: parsed.response }),
      });

      const state = await doResponse.json();

      return new Response(JSON.stringify(state), {
        headers: { 'Content-Type': 'application/json', ...corsHeaders },
      });
    }

    // Route: GET /api/session/:id
    if (url.pathname.startsWith('/api/session/') && request.method === 'GET') {
      const sessionId = url.pathname.split('/')[3];
      const sessionId_do = env.POKER_SESSION.idFromName(sessionId);
      const session = env.POKER_SESSION.get(sessionId_do);

      const doResponse = await session.fetch('https://poker-session/state');
      const state = await doResponse.json();

      return new Response(JSON.stringify(state), {
        headers: { 'Content-Type': 'application/json', ...corsHeaders },
      });
    }

    // Route: POST /api/session/:id/reset
    if (url.pathname.startsWith('/api/session/') && url.pathname.endsWith('/reset') && request.method === 'POST') {
      const sessionId = url.pathname.split('/')[3];
      const sessionId_do = env.POKER_SESSION.idFromName(sessionId);
      const session = env.POKER_SESSION.get(sessionId_do);

      const doResponse = await session.fetch('https://poker-session/reset', { method: 'POST' });
      const state = await doResponse.json();

      return new Response(JSON.stringify(state), {
        headers: { 'Content-Type': 'application/json', ...corsHeaders },
      });
    }

    return new Response('Not found', { status: 404 });
  },
};

// ── Durable Object ──────────────────────────────────────────────────────────

interface BuyIn {
  player: string;
  amount: number;
  timestamp: number;
}

interface CashOut {
  player: string;
  amount: number;
  timestamp: number;
}

interface SessionState {
  buyins: BuyIn[];
  cashouts: CashOut[];
  messages: Array<{ role: 'user' | 'assistant'; content: string; timestamp: number }>;
}

export class PokerSession extends DurableObject {
  private state: DurableObjectState;

  constructor(state: DurableObjectState, env: Env) {
    super(state, env);
    this.state = state;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/state') {
      const sessionState = await this.getState();
      return new Response(JSON.stringify(this.buildResponse(sessionState, '')), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (url.pathname === '/reset') {
      await this.state.storage.delete('buyins');
      await this.state.storage.delete('cashouts');
      await this.state.storage.delete('messages');
      return new Response(JSON.stringify(this.buildResponse({ buyins: [], cashouts: [], messages: [] }, 'Session reset.')), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (url.pathname === '/update') {
      const body = await request.json() as { actions: Array<{ type: string; player: string; amount: number; question?: string }>; llmResponse: string };
      const sessionState = await this.getState();

      let responseMessage = body.llmResponse || '';

      for (const action of body.actions) {
        if (action.type === 'buyin' && action.player && action.amount > 0) {
          sessionState.buyins.push({
            player: action.player,
            amount: action.amount,
            timestamp: Date.now(),
          });
        } else if (action.type === 'cashout' && action.player && action.amount >= 0) {
          sessionState.cashouts.push({
            player: action.player,
            amount: action.amount,
            timestamp: Date.now(),
          });
        }
      }

      // Save updated state
      await this.state.storage.put('buyins', sessionState.buyins);
      await this.state.storage.put('cashouts', sessionState.cashouts);
      await this.state.storage.put('messages', sessionState.messages);

      const result = this.buildResponse(sessionState, responseMessage);

      return new Response(JSON.stringify(result), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response('Not found', { status: 404 });
  }

  private async getState(): Promise<SessionState> {
    const buyins = (await this.state.storage.get<BuyIn[]>('buyins')) || [];
    const cashouts = (await this.state.storage.get<CashOut[]>('cashouts')) || [];
    const messages = (await this.state.storage.get<Array<{ role: 'user' | 'assistant'; content: string; timestamp: number }>>('messages')) || [];
    return { buyins, cashouts, messages };
  }

  private buildResponse(sessionState: SessionState, llmMessage: string) {
    const { buyins, cashouts } = sessionState;

    // Build player net positions
    const players: Record<string, { totalBuyin: number; totalCashout: number; hasCashedOut: boolean }> = {};

    for (const b of buyins) {
      if (!players[b.player]) players[b.player] = { totalBuyin: 0, totalCashout: 0, hasCashedOut: false };
      players[b.player].totalBuyin += b.amount;
    }

    for (const c of cashouts) {
      if (!players[c.player]) players[c.player] = { totalBuyin: 0, totalCashout: 0, hasCashedOut: false };
      players[c.player].totalCashout += c.amount;
      players[c.player].hasCashedOut = true;
    }

    // Calculate net: positive = won, negative = owes
    const playerList = Object.entries(players).map(([name, data]) => ({
      name,
      totalBuyin: data.totalBuyin,
      totalCashout: data.totalCashout,
      hasCashedOut: data.hasCashedOut,
      net: data.totalCashout - data.totalBuyin,
    }));

    // Debt settlement algorithm — minimise number of transactions
    const settlement = this.calculateSettlement(playerList.filter(p => p.hasCashedOut));

    return {
      message: llmMessage,
      players: playerList,
      settlement,
      totals: {
        totalBuyins: buyins.reduce((s, b) => s + b.amount, 0),
        totalCashouts: cashouts.reduce((s, c) => s + c.amount, 0),
      },
    };
  }

  private calculateSettlement(players: Array<{ name: string; net: number }>) {
    const creditors = players.filter(p => p.net > 0).map(p => ({ ...p }));
    const debtors = players.filter(p => p.net < 0).map(p => ({ ...p }));

    const transactions: Array<{ from: string; to: string; amount: number }> = [];

    let i = 0, j = 0;
    while (i < debtors.length && j < creditors.length) {
      const debtor = debtors[i];
      const creditor = creditors[j];
      const amount = Math.min(Math.abs(debtor.net), creditor.net);

      if (amount > 0.01) {
        transactions.push({
          from: debtor.name,
          to: creditor.name,
          amount: Math.round(amount * 100) / 100,
        });
      }

      debtor.net += amount;
      creditor.net -= amount;

      if (Math.abs(debtor.net) < 0.01) i++;
      if (creditor.net < 0.01) j++;
    }

    return transactions;
  }
}
