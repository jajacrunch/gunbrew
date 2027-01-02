import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { store, type Profile } from '../data'
import { useLoad } from '../hooks/useLoad'
import { ErrorNote, PageTitle } from '../components/Layout'
import { DeckCard } from './Decks'
import { LeagueSection } from '../components/League'

function PersonRow({ p, label, action }: { p: Profile; label?: string; action?: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3 py-2">
      <span className="grid h-9 w-9 place-items-center rounded-full bg-raised font-display font-bold uppercase">{p.username[0]}</span>
      <Link to={`/u/${p.username}`} className="flex-1 truncate font-medium hover:text-fin">{p.username}</Link>
      {label && <span className="text-xs text-muted">{label}</span>}
      {action}
    </li>
  )
}

export function Friends({ me }: { me: Profile }) {
  const social = useLoad(() => store.social())
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)

  if (store.mode === 'local') return (
    <>
      <PageTitle>Friends</PageTitle>
      <p className="py-8 text-sm text-muted">Friends need the online version with accounts. In offline mode your decks are saved in this browser only.</p>
    </>
  )

  const follow = async (e: React.FormEvent) => {
    e.preventDefault(); setError(null); setMsg(null)
    try {
      const p = await store.findProfile(name)
      if (!p) { setError(`No player called "${name}"`); return }
      if (p.id === me.id) { setError("That's you"); return }
      await store.follow(p.id); setName(''); setMsg(`Following ${p.username}`); social.reload()
    } catch (err) { setError((err as Error).message.includes('duplicate') ? 'You already follow them' : (err as Error).message) }
  }
  const unfollow = async (p: Profile) => { await store.unfollow(p.id).catch(e => setError(e.message)); social.reload() }
  const followBack = async (p: Profile) => { await store.follow(p.id).catch(e => setError(e.message)); social.reload() }

  const s = social.data
  const friendIds = new Set(s?.friends.map(f => f.id))
  return (
    <>
      <PageTitle>Friends</PageTitle>
      <div className="mb-3 flex items-start justify-between gap-3">
        <p className="text-sm text-muted">You're <b className="text-ink">{me.username}</b>. When you follow each other you become friends and can see each other's Friends decks.</p>
        <button className="btn-ghost shrink-0 text-xs" onClick={() => { if (confirm('Sign out of Gunbrew on this device?')) store.signOut() }}>Sign out</button>
      </div>
      <form onSubmit={follow} className="mb-2 flex gap-2">
        <input value={name} onChange={e => setName(e.target.value)} placeholder="Username" className="min-w-0 flex-1" aria-label="Username to follow" required />
        <button className="btn-primary">Follow</button>
      </form>
      <ErrorNote error={error ?? social.error} />
      {msg && <p className="mb-2 text-sm text-ok" role="status">{msg}</p>}
      {s && <LeagueSection me={me} friends={s.friends} />}
      {s && (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <section className="border-t border-line pt-2">
            <h2 className="pt-1 text-sm text-muted">Friends ({s.friends.length})</h2>
            <ul className="divide-y divide-line">{s.friends.map(p => <PersonRow key={p.id} p={p} />)}</ul>
            {!s.friends.length && <p className="py-2 text-sm text-muted">No friends yet.</p>}
          </section>
          <section className="border-t border-line pt-2">
            <h2 className="pt-1 text-sm text-muted">Following ({s.following.length})</h2>
            <ul className="divide-y divide-line">
              {s.following.map(p => <PersonRow key={p.id} p={p} label={friendIds.has(p.id) ? 'Friend' : 'Waiting'} action={<button className="btn-danger px-2 py-1 text-xs" onClick={() => unfollow(p)}>Unfollow</button>} />)}
            </ul>
          </section>
          <section className="border-t border-line pt-2 md:col-span-2">
            <h2 className="pt-1 text-sm text-muted">Followers ({s.followers.length})</h2>
            <ul className="divide-y divide-line">
              {s.followers.map(p => <PersonRow key={p.id} p={p} action={friendIds.has(p.id) ? undefined : <button className="btn-ghost px-2 py-1 text-xs" onClick={() => followBack(p)}>Follow back</button>} />)}
            </ul>
          </section>
        </div>
      )}
    </>
  )
}

export function ProfilePage() {
  const { username = '' } = useParams()
  const { data, error } = useLoad(async () => {
    const p = await store.findProfile(username)
    return { p, decks: p ? await store.listDecks(p.id) : [] }
  }, [username])
  if (error) return <ErrorNote error={error} />
  if (data === null) return <p className="text-muted">Loading…</p>
  if (!data.p) return <p className="text-muted">No player called "{username}".</p>
  return (
    <>
      <Link to="/friends" className="text-sm text-muted hover:text-ink">← Friends</Link>
      <PageTitle>{data.p.username}</PageTitle>
      {data.decks.length === 0
        ? <p className="py-8 text-sm text-muted">No decks you can see. Players choose who sees each deck.</p>
        : <ul className="grid gap-2.5 sm:grid-cols-2">{data.decks.map(d => <DeckCard key={d.id} deck={d} to={`/d/${d.shareSlug}`} />)}</ul>}
    </>
  )
}
