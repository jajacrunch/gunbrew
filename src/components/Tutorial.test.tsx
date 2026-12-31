import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { Tutorial, STEPS, openTutorial } from './Tutorial'

beforeEach(() => localStorage.clear())

describe('Tutorial', () => {
  it('shows once for a new player, walks every step, and remembers it was seen', () => {
    const { unmount } = render(<Tutorial auto />)
    expect(screen.getByText('Welcome to Gunbrew')).toBeInTheDocument()
    for (let i = 1; i < STEPS.length; i++) fireEvent.click(screen.getByText('Next'))
    expect(screen.getByText(STEPS[STEPS.length - 1].title)).toBeInTheDocument()
    fireEvent.click(screen.getByText('Start brewing'))
    expect(screen.queryByRole('dialog')).toBeNull()
    unmount()
    render(<Tutorial auto />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })
  it('Back and Skip work; the Profile button reopens it from the start', () => {
    render(<Tutorial auto />)
    fireEvent.click(screen.getByText('Next')); fireEvent.click(screen.getByText('Back'))
    expect(screen.getByText('Welcome to Gunbrew')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Skip'))
    expect(screen.queryByRole('dialog')).toBeNull()
    act(() => openTutorial())
    expect(screen.getByText('1 of ' + STEPS.length)).toBeInTheDocument()
  })
  it('covers every main feature', () => {
    const text = STEPS.map(s => s.title + ' ' + s.lines.join(' ')).join(' ')
    for (const word of ['Want to build', 'Import', '1 2 3 4', 'trait', 'Sets', 'Considering', 'versions', 'Export', 'YUYU-TEI', 'currency', 'I already own these', 'Collection', 'BANDAI TCG+', 'Battle log', 'NTC', 'Friends', 'Profile'])
      expect(text).toContain(word)
  })
})
