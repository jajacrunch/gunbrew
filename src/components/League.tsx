import { useEffect, useState } from 'react'
import { store, type League, type Profile } from '../data'
import type { LeagueGame } from '../data/store'
import { useLoad } from '../hooks/useLoad'
import { ErrorNote } from './Layout'
import { seasonOver, standings, syncLeagueWins } from '../lib/league'
import { localDate } from '../lib/prices'

const day = (d: string) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
const friendly = (m: string) => (/schema cache|does not exist|relation/i.test(m) ? 'Leagues need a database update first (0012_leagues.sql).' : m)

export function LeagueSection({ me, friends }: { me: Profile; friends: Profile[] }) {
  const leagues = useLoad(async () => store.listLeagues())
  const [making, setMaking] = useState(false)
  const { data, reload } = leagues
  useEffect(() => { if (data) void syncLeagueWins(store, me.id, data).then(a => { if (a) reload() }).catch(() => {}) }, [data, me.id, reload])

  return (
    <section aria-label="League" className="mt-5 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">League</h2>
        {data && !making && <button className="btn-ghost h-11" onClick={() => setMaking(true)}>New league</button>}
      </div>
      <ErrorNote error={leagues.error && friendly(leagues.error)} />
      {making && <NewLeague friends={friends} onDone={() => { setMaking(false); reload() }} onCancel={() => setMaking(false)} />}
      {data && !data.length && !making && <p className="text-sm text-muted">Start a season with your friends. A win is worth 3 points.</p>}
      {data?.map(l => <LeagueCard key={l.id} league={l} me={me} friends={friends} reload={reload} />)}
    </section>
  )
}

function NewLeague({ friends, onDone, onCancel }: { friends: Profile[]; onDone: () => void; onCancel: () => void }) {
  const [name, setName] = useState('')
  const [months, setMonths] = useState(3)
  const [picked, setPicked] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const create = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null)
    const end = new Date(); end.setMonth(end.getMonth() + months)
    try { await store.createLeague(name.trim(), picked, localDate(end)); onDone() } catch (err) { setError(friendly((err as Error).message)); setBusy(false) }
  }
  return (
    <form onSubmit={create} className="flex flex-col gap-3 rounded-2xl bg-panel p-4">
      <label className="flex flex-col gap-1.5 text-sm font-semibold">League name
        <input value={name} onChange={e => setName(e.target.value)} maxLength={40} required placeholder="e.g. Friday Nights" className="h-11 !bg-base" />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-semibold">Season length
        <select value={months} onChange={e => setMonths(Number(e.target.value))} className="h-11 !bg-base">
          {[1, 2, 3, 6].map(n => <option key={n} value={n}>{n} month{n > 1 ? 's' : ''}</option>)}
        </select>
      </label>
      <fieldset className="flex flex-col">
        <legend className="mb-1 text-sm font-semibold">Friends in it</legend>
        {friends.map(f => (
          <label key={f.id} className="flex min-h-11 items-center gap-3 text-sm">
            <input type="checkbox" checked={picked.includes(f.id)} onChange={e => setPicked(p => (e.target.checked ? [...p, f.id] : p.filter(x => x !== f.id)))} />
            {f.username}
          </label>
        ))}
        {!friends.length && <p className="text-sm text-muted">Add a friend first (follow each other).</p>}
      </fieldset>
      <ErrorNote error={error} />
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="btn-ghost h-11" onClick={onCancel}>Cancel</button>
        <button className="btn-primary h-11" disabled={busy || !name.trim() || !picked.length}>Create league</button>
      </div>
    </form>
  )
}

function LeagueCard({ league, me, friends, reload }: { league: League; me: Profile; friends: Profile[]; reload: () => void }) {
  const [open, setOpen] = useState<'record' | 'add' | null>(null)
  const [opp, setOpp] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const over = seasonOver(league)
  const rows = standings(league.members, league.games)
  const name = (id: string) => league.members.find(m => m.userId === id)?.username ?? 'Player'
  const others = league.members.filter(m => m.userId !== me.id)
  const addable = friends.filter(f => !league.members.some(m => m.userId === f.id))
  const recent = [...league.games].sort((a, b) => b.playedAt.localeCompare(a.playedAt)).slice(0, 5)

  const run = async (f: () => Promise<unknown>) => {
    setBusy(true); setError(null)
    try { await f(); setOpen(null); setOpp(''); reload() } catch (e) { setError(friendly((e as Error).message)) } finally { setBusy(false) }
  }
  // the loser records a manual game, so nobody can log wins for themselves
  const recordLoss = () => run(() => store.recordGame(league.id, opp, me.id, 'manual'))
  const canRemove = (g: LeagueGame) => league.owner === me.id || (g.source === 'manual' && g.loser === me.id)

  return (
    <article className="flex flex-col gap-3 rounded-2xl bg-panel p-4">
      <div>
        <b className="font-display text-lg">{league.name}</b>
        <p className="text-xs text-muted">{over ? `Season ended ${day(league.seasonEnd)}` : `${day(league.seasonStart)} to ${day(league.seasonEnd)}`}</p>
      </div>
      <table className="w-full text-sm tabular-nums">
        <thead className="text-xs text-muted">
          <tr><th className="py-1 text-left font-normal">Player</th>{['P', 'W', 'L', 'Pts', 'Win %'].map(h => <th key={h} className="w-9 py-1 text-right font-normal last:w-12">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.userId} className={`border-t border-line ${r.userId === me.id ? 'font-semibold' : ''}`}>
              <td className="max-w-0 py-2">
                <span className="block truncate">{r.username}</span>
                {r.leader && <span className="inline-block rounded-full bg-fin px-2 text-[10px] font-bold text-fin-ink">Champion</span>}
              </td>
              <td className="text-right">{r.p}</td><td className="text-right">{r.w}</td><td className="text-right">{r.l}</td>
              <td className="text-right font-bold text-fin">{r.points}</td><td className="text-right">{r.p ? `${r.pct}%` : '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {recent.length > 0 && (
        <div>
          <h3 className="text-xs text-muted">Recent games</h3>
          <ul className="divide-y divide-line text-sm">
            {recent.map(g => (
              <li key={g.id} className="flex items-center justify-between gap-3 py-1">
                <span className="min-w-0 truncate"><b>{name(g.winner)}</b> beat {name(g.loser)}</span>
                <span className="flex shrink-0 items-center gap-1 text-xs text-muted">{g.source === 'online' ? 'Online, ' : ''}{day(g.playedAt)}
                  {canRemove(g) && <button className="grid h-11 w-11 place-items-center rounded-lg text-muted hover:text-bad" disabled={busy} aria-label={`Remove ${name(g.winner)} beat ${name(g.loser)}`}
                    onClick={() => { if (confirm('Remove this game from the league?')) void run(() => store.deleteLeagueGame(g.id)) }}>✕</button>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <ErrorNote error={error} />
      {open === 'record' && (
        <div className="flex flex-col gap-2 rounded-xl bg-base p-3">
          <select aria-label="Opponent" value={opp} onChange={e => setOpp(e.target.value)} className="h-11">
            <option value="">Who beat you?</option>
            {others.map(m => <option key={m.userId} value={m.userId}>{m.username}</option>)}
          </select>
          <button className="btn-primary h-11" disabled={!opp || busy} onClick={recordLoss}>Record my loss</button>
          <p className="text-xs text-muted">The player who lost records the game, so results stay fair. Online games between league players are added for you.</p>
        </div>
      )}
      {open === 'add' && (
        <ul className="flex flex-col gap-2 rounded-xl bg-base p-3">
          {addable.map(f => <li key={f.id}><button className="btn-ghost h-11 w-full" disabled={busy} onClick={() => run(() => store.addLeagueMember(league.id, f.id))}>Add {f.username}</button></li>)}
        </ul>
      )}
      {!over && (
        <div className="flex gap-2">
          {others.length > 0 && <button className="btn-primary h-11 flex-1" aria-expanded={open === 'record'} onClick={() => setOpen(o => (o === 'record' ? null : 'record'))}>Record a loss</button>}
          {league.owner === me.id && addable.length > 0 && <button className="btn-ghost h-11" aria-expanded={open === 'add'} onClick={() => setOpen(o => (o === 'add' ? null : 'add'))}>Add friend</button>}
        </div>
      )}
    </article>
  )
}
