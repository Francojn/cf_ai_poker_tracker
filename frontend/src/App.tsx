import { useState, useRef, useEffect } from 'react'
import './App.css'

const API_BASE = import.meta.env.VITE_API_URL || ''

interface Player {
  name: string
  totalBuyin: number
  totalCashout: number
  hasCashedOut: boolean
  net: number
}

interface Transaction {
  from: string
  to: string
  amount: number
}

interface SessionState {
  message: string
  players: Player[]
  settlement: Transaction[]
  totals: { totalBuyins: number; totalCashouts: number }
}

interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
  state?: SessionState
}

function generateSessionId() {
  return 'session_' + Math.random().toString(36).slice(2, 10)
}

export default function App() {
  const [sessionId] = useState(() => {
    const stored = localStorage.getItem('poker_session_id')
    if (stored) return stored
    const id = generateSessionId()
    localStorage.setItem('poker_session_id', id)
    return id
  })

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      content: "Session started. Tell me about buy-ins and cash-outs — e.g. \"Alice bought in for £20\" or \"Bob cashed out £45\".",
    },
  ])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [sessionState, setSessionState] = useState<SessionState | null>(null)
  const bottomRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  async function sendMessage() {
    const text = input.trim()
    if (!text || loading) return

    setInput('')
    setMessages(prev => [...prev, { role: 'user', content: text }])
    setLoading(true)

    try {
      const res = await fetch(`${API_BASE}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, sessionId }),
      })
      const data: SessionState = await res.json()
      setSessionState(data)
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: data.message || 'Updated.',
        state: data,
      }])
    } catch {
      setMessages(prev => [...prev, { role: 'assistant', content: 'Something went wrong. Try again.' }])
    } finally {
      setLoading(false)
      inputRef.current?.focus()
    }
  }

  async function resetSession() {
    await fetch(`${API_BASE}/api/session/${sessionId}/reset`, { method: 'POST' })
    setSessionState(null)
    setMessages([{
      role: 'assistant',
      content: "Session cleared. Ready for a new game.",
    }])
  }

  function handleKey(e: React.KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      sendMessage()
    }
  }

  const latestState = sessionState

  return (
    <div className="layout">
      {/* Left: Chat */}
      <div className="chat-panel">
        <div className="chat-header">
          <div className="header-left">
            <span className="logo">♠</span>
            <div>
              <div className="title">Poker Tracker</div>
              <div className="session-id">{sessionId}</div>
            </div>
          </div>
          <button className="reset-btn" onClick={resetSession}>New session</button>
        </div>

        <div className="messages">
          {messages.map((msg, i) => (
            <div key={i} className={`message ${msg.role}`}>
              <div className="bubble">{msg.content}</div>
            </div>
          ))}
          {loading && (
            <div className="message assistant">
              <div className="bubble loading">
                <span /><span /><span />
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        <div className="input-area">
          <textarea
            ref={inputRef}
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKey}
            placeholder="Alice bought in for £20..."
            rows={1}
            className="chat-input"
          />
          <button onClick={sendMessage} disabled={loading || !input.trim()} className="send-btn">
            ↑
          </button>
        </div>

        <div className="examples">
          {['Alice in for £20', 'Bob cashed out £35', 'Who owes who?'].map(ex => (
            <button key={ex} className="example-chip" onClick={() => setInput(ex)}>{ex}</button>
          ))}
        </div>
      </div>

      {/* Right: State panel */}
      <div className="state-panel">
        <div className="panel-section">
          <div className="panel-label">Players</div>
          {!latestState || latestState.players.length === 0 ? (
            <div className="empty-state">No players yet</div>
          ) : (
            <div className="player-list">
              {latestState.players.map(p => (
                <div key={p.name} className="player-row">
                  <div className="player-info">
                    <span className="player-name">{p.name}</span>
                    <span className="player-status">{p.hasCashedOut ? 'cashed out' : 'in game'}</span>
                  </div>
                  <div className="player-amounts">
                    <span className="buyin-amt">-£{p.totalBuyin}</span>
                    {p.hasCashedOut && <span className="cashout-amt">+£{p.totalCashout}</span>}
                    {p.hasCashedOut && (
                      <span className={`net-amt ${p.net >= 0 ? 'positive' : 'negative'}`}>
                        {p.net >= 0 ? '+' : ''}£{p.net}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {latestState && latestState.totals.totalBuyins > 0 && (
          <div className="panel-section">
            <div className="panel-label">Pot</div>
            <div className="totals-row">
              <span className="total-label">Total buy-ins</span>
              <span className="total-value">£{latestState.totals.totalBuyins}</span>
            </div>
            <div className="totals-row">
              <span className="total-label">Total cash-outs</span>
              <span className="total-value">£{latestState.totals.totalCashouts}</span>
            </div>
          </div>
        )}

        <div className="panel-section">
          <div className="panel-label">Settlement</div>
          {!latestState || latestState.settlement.length === 0 ? (
            <div className="empty-state">
              {latestState && latestState.players.some(p => p.hasCashedOut)
                ? 'All square ✓'
                : 'Cash out players to see settlement'}
            </div>
          ) : (
            <div className="settlement-list">
              {latestState.settlement.map((t, i) => (
                <div key={i} className="settlement-row">
                  <span className="debtor">{t.from}</span>
                  <span className="arrow">owes</span>
                  <span className="creditor">{t.to}</span>
                  <span className="settlement-amount">£{t.amount}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="panel-footer">
          <div className="hint">Built on Cloudflare Workers AI + Durable Objects</div>
        </div>
      </div>
    </div>
  )
}
