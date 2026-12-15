import { Suspense, useEffect, useState } from 'react'
import { NavLink, Outlet, Link } from 'react-router-dom'
import { store } from '../data'
import { PRICE_TAB_USERS } from '../config'
import { usePullToRefresh } from '../hooks/usePullToRefresh'

const TABS = [
  { to: '/decks', label: 'Decks', d: 'M4 6h12v14H4zM8 3h12v14' },
  { to: '/collection', label: 'Collection', d: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z' },
  { to: '/meta', label: 'Meta', d: 'M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4' },
  { to: '/log', label: 'Log', d: 'M5 4h14v16H5zM9 9h6M9 13h6M9 17h3' },
]
const PRICES_TAB = { to: '/prices', label: 'Prices', d: 'M3 12l9-9h8v8l-9 9zM15.5 8.5h.01' }

// the Prices tab is only for the accounts listed in config
function usePricesTab() {
  const [on, setOn] = useState(false)
  useEffect(() => { store.me().then(p => setOn(store.mode === 'local' || PRICE_TAB_USERS.includes(p?.username ?? ''))).catch(() => {}) }, [])
  return on
}

function Icon({ d }: { d: string }) {
  return <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round"><path d={d} /></svg>
}

export function Layout() {
  const prices = usePricesTab()
  const tabs = prices ? [...TABS, PRICES_TAB] : TABS
  const ptr = usePullToRefresh()
  return (
    <div className="mx-auto flex min-h-full max-w-5xl flex-col">
      {ptr.pull > 0 && (
        <div className="pointer-events-none fixed inset-x-0 z-30 flex justify-center" style={{ top: `calc(env(safe-area-inset-top) + ${ptr.pull}px)` }} aria-hidden>
          <span className={`rounded-full px-3 py-1.5 text-xs font-semibold shadow ${ptr.ready ? 'bg-fin text-fin-ink' : 'bg-raised text-ink'}`}>{ptr.ready ? 'Release to refresh' : 'Pull to refresh'}</span>
        </div>
      )}
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-base px-4 pb-3" style={{ paddingTop: 'calc(0.75rem + env(safe-area-inset-top))' }}>
        <Link to="/decks" className="flex items-center gap-2 font-display text-lg font-bold tracking-wider">
          <img src="/logo-96.png" alt="" className="h-8 w-8 rounded-lg" /> Gunbrew
        </Link>
        <nav className="flex items-center gap-1 text-sm">
          {store.mode === 'local' && <span className="chip" title="Saved in this browser only">Offline mode</span>}
          {store.mode === 'cloud' && <NavLink to="/friends" className={({ isActive }) => `btn ${isActive ? 'text-fin' : 'text-muted'}`}>Friends</NavLink>}
          <Avatar />
        </nav>
      </header>
      <main className="flex-1 px-4 pt-4" style={{ paddingBottom: 'calc(6rem + max(env(safe-area-inset-bottom), var(--overlay-bottom, 0px)))' }}>
        <Suspense fallback={null}><Outlet /></Suspense>
        <p className="mt-10 text-center text-xs text-muted">Card data from <a className="underline" href="https://deckodex.com/gundam" target="_blank" rel="noreferrer">Deckodex</a>. Gundam Card Game is a trademark of Bandai.</p>
      </main>
      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-panel" style={{ paddingBottom: 'max(env(safe-area-inset-bottom), var(--overlay-bottom, 0px))' }} aria-label="Main">
        <ul className="mx-auto grid max-w-5xl" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
          {tabs.map(t => (
            <li key={t.to}>
              <NavLink to={t.to} className={({ isActive }) => `flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-medium ${isActive ? 'text-fin' : 'text-muted hover:text-ink'}`}>
                <Icon d={t.d} />{t.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}

function Avatar() {
  const [name, setName] = useState('')
  useEffect(() => { store.me().then(p => setName(p?.username ?? '')).catch(() => {}) }, [])
  return (
    <NavLink to="/profile" aria-label="Your profile"
      className={({ isActive }) => `ml-1 grid h-9 w-9 place-items-center rounded-full font-display text-base font-bold uppercase ${isActive ? 'bg-fin text-fin-ink' : 'bg-raised text-ink'}`}>
      {store.mode === 'cloud' ? (name || '?')[0] : 'Me'.slice(0, 1)}
    </NavLink>
  )
}

export function PageTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <h1 className="text-2xl font-bold">{children}</h1>
      {action}
    </div>
  )
}

export function ErrorNote({ error }: { error: string | null }) {
  return error ? <p role="alert" className="mb-3 rounded-lg border border-bad/40 bg-bad/10 px-3 py-2 text-sm text-bad">{error}</p> : null
}
