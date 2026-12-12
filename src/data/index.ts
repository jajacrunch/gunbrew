import { createCloudStore } from './cloudStore'
import { createLocalStore } from './localStore'
import type { Store } from './store'

import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '../config'

// VITE_OFFLINE=1 forces the browser-only mode (used for local testing)
const offline = import.meta.env.VITE_OFFLINE === '1'
const url = offline ? undefined : (import.meta.env.VITE_SUPABASE_URL as string | undefined) || SUPABASE_URL
const key = offline ? undefined : (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || SUPABASE_PUBLISHABLE_KEY

export const store: Store = url && key ? createCloudStore(url, key) : createLocalStore()
export * from './store'
