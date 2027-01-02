import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { CardSheet, effectParts } from './CardSheet'

describe('CardSheet', () => {
  it('effectParts marks keywords', () => {
    expect(effectParts('【Deploy】Draw 1. <Repair 2>')).toEqual([{ kw: true, t: '【Deploy】' }, { kw: false, t: 'Draw 1. ' }, { kw: true, t: '<Repair 2>' }])
  })
  it('shows stats and effect, and add/remove/done work', async () => {
    const onAdd = vi.fn(), onClose = vi.fn()
    render(<CardSheet cardId="GD05-017" qtyInDeck={3} onAdd={onAdd} onRemove={() => {}} onClose={onClose}
      card={{ id: 'GD05-017', name: 'Nu Gundam', colour: 'green', type: 'unit', cost: 5, level: 7, ap: 5, hp: 5, set: 'GD05', imageUrl: '', effect: '【Deploy】Draw 1.', trait: '(Earth Federation)' }} />)
    expect(screen.getByText('Nu Gundam', { selector: 'h2' })).toBeInTheDocument()
    expect(screen.getByText('【Deploy】')).toBeInTheDocument()
    expect(screen.getByText('3')).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('Add one'))
    expect(onAdd).toHaveBeenCalled()
    fireEvent.click(screen.getByText('Done'))
    // Done plays the slide-away first
    await new Promise(r => setTimeout(r, 250))
    expect(onClose).toHaveBeenCalled()
  })
})
