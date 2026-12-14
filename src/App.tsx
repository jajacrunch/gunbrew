import { lazy, Suspense, useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useParams, useSearchParams } from 'react-router-dom'
import { store, type Profile } from './data'
import { Layout } from './components/Layout'
import { PRICE_TAB_USERS } from './config'
import { hideSplash } from './lib/splash'
import { loadCards } from './hooks/useCards'
import { Login, ChooseUsername, SetNewPassword } from './pages/Login'
import { Decks } from './pages/Decks'

// other pages load in the background after the first screen is up
const pages = {
  builder: () => import('./pages/Builder'), collection: () => import('./pages/Collection'), meta: () => import('./pages/Meta'),
  log: () => import('./pages/Log'), friends: () => import('./pages/Friends'), shared: () => import('./pages/SharedDeck'),
  profile: () => import('./pages/Profile'), prices: () => import('./pages/Prices'), tour: () => import('./components/Tutorial'),
}
const Builder = lazy(() => pages.builder().then(m => ({ default: m.Builder })))
const Collection = lazy(() => pages.collection().then(m => ({ default: m.Collection })))
const Meta = lazy(() => pages.meta().then(m => ({ default: m.Meta })))
const MetaDeckPage = lazy(() => pages.meta().then(m => ({ default: m.MetaDeckPage })))
const Log = lazy(() => pages.log().then(m => ({ default: m.Log })))
const Friends = lazy(() => pages.friends().then(m => ({ default: m.Friends })))
const ProfilePage = lazy(() => pages.friends().then(m => ({ default: m.ProfilePage })))
const SharedDeck = lazy(() => pages.shared().then(m => ({ default: m.SharedDeck })))
const ProfilePageSelf = lazy(() => pages.profile().then(m => ({ default: m.ProfilePageSelf })))
const Prices = lazy(() => pages.prices().then(m => ({ default: m.Prices })))
const Tutorial = lazy(() => pages.tour().then(m => ({ default: m.Tutorial })))
const preloadPages = () => { for (const load of Object.values(pages)) load().catch(() => {}) }

// a fresh deck page per deck so nothing leaks between decks
function KeyedBuilder() {
  const { id } = useParams()
  const [params] = useSearchParams()
  return <Builder key={`${id}-${params.get('list') ?? ''}`} />
}
function OldBuilderLink() {
  const { id } = useParams()
  return <Navigate to={id === 'new' ? '/decks/new' : `/decks/${id}`} replace />
}

export default function App() {
  const [me, setMe] = useState<Profile | null | undefined>(undefined)
  const [needsName, setNeedsName] = useState(false)
  const [recovering, setRecovering] = useState(false)

  // hide the loading screen once we know who's signed in and the cards are loaded
  useEffect(() => {
    if (me === undefined) return
    if (!me) { hideSplash(); return }
    loadCards().then(hideSplash, hideSplash)
    setTimeout(preloadPages, 300)
  }, [me])

  useEffect(() => {
    const refresh = async () => {
      const p = await store.me().catch(() => null)
      setNeedsName(p ? await store.needsUsername().catch(() => false) : false)
      setMe(p)
    }
    refresh()
    return store.onAuthChange(event => {
      if (event === 'PASSWORD_RECOVERY') setRecovering(true)
      refresh()
    })
  }, [])

  if (me === undefined) return null // the loading screen from index.html is still showing
  if (recovering) return <SetNewPassword onDone={() => setRecovering(false)} />

  return (
    <BrowserRouter>
      <Suspense fallback={null}><Tutorial auto={!!me && !needsName} /></Suspense>
      <Suspense fallback={null}>
      <Routes>
        <Route path="/d/:slug" element={<SharedDeck />} />
        {!me ? (
          <Route path="*" element={<Login />} />
        ) : needsName ? (
          <Route path="*" element={<ChooseUsername onDone={() => setNeedsName(false)} />} />
        ) : (
          <>
          <Route path="/decks/:id" element={<KeyedBuilder />} />
          <Route element={<Layout />}>
            <Route path="/decks" element={<Decks />} />
            <Route path="/builder" element={<Navigate to="/decks" replace />} />
            <Route path="/builder/:id" element={<OldBuilderLink />} />
            <Route path="/collection" element={<Collection />} />
            <Route path="/meta" element={<Meta />} />
            <Route path="/meta/:eventId/:rank" element={<MetaDeckPage />} />
            <Route path="/log" element={<Log />} />
            <Route path="/prices" element={PRICE_TAB_USERS.includes(me.username) || store.mode === 'local' ? <Prices /> : <Navigate to="/decks" replace />} />
            <Route path="/friends" element={<Friends me={me} />} />
            <Route path="/profile" element={<ProfilePageSelf me={me} />} />
            <Route path="/u/:username" element={<ProfilePage />} />
            <Route path="*" element={<Navigate to="/decks" replace />} />
          </Route>
          </>
        )}
      </Routes>
      </Suspense>
    </BrowserRouter>
  )
}
