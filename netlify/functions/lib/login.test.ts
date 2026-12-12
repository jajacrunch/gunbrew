import { describe, it, expect, vi } from 'vitest'
import { loginWithUsername, WRONG, type LoginDeps } from './login'

const deps = (): LoginDeps & { signIn: ReturnType<typeof vi.fn> } => ({
  emailForUsername: async u => (u === 'jadrien' ? 'me@gmail.com' : null),
  signIn: vi.fn(async (_e: string, p: string) => (p === 'secret123' ? { access_token: 'a', refresh_token: 'r' } : null)),
})

describe('loginWithUsername', () => {
  it('signs in with the email behind the username, case-insensitive', async () => {
    const d = deps()
    const r = await loginWithUsername(d, ' Jadrien ', 'secret123')
    expect(r).toEqual({ status: 200, body: { access_token: 'a', refresh_token: 'r' } })
    expect(d.signIn).toHaveBeenCalledWith('me@gmail.com', 'secret123')
  })
  it('same error for wrong password and unknown username', async () => {
    expect((await loginWithUsername(deps(), 'jadrien', 'nope123')).body).toEqual({ error: WRONG })
    expect((await loginWithUsername(deps(), 'ghost', 'secret123')).body).toEqual({ error: WRONG })
  })
  it('rejects junk input without touching the database', async () => {
    const d = deps()
    expect((await loginWithUsername(d, 'a b; drop', 'secret123')).status).toBe(401)
    expect((await loginWithUsername(d, 'jadrien', 123)).status).toBe(401)
    expect(d.signIn).not.toHaveBeenCalled()
  })
})
