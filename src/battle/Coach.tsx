// The speech bubble for the guided game.
export function CoachBubble({ title, text, onOk, onSkip }: { title: string; text: string; onOk: () => void; onSkip?: () => void }) {
  return (
    <aside role="status" aria-label="Coach" className="gb-rise fixed inset-x-3 z-[38] mx-auto max-w-sm rounded-2xl border-2 border-fin bg-panel p-3 text-left text-ink shadow-[0_14px_40px_#000c]" style={{ top: 'calc(3.75rem + env(safe-area-inset-top))' }}>
      <b className="font-display text-base text-fin">{title}</b>
      <p className="mt-1 text-sm leading-snug">{text}</p>
      <div className="mt-2 flex items-center justify-between">
        {onSkip ? <button className="h-11 px-2 text-sm text-muted underline" onClick={onSkip}>Skip tutorial</button> : <span />}
        <button className="btn-primary h-11 px-5" onClick={onOk}>Got it</button>
      </div>
    </aside>
  )
}
