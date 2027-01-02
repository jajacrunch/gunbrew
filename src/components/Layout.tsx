import { lazy, Suspense, useEffect, useState } from 'react'
import { NavLink, Outlet, Link, useLocation } from 'react-router-dom'
import { useSlidingPill } from '../hooks/useSlidingPill'
import { store } from '../data'
import { usePullToRefresh } from '../hooks/usePullToRefresh'

const TABS = [
  { to: '/decks', label: 'Decks', d: 'M4 6h12v14H4zM8 3h12v14' },
  { to: '/collection', label: 'Collection', d: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z' },
  { to: '/battle', label: 'Battle', d: 'M14.5 17.5 20.5 11.5 17.5 8.5 11.5 14.5M3 21l4-1 9.5-9.5-3-3L4 17z' },
  { to: '/meta', label: 'Meta', d: 'M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4' },
  { to: '/log', label: 'Log', d: 'M5 4h14v16H5zM9 9h6M9 13h6M9 17h3' },
]

const SettingsSheet = lazy(() => import('./SettingsSheet').then(m => ({ default: m.SettingsSheet })))

function Icon({ d }: { d: string }) {
  return <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round"><path d={d} /></svg>
}

export function Layout() {
  const tabs = TABS
  const ptr = usePullToRefresh()
  const [settings, setSettings] = useState(false)
  const { pathname } = useLocation()
  const [navRef, bar] = useSlidingPill<HTMLUListElement>()
  return (
    <div className="mx-auto flex min-h-full max-w-5xl flex-col">
      {ptr.pull > 0 && (
        <div className="pointer-events-none fixed inset-x-0 z-30 flex justify-center" style={{ top: `calc(env(safe-area-inset-top) + ${ptr.pull}px)` }} aria-hidden>
          <span className={`rounded-full px-3 py-1.5 text-xs font-semibold shadow ${ptr.ready ? 'bg-fin text-fin-ink' : 'bg-raised text-ink'}`}>{ptr.ready ? 'Release to refresh' : 'Pull to refresh'}</span>
        </div>
      )}
      <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-line bg-base px-4 pb-3" style={{ paddingTop: 'calc(0.75rem + env(safe-area-inset-top))' }}>
        <Link to="/decks" className="flex shrink-0 items-center gap-2 font-display text-lg font-bold tracking-wider">
          <img src="/logo-96.png" alt="" className="h-8 w-8 rounded-lg" /> <span className="gb-wordmark">Gunbrew</span>
        </Link>
        <nav className="flex items-center gap-1 text-sm">
          {store.mode === 'local' && <span className="chip" title="Saved in this browser only">Offline</span>}
          {store.mode === 'cloud' && <NavLink to="/friends" className={({ isActive }) => `btn px-2 ${isActive ? 'text-fin' : 'text-muted'}`}>Friends</NavLink>}
          <button className="grid h-[44px] w-[44px] shrink-0 place-items-center rounded-full text-muted hover:text-ink" onClick={() => setSettings(true)} aria-label="Settings">
            <Icon d="M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4" />
          </button>
          <Avatar />
        </nav>
      </header>
      {settings && <Suspense fallback={null}><SettingsSheet onClose={() => setSettings(false)} /></Suspense>}
      <main className="flex-1 px-4 pt-4" style={{ paddingBottom: 'calc(6rem + max(env(safe-area-inset-bottom), var(--overlay-bottom, 0px)))' }}>
        <Suspense fallback={null}><div key={pathname} className="gb-page"><Outlet /></div></Suspense>
        <p className="mt-10 text-center text-xs text-muted">Card data from <a className="underline" href="https://deckodex.com/gundam" target="_blank" rel="noreferrer">Deckodex</a>. Gundam Card Game is a trademark of Bandai.</p>
      </main>
      <nav className="gb-nav fixed inset-x-0 bottom-0 z-20 border-t border-line bg-panel" style={{ paddingBottom: 'max(env(safe-area-inset-bottom), var(--overlay-bottom, 0px))' }} aria-label="Main">
        <ul ref={navRef} className="relative mx-auto grid max-w-5xl" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
          <span aria-hidden className="gb-navbar" style={bar} />
          {tabs.map(t => (
            <li key={t.to}>
              <NavLink to={t.to} className={({ isActive }) => `flex flex-col items-center gap-0.5 py-2.5 text-[0.6875rem] font-medium ${isActive ? 'text-fin' : 'text-muted hover:text-ink'}`}>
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
      className={({ isActive }) => `grid h-[44px] w-[44px] shrink-0 place-items-center rounded-full font-display text-base font-bold uppercase ${isActive ? 'bg-fin text-fin-ink' : 'bg-raised text-ink'}`}>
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
