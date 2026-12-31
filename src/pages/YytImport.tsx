import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { store } from '../data'
import { PageTitle } from '../components/Layout'
import { forgetYyt, useYyt } from '../hooks/useYyt'
import { parseYytHtml, yytBookmarklet } from '../lib/yuyutei'
import { PRICE_KEEPERS } from '../config'

const YYT = /^https:\/\/(www\.)?yuyu-tei\.jp$/
type SetResult = { set: string; status: 'loading' | 'ok' | 'empty' | 'error'; cards: number; note?: string }

export function YytImport() {
  const fromBookmark = typeof window !== 'undefined' && !!window.opener
  return fromBookmark ? <Importing /> : <Setup />
}

// opened by the bookmark: get each set page from the YUYU-TEI tab and save its prices
function Importing() {
  const [sets, setSets] = useState<string[]>([])
  const [results, setResults] = useState<SetResult[]>([])
  const [done, setDone] = useState(false)
  const [err, setErr] = useState('')
  const got = useRef(false)

  useEffect(() => {
    fetch('/sets.json').then(r => r.json()).then((list: { code: string; group: string }[]) =>
      setSets(list.filter(s => s.group !== 'other').map(s => s.code.toLowerCase())))
      .catch(() => setErr("Couldn't load the set list"))
  }, [])

  // tell the YUYU-TEI tab which sets to read (repeat until it starts)
  useEffect(() => {
    if (!sets.length) return
    setResults(sets.map(set => ({ set, status: 'loading', cards: 0 })))
    let tries = 0
    const send = () => { if (got.current || tries++ > 20) return; window.opener?.postMessage({ type: 'gunbrew-sets', sets }, 'https://yuyu-tei.jp') }
    send()
    const t = setInterval(send, 700)
    return () => clearInterval(t)
  }, [sets])

  useEffect(() => {
    const onMsg = async (e: MessageEvent) => {
      if (!YYT.test(e.origin) || typeof e.data !== 'object' || !e.data) return
      if (e.data.type === 'gunbrew-done') { setDone(true); forgetYyt(); return }
      if (e.data.type !== 'gunbrew-page') return
      got.current = true
      const { set, status, html } = e.data as { set: string; status: number; html: string }
      const upd = (r: Partial<SetResult>) => setResults(rs => rs.map(x => (x.set === set ? { ...x, ...r } : x)))
      if (status !== 200 || typeof html !== 'string') return upd({ status: 'error', note: status ? `YUYU-TEI said ${status}` : "Couldn't reach YUYU-TEI" })
      const parsed = parseYytHtml(html)
      if (parsed.size === 0) return upd({ status: 'empty', note: 'No cards on this page' })
      try {
        const n = await store.saveYyt([...parsed].map(([cardId, listings]) => ({ cardId, listings })))
        upd({ status: 'ok', cards: n })
      } catch (x) { upd({ status: 'error', note: x instanceof Error ? x.message : String(x) }) }
    }
    window.addEventListener('message', onMsg)
    return () => window.removeEventListener('message', onMsg)
  }, [])

  const saved = results.reduce((n, r) => n + r.cards, 0)
  const finished = done && results.every(r => r.status !== 'loading')
  return (
    <>
      <PageTitle>YUYU-TEI prices</PageTitle>
      {err && <p className="text-sm text-bad">{err}</p>}
      <div className="mb-4 rounded-2xl bg-panel p-4">
        <p className="font-display text-3xl font-bold tabular-nums">{saved.toLocaleString()} <span className="text-base font-semibold text-muted">cards saved</span></p>
        <p className="mt-1 text-sm text-muted">{finished ? 'Done. You can close this tab.' : got.current ? 'Reading YUYU-TEI… keep both tabs open.' : 'Waiting for the YUYU-TEI tab…'}</p>
        {store.mode === 'local' && <p className="mt-2 text-xs text-muted">Offline mode: saved on this device only.</p>}
      </div>
      <ul className="grid grid-cols-2 gap-1.5 text-sm sm:grid-cols-3">
        {results.map(r => (
          <li key={r.set} className="flex items-center justify-between rounded-lg bg-panel px-3 py-2">
            <span className="font-display font-semibold">{r.set.toUpperCase()}</span>
            <span className={r.status === 'ok' ? 'text-ok' : r.status === 'error' ? 'text-bad' : 'text-muted'} title={r.note}>
              {r.status === 'loading' ? '…' : r.status === 'ok' ? `${r.cards}` : r.status === 'empty' ? '—' : 'Failed'}
            </span>
          </li>
        ))}
      </ul>
      {results.some(r => r.status === 'error') && <p className="mt-3 text-xs text-muted">{results.find(r => r.status === 'error')?.note}</p>}
      {finished && <Link to="/collection" className="btn-primary mt-4 h-12 w-full">Back to Gunbrew</Link>}
    </>
  )
}

// how to add the bookmark
function Setup() {
  const { data } = useYyt()
  const [keeper, setKeeper] = useState<boolean | null>(null)
  useEffect(() => { store.me().then(m => setKeeper(store.mode === 'local' || PRICE_KEEPERS.includes(m?.username ?? ''))).catch(() => setKeeper(false)) }, [])
  const code = useMemo(() => yytBookmarklet(location.origin), [])
  const drag = useRef<HTMLAnchorElement>(null)
  const [copied, setCopied] = useState(false)
  // React won't render javascript: links, so set it directly
  useEffect(() => { drag.current?.setAttribute('href', code) }, [code])
  const copy = async () => { try { await navigator.clipboard.writeText(code); setCopied(true) } catch { setCopied(false) } }
  const updated = data?.updated ? new Date(data.updated) : null

  return (
    <>
      <PageTitle>YUYU-TEI prices</PageTitle>
      <section className="mb-4 rounded-2xl bg-panel p-4">
        <p className="font-display text-3xl font-bold tabular-nums">{(data?.byCard.size ?? 0).toLocaleString()} <span className="text-base font-semibold text-muted">cards with prices</span></p>
        <p className="mt-1 text-sm text-muted">{updated ? `Last updated ${updated.toLocaleDateString()} ${updated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'No prices yet'}</p>
        <p className="mt-2 text-sm text-[#c9d0e4]">Prices show on card pop-ups and fill in buy lists for everyone.</p>
      </section>

      {keeper === false && <p className="text-sm text-muted">Prices are kept up to date for everyone. For today's price, tap <b>Live price</b> on any card.</p>}
      {keeper && <>
      <h2 className="mb-2 font-semibold">Update prices</h2>
      <p className="mb-3 text-sm text-muted">YUYU-TEI blocks servers, so your browser reads their pages. One tap on the bookmark gets every set.</p>

      <ol className="mb-5 flex flex-col gap-3 text-sm">
        <li className="rounded-xl bg-panel p-3"><b>1. Copy the bookmark</b>
          <button className="btn-primary mt-2 h-11 w-full" onClick={copy}>{copied ? 'Copied' : 'Copy bookmark code'}</button>
        </li>
        <li className="rounded-xl bg-panel p-3"><b>2. Make the bookmark (once)</b>
          <p className="mt-1 text-[#c9d0e4]"><b>iPhone Safari:</b> open any page, tap Share → Add Bookmark, name it <i>Send to Gunbrew</i>. Then Bookmarks → Edit → tap it → replace the address with the copied code → Done.</p>
          <p className="mt-2 text-[#c9d0e4]"><b>Computer:</b> drag this to your bookmarks bar: <a ref={drag} className="ml-1 rounded-md bg-fin px-2 py-1 font-semibold text-fin-ink" onClick={e => e.preventDefault()}>Send to Gunbrew</a></p>
        </li>
        <li className="rounded-xl bg-panel p-3"><b>3. Use it</b>
          <p className="mt-1 text-[#c9d0e4]">Open <a className="text-fin underline" href="https://yuyu-tei.jp/sell/gcg/s/gd01" target="_blank" rel="noreferrer">yuyu-tei.jp</a> and tap the bookmark. A Gunbrew tab opens and saves every set (about a minute). Keep both tabs open until it says Done.</p>
          <p className="mt-2 text-xs text-muted">If you use Gunbrew from your Home Screen, Safari may ask you to sign in the first time.</p>
        </li>
      </ol>
      <p className="text-xs text-muted">Easiest on a computer: drag the button once, then it's one click each time.</p>
      </>}
    </>
  )
}
