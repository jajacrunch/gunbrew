// Segmented deck gauge: one tick per card slot.
export function Gauge({ label, value, max }: { label: string; value: number; max: number }) {
  const over = value > max
  const full = value === max
  return (
    <div className="min-w-0 flex-1">
      <div className="mb-1 flex items-baseline justify-between">
        <span className="text-xs text-muted">{label}</span>
        <span className={`font-display text-lg font-bold tabular-nums ${over ? 'text-bad' : full ? 'text-ok' : 'text-ink'}`}>
          {value}<span className="text-sm text-muted">/{max}</span>
        </span>
      </div>
      <div className="flex gap-[2px]" role="meter" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={max}>
        {Array.from({ length: max }, (_, i) => (
          <span key={i} className={`h-2.5 flex-1 rounded-[1px] ${i < value ? (over ? 'bg-bad' : full ? 'bg-ok' : 'bg-fin') : 'bg-raised'}`} />
        ))}
      </div>
    </div>
  )
}
