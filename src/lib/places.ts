import { shopKey, type PriceEntry } from './prices'

export interface Spot { lat: number; lng: number }
export interface ShopSuggestion { name: string; metres: number | null; source: 'yours' | 'map' | 'search'; lat: number; lng: number; address?: string }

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
    if (m <= within && (!best.has(k) || m < (best.get(k)!.metres ?? Infinity))) best.set(k, { name: p.shop.trim(), metres: m, source: 'yours', lat: p.lat, lng: p.lng })
  }
  return [...best.values()].sort((a, b) => a.metres! - b.metres!)
}

// where you logged a shop before (its first saved spot)
export function savedShopSpot(prices: PriceEntry[], shop: string): Spot | null {
  const p = prices.find(x => shopKey(x.shop) === shopKey(shop) && x.lat != null && x.lng != null)
  return p ? { lat: p.lat!, lng: p.lng! } : null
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
    out.push({ name, metres: distance(here, { lat, lng: lon }), source: 'map', lat, lng: lon })
  }
  return out.sort((a, b) => a.metres! - b.metres!)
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

// shops in Japan by name, e.g. "Card Kingdom Shinjuku" (OpenStreetMap search, free, no key); closest first
export async function searchShops(q: string, near?: Spot | null): Promise<ShopSuggestion[]> {
  const run = async (box: boolean) => {
    const u = new URL('https://nominatim.openstreetmap.org/search')
    const p: Record<string, string> = { q, format: 'jsonv2', countrycodes: 'jp', limit: '15', addressdetails: '1', 'accept-language': 'en,ja' }
    // look around you first (about 25 km each way)
    if (box && near) Object.assign(p, { viewbox: `${near.lng - 0.3},${near.lat + 0.22},${near.lng + 0.3},${near.lat - 0.22}`, bounded: '1' })
    u.search = new URLSearchParams(p).toString()
    const res = await fetch(u)
    if (!res.ok) throw new Error('Map search failed. Try again in a moment.')
    return res.json() as Promise<{ name?: string; display_name: string; lat: string; lon: string; address?: Record<string, string> }[]>
  }
  let rows = near ? await run(true) : []
  if (rows.length < 3) rows = [...rows, ...await run(false)]
  const seen = new Set<string>()
  const out: ShopSuggestion[] = []
  for (const r of rows) {
    const lat = Number(r.lat), lng = Number(r.lon), a = r.address ?? {}
    const k = `${lat.toFixed(4)},${lng.toFixed(4)}`
    if (seen.has(k)) continue
    seen.add(k)
    const area = [a.suburb ?? a.neighbourhood ?? a.quarter, a.city ?? a.town ?? a.city_district].filter(Boolean).join(', ')
    out.push({ name: r.name || r.display_name.split(',')[0], address: area || r.display_name.split(',').slice(1, 3).join(',').trim(), lat, lng, source: 'search', metres: near ? distance(near, { lat, lng }) : null })
  }
  return near ? out.sort((x, y) => x.metres! - y.metres!) : out
}
