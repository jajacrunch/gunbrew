// Username sign-in: the server finds the account's email so it's never sent to the browser.
export interface LoginDeps {
  emailForUsername(username: string): Promise<string | null>
  signIn(email: string, password: string): Promise<{ access_token: string; refresh_token: string } | null>
}

const USERNAME = /^[a-z0-9_]{3,20}$/
export const WRONG = 'Wrong username or password.'

export async function loginWithUsername(deps: LoginDeps, rawUser: unknown, password: unknown) {
  const username = typeof rawUser === 'string' ? rawUser.trim().toLowerCase() : ''
  if (!USERNAME.test(username) || typeof password !== 'string' || password.length < 6) return { status: 401, body: { error: WRONG } }
  const email = await deps.emailForUsername(username)
  if (!email) return { status: 401, body: { error: WRONG } } // same message: don't reveal which usernames exist
  const session = await deps.signIn(email, password)
  if (!session) return { status: 401, body: { error: WRONG } }
  return { status: 200, body: { access_token: session.access_token, refresh_token: session.refresh_token } }
}
