import { useFeel } from '../battle/sfx'
import { setColourBlind, setTextSize, useColourBlind, useTextSize, type TextSize } from '../lib/settings'
import { ColourPips } from './CardImage'
import { Sheet } from './Sheet'

const SIZES: [TextSize, string][] = [['normal', 'Normal'], ['large', 'Large'], ['xl', 'Extra large']]

function Toggle({ label, on, set, children }: { label: string; on: boolean; set: (v: boolean) => void; children?: React.ReactNode }) {
  return (
    <label className="flex min-h-14 cursor-pointer items-center justify-between gap-3 border-t border-line py-2">
      <span className="text-sm font-semibold">{label}{children}</span>
      <input type="checkbox" checked={on} onChange={e => set(e.target.checked)} className="h-6 w-6 accent-[var(--color-fin)]" />
    </label>
  )
}

export function SettingsSheet({ onClose }: { onClose: () => void }) {
  const size = useTextSize()
  const blind = useColourBlind()
  const [feel, setFeel] = useFeel()
  return (
    <Sheet title="Settings" onClose={onClose}>
      <p className="mb-1.5 text-sm font-semibold">Text size</p>
      <div className="mb-4 grid grid-cols-3 gap-1 rounded-lg bg-base p-1" role="radiogroup" aria-label="Text size">
        {SIZES.map(([id, label]) => (
          <button key={id} role="radio" aria-checked={size === id} onClick={() => setTextSize(id)}
            className={`min-h-11 rounded-md px-1 text-sm font-semibold ${size === id ? 'bg-fin text-fin-ink' : 'text-muted'}`}>{label}</button>
        ))}
      </div>
      <Toggle label="Colour-blind friendly card colours" on={blind} set={setColourBlind}>
        <span className="mt-1 block"><ColourPips colours={['blue', 'green', 'red', 'white', 'purple']} /></span>
      </Toggle>
      <Toggle label="Sound effects" on={feel.sound} set={sound => setFeel({ ...feel, sound })} />
      <Toggle label="Vibration" on={feel.haptics} set={haptics => setFeel({ ...feel, haptics })} />
    </Sheet>
  )
}
