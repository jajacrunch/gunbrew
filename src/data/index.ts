import { createCloudStore } from './cloudStore'
import { createLocalStore } from './localStore'
import type { Store } from './store'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const store: Store = url && key ? createCloudStore(url, key) : createLocalStore()
export * from './store'
