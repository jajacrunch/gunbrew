import { useState } from 'react'
import type { Card, DeckEntry } from '../lib/types'
import { importLink } from '../lib/deckCode'
import { DeckImage } from './DeckImage'
import { QrView } from './QrView'
import { EXPORT_FORMATS, exportDeck, telegramUrl, whatsappUrl } from '../lib/exportFormats'

interface Props { name: string; entries: DeckEntry[]; cards: Map<string, Card>; shareLink?: string | null }

export function ExportPanel({ name, entries, cards, shareLink }: Props) {
  const [fmt, setFmt] = useState(() => { try { return localStorage.getItem('gcg:exportFormat') ?? 'exburst' } catch { return 'exburst' } })
  const [msg, setMsg] = useState<string | null>(null)
  const [qr, setQr] = useState(false)
  const format = EXPORT_FORMATS.find(f => f.id === fmt) ?? EXPORT_FORMATS[0]
  const text = exportDeck(format.id, { name, entries }, cards)
  const message = `${name}\n\n${exportDeck('text', { name, entries }, cards)}${shareLink ? `\n\n${shareLink}` : ''}`

  const pick = (id: string) => { setFmt(id); setMsg(null); try { localStorage.setItem('gcg:exportFormat', id) } catch { /* ignore */ } }
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setMsg(`Copied in ${format.label} format`) }
    catch { setMsg('Copy blocked by the browser. Select the text and copy it.') }
  }
  const download = () => {
    const type = format.ext === 'json' ? 'application/json' : format.ext === 'csv' ? 'text/csv' : 'text/plain'
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }))
    a.download = `${name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'deck'}.${format.ext}`
    a.click()
    URL.revokeObjectURL(a.href)
  }
  const shareNative = async () => {
    try { await navigator.share({ title: name, text: message }) } catch { /* cancelled */ }
  }

  return (
    <section className="flex flex-col gap-3" aria-label="Export deck">
      <button className="btn-primary min-h-11 self-start" onClick={() => setQr(true)}>Show QR code</button>
      {qr && <QrView name={name} link={importLink(location.origin, name, entries)} onClose={() => setQr(false)} />}
      <DeckImage name={name} entries={entries} cards={cards} />
      <div>
        <p className="mb-1.5 text-xs text-muted">Format</p>
        <div className="flex flex-wrap gap-1.5">
          {EXPORT_FORMATS.map(f => <button key={f.id} className="chip" aria-pressed={f.id === format.id} onClick={() => pick(f.id)}>{f.label}</button>)}
        </div>
        <p className="mt-2 text-xs text-muted">{format.hint}</p>
      </div>
      <textarea readOnly value={text} rows={8} className="font-mono text-xs" aria-label="Exported deck list" onFocus={e => e.currentTarget.select()} />
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary" onClick={copy}>Copy</button>
        <button className="btn-ghost" onClick={download}>Download .{format.ext}</button>
      </div>
      <div>
        <p className="mb-1.5 text-xs text-muted">Send the full list{shareLink ? ' and link' : ''}</p>
        <div className="flex flex-wrap gap-2">
          <a className="btn-ghost" href={whatsappUrl(message)} target="_blank" rel="noreferrer">WhatsApp</a>
          <a className="btn-ghost" href={telegramUrl(message.replace(shareLink ? `\n\n${shareLink}` : '', ''), shareLink ?? undefined)} target="_blank" rel="noreferrer">Telegram</a>
          {typeof navigator !== 'undefined' && 'share' in navigator && <button className="btn-ghost" onClick={shareNative}>More apps</button>}
        </div>
      </div>
      {msg && <p className="text-sm text-ok" role="status">{msg}</p>}
    </section>
  )
}
