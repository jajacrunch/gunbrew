import { useState } from 'react'
import { store } from '../data'
import { ErrorNote } from '../components/Layout'

export function Login() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError(null)
    try { await store.signIn(email); setSent(true) } catch (err) { setError((err as Error).message) }
  }
  return (
    <div className="mx-auto flex min-h-full max-w-sm flex-col justify-center px-6 py-12">
      <img src="/logo-96.png" alt="" className="mb-5 h-16 w-16 rounded-2xl" />
      <h1 className="text-3xl font-bold">Gunbrew</h1>
      <p className="mb-8 mt-1 text-muted">Brew Gundam Card Game decks, track your cards and log your shop battles.</p>
      {sent ? (
        <p className="panel p-4">Check <b>{email}</b> for a sign-in link. Open it on this device.</p>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-3">
          <ErrorNote error={error} />
          <label className="text-sm text-muted" htmlFor="email">Email</label>
          <input id="email" type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" />
          <button className="btn-primary py-2.5">Email me a sign-in link</button>
        </form>
      )}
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
      <input value={name} onChange={e => setName(e.target.value)} pattern="[a-zA-Z0-9_]{3,20}" required autoFocus aria-label="Username" />
      <button className="btn-primary py-2.5">Save username</button>
    </form>
  )
}
