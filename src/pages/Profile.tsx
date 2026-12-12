import { useState } from 'react'
import { Link } from 'react-router-dom'
import { store, type Profile } from '../data'
import { useLoad } from '../hooks/useLoad'
import { useFx } from '../hooks/useFx'
import { CURRENCIES, type Currency } from '../lib/currency'
import { profileStats } from '../lib/profileStats'
import { ErrorNote, PageTitle } from '../components/Layout'
import { openTutorial } from '../components/Tutorial'

function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: string }) {
  return (
    <div className="flex flex-col">
      <span className="font-display text-2xl font-bold tabular-nums">{value}</span>
      <span className="text-xs text-muted">{label}{sub ? <span className="block">{sub}</span> : null}</span>
    </div>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="flex items-center justify-between gap-3 border-t border-line py-3"><span className="text-sm">{label}</span>{children}</div>
}

export function ProfilePageSelf({ me }: { me: Profile }) {
  const { data, error } = useLoad(async () => {
    const [decks, col, battles] = await Promise.all([store.listDecks(), store.getCollection(), store.listBattles()])
    return profileStats(decks, col, battles)
  })
  const fx = useFx()
  const [pw, setPw] = useState('')
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const cloud = store.mode === 'cloud'

  const changePw = async (e: React.FormEvent) => {
    e.preventDefault(); setPwMsg(null)
    try { await store.updatePassword(pw); setPw(''); setPwMsg({ ok: true, text: 'Password changed' }) }
    catch (err) { setPwMsg({ ok: false, text: (err as Error).message }) }
  }

  return (
    <>
      <div className="mb-6 flex items-center gap-4">
        <span className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-fin font-display text-3xl font-bold uppercase text-fin-ink">{(me.username || '?')[0]}</span>
        <div className="min-w-0">
          <PageTitle>{cloud ? me.username : 'Offline mode'}</PageTitle>
          <p className="-mt-3 text-sm text-muted">
            {me.createdAt ? `Joined ${new Date(me.createdAt).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}` : 'Saved in this browser only'}
          </p>
        </div>
      </div>
      <ErrorNote error={error} />

      {data && (
        <section className="mb-8">
          <h2 className="mb-3 text-lg font-semibold">Stats</h2>
          <div className="grid grid-cols-3 gap-x-4 gap-y-5">
            <Stat label="My decks" value={data.decksBuilt} />
            <Stat label="Want to build" value={data.decksWanted} />
            <Stat label="Cards owned" value={data.cardsOwned} sub={`${data.uniqueOwned} different`} />
            <Stat label="Matches" value={data.matches} />
            <Stat label="Record" value={<span>{data.w}-{data.l}{data.d ? `-${data.d}` : ''}</span>} />
            <Stat label="Win rate" value={data.matches ? `${data.pct}%` : '–'} />
          </div>
          {data.matches > 0 && (
            <dl className="mt-5 flex flex-col text-sm">
              {data.mostPlayed && <div className="flex justify-between border-t border-line py-2"><dt className="text-muted">Most played deck</dt><dd>{data.mostPlayed.name} <span className="text-muted">({data.mostPlayed.games})</span></dd></div>}
              {data.bestDeck && <div className="flex justify-between border-t border-line py-2"><dt className="text-muted">Best deck</dt><dd>{data.bestDeck.name} <span className="text-ok">{data.bestDeck.pct}%</span></dd></div>}
              {data.favouriteEvent && <div className="flex justify-between border-t border-line py-2"><dt className="text-muted">Favourite event</dt><dd>{data.favouriteEvent.name} <span className="text-muted">({data.favouriteEvent.games})</span></dd></div>}
            </dl>
          )}
        </section>
      )}

      <section>
        <h2 className="mb-1 text-lg font-semibold">Settings</h2>
        <Row label="Show prices in">
          <select value={fx.currency} onChange={e => fx.setCurrency(e.target.value as Currency | 'none')} aria-label="Currency" className="py-1 text-sm">
            <option value="none">Yen only</option>{CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </Row>
        <Row label="How to use Gunbrew"><button className="btn-ghost" onClick={openTutorial}>Show the tour</button></Row>
        {cloud && <Row label="Friends"><Link to="/friends" className="btn-ghost">Open</Link></Row>}
        {cloud && (
          <form onSubmit={changePw} className="flex flex-col gap-2 border-t border-line py-3">
            <label className="text-sm" htmlFor="newpw">Change password</label>
            <div className="flex gap-2">
              <input id="newpw" type="password" minLength={6} required value={pw} onChange={e => setPw(e.target.value)} autoComplete="new-password" placeholder="New password" className="min-w-0 flex-1" />
              <button className="btn-ghost">Save</button>
            </div>
            {pwMsg && <p className={`text-sm ${pwMsg.ok ? 'text-ok' : 'text-bad'}`} role="status">{pwMsg.text}</p>}
          </form>
        )}
        {cloud && <Row label="Sign out of this device"><button className="btn-danger" onClick={() => { if (confirm('Sign out of Gunbrew on this device?')) store.signOut() }}>Sign out</button></Row>}
      </section>
    </>
  )
}
