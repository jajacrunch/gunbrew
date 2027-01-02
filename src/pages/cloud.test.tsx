import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const events = [{
  id: 'e1', sourceUrl: 'https://d.bandai-tcg-plus.com/gcgja/tournament/sanctioned/A/B/single', name: 'ニュータイプチャレンジ 2026 MISSION5', store: 'カードラボ岡山西口店', eventDate: '2026-11-20',
  decks: [
    { id: 'd1', rank: 1, player: 'ひょーが', colours: ['blue', 'green'], entries: [{ cardId: 'GD05-017', qty: 4, zone: 'main' }, { cardId: 'ZZ99-999', qty: 2, zone: 'main' }] },
    { id: 'd2', rank: 2, player: 'Red player', colours: ['red'], entries: [{ cardId: 'GD01-001', qty: 4, zone: 'main' }] },
  ],
}]
const saveDeck = vi.fn(async (d: { name: string }) => ({ id: 'new', ...d }))
const follow = vi.fn(async () => {})
vi.mock('../data', () => ({
  store: {
    mode: 'cloud',
    listMeta: async () => events,
    getCollection: async () => ({ 'GD05-017': { owned: 1, ordered: 0 } }),
    saveDeck: (d: { name: string }) => saveDeck(d),
    importEvent: async () => 'Imported 8 decks',
    social: async () => ({ following: [{ id: 'b', username: 'friendo' }], followers: [{ id: 'b', username: 'friendo' }, { id: 'c', username: 'fan' }], friends: [{ id: 'b', username: 'friendo' }] }),
    findProfile: async (u: string) => (u === 'ghost' ? null : { id: 'z', username: u }),
    follow: (id: string) => follow(id),
    unfollow: async () => {},
  },
}))
vi.mock('../hooks/useCards', () => ({
  useCards: () => new Map([['GD05-017', { id: 'GD05-017', name: 'Nu Gundam', colour: 'green', type: 'unit', cost: 5, level: 7, set: 'GD05', imageUrl: 'x.webp' }]]),
}))

import { Meta, MetaDeckPage } from './Meta'
import { Friends } from './Friends'

const at = (path: string) => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/meta" element={<Meta />} />
      <Route path="/meta/:eventId/:rank" element={<MetaDeckPage />} />
      <Route path="/decks/:id" element={<p>deck page</p>} />
      <Route path="/friends" element={<Friends me={{ id: 'a', username: 'jadrien' }} />} />
    </Routes>
  </MemoryRouter>)

beforeEach(() => { saveDeck.mockClear(); follow.mockClear() })

describe('Meta (online)', () => {
  it('lists events with an event-type tag and filters by colour', async () => {
    at('/meta')
    expect(await screen.findByText('ひょーが')).toBeInTheDocument()
    expect(screen.getAllByText('NTC').length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: /red/i }))
    expect(screen.queryByText('ひょーが')).toBeNull()
    expect(screen.getByText('Red player')).toBeInTheDocument()
  })
  it('ranks what you can build and saves it to Want to build', async () => {
    at('/meta')
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Build this deck' })).toHaveLength(2))
    saveDeck.mockClear()
    fireEvent.click(screen.getAllByRole('button', { name: 'Build this deck' })[0])
    await waitFor(() => expect(screen.getByText('deck page')).toBeInTheDocument())
    expect(saveDeck).toHaveBeenCalledWith(expect.objectContaining({ status: 'wishlist', name: expect.stringMatching(/^Blue\/Green from .+ \(#1\)$/) }))
  })

  it('deck page shows missing count, unknown cards, and copies to my decks', async () => {
    at('/meta/e1/1')
    expect(await screen.findByText(/missing/)).toHaveTextContent("You're missing 5 cards")
    expect(screen.getAllByText('ZZ99-999').length).toBeGreaterThan(0)
    expect(await screen.findByRole('region', { name: 'Buy list' })).toHaveTextContent('5 cards')
    fireEvent.click(screen.getByText('Save to Want to build'))
    await screen.findByText('deck page')
    expect(saveDeck).toHaveBeenCalledWith(expect.objectContaining({ visibility: 'private', status: 'wishlist', entries: events[0].decks[0].entries }))
  })
})

describe('Friends (online)', () => {
  it('shows friends, offers follow back to one-way followers, handles unknown names', async () => {
    at('/friends')
    expect(await screen.findByText('Friends (1)')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Follow back' })).toHaveLength(1)
    fireEvent.change(screen.getByLabelText('Username to follow'), { target: { value: 'ghost' } })
    fireEvent.click(screen.getByRole('button', { name: 'Follow' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No player called "ghost"')
    fireEvent.change(screen.getByLabelText('Username to follow'), { target: { value: 'newpal' } })
    fireEvent.click(screen.getByRole('button', { name: 'Follow' }))
    await waitFor(() => expect(follow).toHaveBeenCalledWith('z'))
  })
})
