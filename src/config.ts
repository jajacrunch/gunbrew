// Public Supabase settings. The publishable key is safe in the browser (access is enforced by RLS).
// Env vars override these, e.g. for a separate test project.
export const SUPABASE_URL = 'https://dbdkzhjhgdefyshuuajw.supabase.co'
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_PtotduavT7OQHjYf1GHqnA_A74Hbj4m'

// accounts that see the Prices tab (shop price tracker); everyone else doesn't
export const PRICE_TAB_USERS = ['jadrien']
