import { shopKey, type PriceEntry } from './prices'

export interface Spot { lat: number; lng: number }
export interface ShopSuggestion { name: string; metres: number; source: 'yours' | 'map' }

// metres between two points
export function distance(a: Spot, b: Spot): number {
  const r = (d: number) => (d * Math.PI) / 180, R = 6371000
  const x = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(x))
}

// shops you've logged before, nearest first (each shop counted at its closest logged spot)
export function yourShopsNear(prices: PriceEntry[], here: Spot, within = 2000): ShopSuggestion[] {
  const best = new Map<string, ShopSuggestion>()
  for (const p of prices) {
    if (p.lat == null || p.lng == null) continue
    const m = distance(here, { lat: p.lat, lng: p.lng }), k = shopKey(p.shop)
    if (m <= within && (!best.has(k) || m < best.get(k)!.metres)) best.set(k, { name: p.shop.trim(), metres: m, source: 'yours' })
  }
  return [...best.values()].sort((a, b) => a.metres - b.metres)
}

// named shops on OpenStreetMap around you (free, no key)
export async function mapShopsNear(here: Spot, radius = 250): Promise<ShopSuggestion[]> {
  const q = `[out:json][timeout:8];nwr(around:${radius},${here.lat.toFixed(6)},${here.lng.toFixed(6)})[shop][name];out center 40;`
  const res = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: new URLSearchParams({ data: q }) })
  if (!res.ok) throw new Error('Map lookup failed')
  const data = await res.json() as { elements: { lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> }[] }
  const seen = new Set<string>()
  const out: ShopSuggestion[] = []
  for (const e of data.elements) {
    const t = e.tags ?? {}, lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon
    const name = t['name:en'] && t.name && t['name:en'] !== t.name ? `${t.name} (${t['name:en']})` : t.name
    if (!name || lat == null || lon == null || seen.has(name)) continue
    seen.add(name)
    out.push({ name, metres: distance(here, { lat, lng: lon }), source: 'map' })
  }
  return out.sort((a, b) => a.metres - b.metres)
}

export function getSpot(): Promise<Spot> {
  return new Promise((ok, fail) => {
    if (!navigator.geolocation) return fail(new Error('This browser has no location'))
    navigator.geolocation.getCurrentPosition(p => ok({ lat: p.coords.latitude, lng: p.coords.longitude }),
      e => fail(new Error(e.code === 1 ? 'Location is blocked. Allow it for this site in your browser settings.' : 'Could not get your location')),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 })
  })
}

// true when the browser already allows location, so it can be used without a prompt
export async function locationAllowed(): Promise<boolean> {
  try { return (await navigator.permissions?.query({ name: 'geolocation' as PermissionName }))?.state === 'granted' } catch { return false }
}
