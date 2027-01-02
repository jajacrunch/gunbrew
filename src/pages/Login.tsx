import { useSlidingPill } from '../hooks/useSlidingPill'
import { useState } from 'react'
import { store } from '../data'
import { ErrorNote } from '../components/Layout'

type Mode = 'signin' | 'signup' | 'forgot'
const safeTop = { paddingTop: 'calc(3rem + env(safe-area-inset-top))' }

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-full max-w-sm flex-col justify-center px-6 py-12" style={{ ...safeTop, paddingBottom: 'calc(3rem + max(env(safe-area-inset-bottom), var(--overlay-bottom, 0px)))' }}>
      <img src="/logo-96.png" alt="" className="mb-5 h-16 w-16 rounded-2xl" />
      <h1 className="text-3xl font-bold">Gunbrew</h1>
      <p className="mb-8 mt-1 text-muted">Brew Gundam Card Game decks, track your cards and log your shop battles.</p>
      {children}
    </div>
  )
}

function PasswordField({ value, onChange, autoComplete }: { value: string; onChange: (v: string) => void; autoComplete: string }) {
  const [show, setShow] = useState(false)
  return (
    <label className="flex flex-col gap-1 text-sm text-muted">Password
      <span className="flex gap-2">
        <input type={show ? 'text' : 'password'} required minLength={6} value={value} onChange={e => onChange(e.target.value)} autoComplete={autoComplete} className="min-w-0 flex-1" />
        <button type="button" className="btn-ghost" onClick={() => setShow(s => !s)}>{show ? 'Hide' : 'Show'}</button>
      </span>
    </label>
  )
}

export function Login() {
  const [mode, setMode] = useState<Mode>('signin')
  const [pillRef, pill] = useSlidingPill<HTMLDivElement>()
  const [id, setId] = useState('')
  const [email, setEmail] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const go = (m: Mode) => { setMode(m); setError(null); setNote(null) }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError(null); setNote(null); setBusy(true)
    try {
      if (mode === 'signin') await store.signIn(id, password)
      else if (mode === 'signup') await store.signUp(email, username, password)
      else { await store.resetPassword(email); setNote(`If ${email} has an account, a reset link is on its way.`) }
    } catch (err) { setError((err as Error).message) }
    setBusy(false)
  }

  return (
    <Shell>
      {mode !== 'forgot' && (
        <div ref={pillRef} className="gb-tabs mb-5 grid grid-cols-2 gap-1 rounded-lg bg-panel p-1" role="tablist">
          <span aria-hidden className="gb-pill" style={pill} />
          {(['signin', 'signup'] as Mode[]).map(m => (
            <button key={m} role="tab" aria-selected={mode === m} onClick={() => go(m)}
              className={`rounded-md py-2 text-sm font-semibold ${mode === m ? 'text-ink' : 'text-muted'}`}>
              {m === 'signin' ? 'Sign in' : 'Create account'}
            </button>
          ))}
        </div>
      )}
      <form onSubmit={submit} className="flex flex-col gap-3">
        <ErrorNote error={error} />
        {note && <p className="rounded-lg border border-ok/40 bg-ok/10 px-3 py-2 text-sm text-ok" role="status">{note}</p>}
        {mode === 'signin' && (
          <label className="flex flex-col gap-1 text-sm text-muted">Username or email
            <input required value={id} onChange={e => setId(e.target.value)} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
          </label>
        )}
        {mode !== 'signin' && (
          <label className="flex flex-col gap-1 text-sm text-muted">Email
            <input type="email" required value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" inputMode="email" autoCapitalize="none" />
          </label>
        )}
        {mode === 'signup' && (
          <label className="flex flex-col gap-1 text-sm text-muted">Username
            <input required value={username} onChange={e => setUsername(e.target.value)} pattern="[a-zA-Z0-9_]{3,20}" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
            <span className="text-xs">3–20 letters, numbers or _. You'll sign in with this, and friends find you by it.</span>
          </label>
        )}
        {mode !== 'forgot' && <PasswordField value={password} onChange={setPassword} autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} />}
        <button className="btn-primary py-2.5" disabled={busy}>
          {busy ? 'One moment…' : mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create account' : 'Send reset link'}
        </button>
        {mode === 'signin' && <button type="button" className="self-center text-sm text-muted hover:text-ink" onClick={() => go('forgot')}>Forgot password?</button>}
        {mode === 'forgot' && <button type="button" className="self-center text-sm text-muted hover:text-ink" onClick={() => go('signin')}>Back to sign in</button>}
      </form>
      <p className="mt-8 text-center text-xs text-muted">You stay signed in on this device.</p>
    </Shell>
  )
}

export function SetNewPassword({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError(null)
    try { await store.updatePassword(password); setDone(true) } catch (err) { setError((err as Error).message) }
  }
  return (
    <Shell>
      {done ? (
        <div className="flex flex-col gap-3">
          <p className="rounded-lg border border-ok/40 bg-ok/10 px-3 py-2 text-sm text-ok">Password saved. You can now sign in with it on any device, including the Home Screen app.</p>
          <button className="btn-primary py-2.5" onClick={onDone}>Continue</button>
        </div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-3">
          <h2 className="text-xl font-bold">Set a new password</h2>
          <ErrorNote error={error} />
          <PasswordField value={password} onChange={setPassword} autoComplete="new-password" />
          <button className="btn-primary py-2.5">Save password</button>
        </form>
      )}
    </Shell>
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
      <p className="text-muted">You'll sign in with this. 3–20 letters, numbers or _.</p>
      <ErrorNote error={error} />
      <input value={name} onChange={e => setName(e.target.value)} pattern="[a-zA-Z0-9_]{3,20}" required autoFocus aria-label="Username" autoCapitalize="none" />
      <button className="btn-primary py-2.5">Save username</button>
    </form>
  )
}
