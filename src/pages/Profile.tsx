import { useState } from 'react'
import { Link } from 'react-router-dom'
import { store, type Profile } from '../data'
import { useLoad } from '../hooks/useLoad'
import { useFx } from '../hooks/useFx'
import { CURRENCIES, formatConverted, type Currency } from '../lib/currency'
import { useCards } from '../hooks/useCards'
import { collectionValue, milestones, profileStats, setCompletion } from '../lib/profileStats'
import { ErrorNote, PageTitle } from '../components/Layout'
import { openTutorial } from '../components/Tutorial'

function Tile({ label, value, sub, wide }: { label: string; value: React.ReactNode; sub?: React.ReactNode; wide?: boolean }) {
  return (
    <div className={`flex min-w-0 flex-col justify-between gap-0.5 rounded-xl bg-panel p-3 ${wide ? 'col-span-2' : ''}`}>
      <span className="text-xs text-muted">{label}</span>
      <span className="truncate font-display text-2xl font-bold tabular-nums">{value}</span>
      {sub && <span className="truncate text-xs text-muted">{sub}</span>}
    </div>
  )
}

const DOT: Record<string, string> = { blue: 'bg-c-blue', green: 'bg-c-green', red: 'bg-c-red', white: 'bg-c-white', purple: 'bg-c-purple' }

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="flex items-center justify-between gap-3 border-t border-line py-3"><span className="text-sm">{label}</span>{children}</div>
}

export function ProfilePageSelf({ me }: { me: Profile }) {
  const { data, error } = useLoad(async () => {
    const [decks, col, battles, prices] = await Promise.all([store.listDecks(), store.getCollection(), store.listBattles(), store.listPrices().catch(() => [])])
    return { ...profileStats(decks, col, battles), col, value: collectionValue(col, prices) }
  })
  const cards = useCards()
  const done = data && cards?.size ? setCompletion(cards, data.col) : null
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
        <>
          <section aria-label="Stats" className="mb-6">
            <h2 className="mb-3 text-lg font-semibold">Stats</h2>
            <div className="grid grid-cols-2 gap-2">
              <Tile label="Games played" value={data.matches} sub={`${data.w} won · ${data.l} lost${data.d ? ` · ${data.d} drawn` : ''}`} />
              <Tile label="Win rate" value={data.w + data.l ? `${data.pct}%` : '–'} sub={data.bestStreak > 1 ? `Best streak ${data.bestStreak}` : undefined} />
              <Tile wide label="Favourite deck" value={data.mostPlayed?.name ?? '–'} sub={data.mostPlayed ? `${data.mostPlayed.games} games` : 'Play a game to find out'} />
              <Tile wide label="Best matchup" sub={data.bestMatchup ? `${data.bestMatchup.pct}% over ${data.bestMatchup.games} games` : 'Needs 3 games against the same colours'}
                value={data.bestMatchup ? <span className="flex items-center gap-2 text-xl capitalize">{data.bestMatchup.colours.map(c => <span key={c} className="flex items-center gap-1.5"><span className={`h-3 w-3 rounded-full ${DOT[c] ?? 'bg-muted'}`} />{c}</span>)}</span> : '–'} />
              {data.bestDeck && <Tile label="Best deck" value={`${data.bestDeck.pct}%`} sub={data.bestDeck.name} />}
              {data.favouriteEvent && <Tile label="Favourite event" value={data.favouriteEvent.games} sub={data.favouriteEvent.name} />}
              <Tile label="Cards owned" value={data.cardsOwned} sub={`${data.uniqueOwned} different`} />
              <Tile label="Decks" value={data.decksBuilt} sub={`${data.decksWanted} want to build`} />
              {data.value.priced > 0 && (
                <Tile wide label="Collection value"
                  value={fx.currency !== 'none' && fx.rates ? formatConverted(data.value.yen, fx.currency, fx.rates) : `¥${data.value.yen.toLocaleString('en')}`}
                  sub={`Priced: ${data.value.priced} of ${data.value.total} different cards`} />
              )}
            </div>
          </section>

          {done && (
            <section aria-label="Set completion" className="mb-6 rounded-xl bg-panel p-3">
              <div className="flex items-baseline justify-between"><h2 className="text-lg font-semibold">Set completion</h2><b className="font-display text-xl text-fin">{done.pct}%</b></div>
              <p className="text-xs text-muted">{done.have} of {done.of} cards</p>
              <ul className="mt-2 flex flex-col gap-2">
                {done.sets.map(s => (
                  <li key={s.code} className="text-xs">
                    <div className="flex justify-between"><span>{s.code}</span><span className="tabular-nums text-muted">{s.have}/{s.of} · {s.pct}%</span></div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded bg-line"><div className="h-full bg-fin" style={{ width: `${s.pct}%` }} /></div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section aria-label="Badges" className="mb-8">
            <h2 className="mb-3 text-lg font-semibold">Badges</h2>
            <ul className="grid grid-cols-3 gap-2">
              {milestones(data).map(b => (
                <li key={b.label} className={`flex min-h-20 flex-col items-center justify-center gap-1 rounded-xl border p-2 text-center ${b.done ? 'border-fin bg-fin/10' : 'border-line text-muted'}`}>
                  <svg viewBox="0 0 24 24" className={`h-6 w-6 ${b.done ? 'text-fin' : 'text-line'}`} fill="currentColor" aria-hidden><path d="m12 2 2.9 6.3 6.9.7-5.2 4.6 1.5 6.8L12 16.9l-6.1 3.5 1.5-6.8L2.2 9l6.9-.7z" /></svg>
                  <span className="text-xs font-semibold">{b.label}</span>
                  <span className="text-[10px] text-muted">{b.done ? 'Earned' : `${b.have} / ${b.need}`}</span>
                </li>
              ))}
            </ul>
          </section>
        </>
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
