import { useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useParams } from 'react-router-dom'
import { store, type Profile } from './data'
import { Layout } from './components/Layout'
import { Login, ChooseUsername, SetNewPassword } from './pages/Login'
import { Decks } from './pages/Decks'
import { Builder, BuilderEntry } from './pages/Builder'
import { Collection } from './pages/Collection'
import { Meta, MetaDeckPage } from './pages/Meta'
import { Log } from './pages/Log'
import { Friends, ProfilePage } from './pages/Friends'
import { SharedDeck } from './pages/SharedDeck'

// a fresh builder per deck so nothing leaks between decks
function KeyedBuilder() {
  const { id } = useParams()
  return <Builder key={id} />
}

export default function App() {
  const [me, setMe] = useState<Profile | null | undefined>(undefined)
  const [needsName, setNeedsName] = useState(false)
  const [recovering, setRecovering] = useState(false)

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

  if (me === undefined) return <div className="grid h-full place-items-center text-muted">Loading…</div>
  if (recovering) return <SetNewPassword onDone={() => setRecovering(false)} />

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/d/:slug" element={<SharedDeck />} />
        {!me ? (
          <Route path="*" element={<Login />} />
        ) : needsName ? (
          <Route path="*" element={<ChooseUsername onDone={() => setNeedsName(false)} />} />
        ) : (
          <Route element={<Layout />}>
            <Route path="/decks" element={<Decks />} />
            <Route path="/builder" element={<BuilderEntry />} />
            <Route path="/builder/:id" element={<KeyedBuilder />} />
            <Route path="/collection" element={<Collection />} />
            <Route path="/meta" element={<Meta />} />
            <Route path="/meta/:eventId/:rank" element={<MetaDeckPage />} />
            <Route path="/log" element={<Log />} />
            <Route path="/friends" element={<Friends me={me} />} />
            <Route path="/u/:username" element={<ProfilePage />} />
            <Route path="*" element={<Navigate to="/decks" replace />} />
          </Route>
        )}
      </Routes>
    </BrowserRouter>
  )
}
