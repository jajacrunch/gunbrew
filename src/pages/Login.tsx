import { useState } from 'react'
import { store } from '../data'
import { ErrorNote } from '../components/Layout'

type Mode = 'signin' | 'signup'

export function Login() {
  const [mode, setMode] = useState<Mode>('signin')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError(null); setBusy(true)
    try { await (mode === 'signin' ? store.signIn(username, password) : store.signUp(username, password)) }
    catch (err) { setError((err as Error).message); setBusy(false) }
  }

  return (
    <div className="mx-auto flex min-h-full max-w-sm flex-col justify-center px-6 py-12" style={{ paddingTop: 'calc(3rem + env(safe-area-inset-top))' }}>
      <img src="/logo-96.png" alt="" className="mb-5 h-16 w-16 rounded-2xl" />
      <h1 className="text-3xl font-bold">Gunbrew</h1>
      <p className="mb-8 mt-1 text-muted">Brew Gundam Card Game decks, track your cards and log your shop battles.</p>
      <div className="mb-5 grid grid-cols-2 gap-1 rounded-lg bg-panel p-1" role="tablist">
        {(['signin', 'signup'] as Mode[]).map(m => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setError(null) }}
            className={`rounded-md py-2 text-sm font-semibold ${mode === m ? 'bg-raised text-ink' : 'text-muted'}`}>
            {m === 'signin' ? 'Sign in' : 'Create account'}
          </button>
        ))}
      </div>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <ErrorNote error={error} />
        <label className="flex flex-col gap-1 text-sm text-muted">Username
          <input required value={username} onChange={e => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false}
            pattern={mode === 'signup' ? '[a-zA-Z0-9_]{3,20}' : undefined} />
        </label>
        {mode === 'signup' && <p className="-mt-1 text-xs text-muted">3–20 letters, numbers or _. Friends find you by this.</p>}
        <label className="flex flex-col gap-1 text-sm text-muted">Password
          <span className="flex gap-2">
            <input type={show ? 'text' : 'password'} required minLength={6} value={password} onChange={e => setPassword(e.target.value)}
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} className="min-w-0 flex-1" />
            <button type="button" className="btn-ghost" onClick={() => setShow(s => !s)}>{show ? 'Hide' : 'Show'}</button>
          </span>
        </label>
        <button className="btn-primary py-2.5" disabled={busy}>{busy ? 'One moment…' : mode === 'signin' ? 'Sign in' : 'Create account'}</button>
      </form>
      <p className="mt-8 text-center text-xs text-muted">No email needed. You stay signed in on this device.</p>
    </div>
  )
}

export function ChooseUsername({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError(null)
    try { await store.setUsername(name); onDone() } catch (err) { setError((err as Error).message) }
  }
  return (
    <form onSubmit={submit} className="mx-auto flex min-h-full max-w-sm flex-col justify-center gap-3 px-6">
      <h1 className="text-2xl font-bold">Pick a username</h1>
      <p className="text-muted">Friends find you by this. 3–20 letters, numbers or _.</p>
      <ErrorNote error={error} />
      <input value={name} onChange={e => setName(e.target.value)} pattern="[a-zA-Z0-9_]{3,20}" required autoFocus aria-label="Username" autoCapitalize="none" />
      <button className="btn-primary py-2.5">Save username</button>
    </form>
  )
}
