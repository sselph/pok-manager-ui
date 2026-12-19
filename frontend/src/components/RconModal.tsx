import { useState, useRef, useEffect } from 'react'

interface RconModalProps {
  instanceName: string
  onClose: () => void
}

interface LogEntry {
  id: string
  time: string
  type: 'cmd' | 'resp' | 'err'
  text: string
}

function RconModal({ instanceName, onClose }: RconModalProps) {
  const [commandInput, setCommandInput] = useState('')
  const [chatInput, setChatInput] = useState('')
  const [showChatBox, setShowChatBox] = useState(false)
  const [logs, setLogs] = useState<LogEntry[]>([
    {
      id: '1',
      time: new Date().toLocaleTimeString(),
      type: 'resp',
      text: `Connected to RCON console for server: ${instanceName}`,
    },
  ])
  const [isLoading, setIsLoading] = useState(false)
  const [commandHistory, setCommandHistory] = useState<string[]>([])
  const [historyIndex, setHistoryIndex] = useState<number>(-1)

  const terminalEndRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    terminalEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [logs])

  const executeRcon = async (cmdToRun: string) => {
    const trimmed = cmdToRun.trim()
    if (!trimmed || isLoading) return

    setIsLoading(true)
    const timeStr = new Date().toLocaleTimeString()
    const cmdId = Math.random().toString(36).substring(2, 9)

    setLogs((prev) => [
      ...prev,
      { id: cmdId, time: timeStr, type: 'cmd', text: `> ${trimmed}` },
    ])

    // Save history
    setCommandHistory((prev) => [...prev, trimmed])
    setHistoryIndex(-1)

    try {
      const response = await fetch(`/api/instances/${instanceName}/rcon`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command: trimmed }),
      })

      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.error || 'RCON command failed')
      }

      setLogs((prev) => [
        ...prev,
        {
          id: Math.random().toString(36).substring(2, 9),
          time: new Date().toLocaleTimeString(),
          type: 'resp',
          text: data.response || 'Command executed successfully.',
        },
      ])
    } catch (err: any) {
      setLogs((prev) => [
        ...prev,
        {
          id: Math.random().toString(36).substring(2, 9),
          time: new Date().toLocaleTimeString(),
          type: 'err',
          text: `[ERROR] ${err.message || 'Failed to execute command'}`,
        },
      ])
    } finally {
      setIsLoading(false)
    }
  }

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!commandInput.trim()) return
    const cmd = commandInput
    setCommandInput('')
    executeRcon(cmd)
  }

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!chatInput.trim()) return
    const msg = chatInput
    setChatInput('')
    setShowChatBox(false)
    executeRcon(`ServerChat "${msg}"`)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (commandHistory.length === 0) return
      const nextIdx = historyIndex === -1 ? commandHistory.length - 1 : Math.max(0, historyIndex - 1)
      setHistoryIndex(nextIdx)
      setCommandInput(commandHistory[nextIdx])
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (historyIndex === -1) return
      const nextIdx = historyIndex + 1
      if (nextIdx >= commandHistory.length) {
        setHistoryIndex(-1)
        setCommandInput('')
      } else {
        setHistoryIndex(nextIdx)
        setCommandInput(commandHistory[nextIdx])
      }
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-content fade-in"
        onClick={(e) => e.stopPropagation()}
        style={{ width: '90%', maxWidth: '850px', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}
      >
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h2 style={{ fontSize: '1.3rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span style={{ color: 'var(--color-primary)' }}>⚡ RCON Console:</span> {instanceName}
            </h2>
            <span style={{ fontSize: '0.85rem', color: 'var(--color-text-dimmed)' }}>
              Execute native ARK server commands and RCON administration tasks
            </span>
          </div>
          <button
            onClick={onClose}
            className="btn btn-secondary"
            style={{ padding: '0.4rem 0.75rem', fontSize: '0.85rem' }}
          >
            ✕ Close
          </button>
        </div>

        {/* Quick Actions Grid */}
        <div>
          <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', display: 'block', marginBottom: '0.5rem' }}>
            Quick Action Presets
          </span>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '0.5rem' }}>
            <button
              className="btn btn-secondary"
              disabled={isLoading}
              onClick={() => executeRcon('SaveWorld')}
              style={{ fontSize: '0.85rem' }}
            >
              💾 Save World
            </button>
            <button
              className="btn btn-secondary"
              disabled={isLoading}
              onClick={() => executeRcon('ListPlayers')}
              style={{ fontSize: '0.85rem' }}
            >
              👥 List Players
            </button>
            <button
              className="btn btn-secondary"
              disabled={isLoading}
              onClick={() => executeRcon('DestroyWildDinos')}
              style={{ borderColor: 'rgba(239,68,68,0.4)', color: 'var(--color-error)', fontSize: '0.85rem' }}
              title="Wipe all wild dinos to trigger new spawns"
            >
              🦖 Dino Wipe
            </button>
            <button
              className="btn btn-secondary"
              disabled={isLoading}
              onClick={() => {
                setShowChatBox(!showChatBox)
              }}
              style={{ fontSize: '0.85rem' }}
            >
              💬 Game Chat
            </button>
          </div>
        </div>

        {/* Chat Popup Form */}
        {showChatBox && (
          <form onSubmit={handleChatSubmit} className="fade-in" style={{ display: 'flex', gap: '0.5rem', background: 'rgba(16,185,129,0.1)', padding: '0.75rem', borderRadius: '6px', border: '1px solid rgba(16,185,129,0.3)' }}>
            <input
              type="text"
              placeholder="Type message to send in game chat..."
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              style={{ flex: 1, padding: '0.5rem 0.75rem', borderRadius: '4px', background: 'var(--color-bg-dark)', border: '1px solid var(--color-border)', color: '#fff' }}
              autoFocus
            />
            <button type="submit" className="btn btn-primary" disabled={isLoading} style={{ padding: '0.5rem 1rem', background: 'var(--color-success)', borderColor: 'var(--color-success)' }}>
              Send Chat
            </button>
          </form>
        )}

        {/* Terminal Window */}
        <div style={{
          background: '#090d16',
          border: '1px solid rgba(255,255,255,0.08)',
          borderRadius: '8px',
          padding: '1rem',
          height: '320px',
          overflowY: 'auto',
          fontFamily: 'var(--font-mono, monospace)',
          fontSize: '0.85rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.5rem',
          boxShadow: 'inset 0 2px 4px rgba(0,0,0,0.5)'
        }}>
          {logs.map((log) => (
            <div key={log.id} style={{ display: 'flex', gap: '0.75rem', wordBreak: 'break-word', whiteSpace: 'pre-wrap' }}>
              <span style={{ color: 'var(--color-text-dimmed)', fontSize: '0.75rem', userSelect: 'none', minWidth: '70px' }}>
                [{log.time}]
              </span>
              {log.type === 'cmd' && (
                <span style={{ color: '#38bdf8', fontWeight: 600 }}>{log.text}</span>
              )}
              {log.type === 'resp' && (
                <span style={{ color: '#f8fafc' }}>{log.text}</span>
              )}
              {log.type === 'err' && (
                <span style={{ color: '#f87171' }}>{log.text}</span>
              )}
            </div>
          ))}
          {isLoading && (
            <div style={{ color: 'var(--color-warning)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span className="spin">⏳</span> Executing command...
            </div>
          )}
          <div ref={terminalEndRef} />
        </div>

        {/* Command Input */}
        <form onSubmit={handleCustomSubmit} style={{ display: 'flex', gap: '0.5rem' }}>
          <div style={{ position: 'relative', flex: 1 }}>
            <input
              type="text"
              className="form-control"
              placeholder="Type custom RCON command (e.g. SetTimeOfDay 12:00, KickPlayer, BanPlayer)..."
              value={commandInput}
              onChange={(e) => setCommandInput(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isLoading}
              style={{ fontFamily: 'var(--font-mono, monospace)', width: '100%' }}
            />
          </div>
          <button type="submit" className="btn btn-primary" disabled={isLoading || !commandInput.trim()}>
            Execute
          </button>
        </form>
      </div>
    </div>
  )
}

export default RconModal
