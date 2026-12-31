import { describe, it, expect } from 'vitest'
import { cheapest, htmlToLines, parseYytHtml, yytBookmarklet } from './yuyutei'

// shaped like a YUYU-TEI set page (tags around each piece of text)
const page = `<html><head><script>var x = "GD01-999 R Fake 999 円"</script><style>.a{}</style></head><body>
<h2>R Card List</h2>
<div class="card-product"><span>Star</span><h4>GD01-006 R デルタプラス</h4><span>GD01-006</span><h4>デルタプラス</h4><strong>320 円</strong><button>カートへ</button></div>
<div class="card-product sold-out"><h4>GD01-027 R ビグ・ザム</h4><span>GD01-027</span><h4>ビグ・ザム</h4><strong>80&nbsp;円</strong><span>売り切れ</span></div>
<h2>R+ Card List</h2>
<div><h4>GD01-069 R+ ストライクルージュ(パラレル)</h4><span>GD01-069</span><strong>780 円</strong><span>在庫 : 3 点</span></div>
<div><h4>GD01-024 LR ウイングガンダムゼロ</h4><span>GD01-024</span><span>SALE</span><s>1,480 円</s><strong>1,280 円</strong></div>
<div><h4>GD01-069 R ストライクルージュ</h4><span>GD01-069</span><strong>80 円</strong></div>
<div><h4>GD01-006 R デルタプラス</h4><span>GD01-006</span><strong>320 円</strong></div>
</body></html>`

describe('YUYU-TEI set pages', () => {
  it('turns tags into lines and drops scripts', () => {
    const lines = htmlToLines(page)
    expect(lines).toContain('GD01-006 R デルタプラス')
    expect(lines).toContain('80 円')
    expect(lines.join(' ')).not.toContain('Fake')
  })
  it('reads every version with price and stock; sale shows the current price', () => {
    const m = parseYytHtml(page)
    expect(m.get('GD01-006')).toEqual([{ rarity: 'R', name: 'デルタプラス', priceYen: 320, stock: null, parallel: false }])
    expect(m.get('GD01-027')?.[0]).toMatchObject({ priceYen: 80, stock: 'out' })
    expect(m.get('GD01-069')).toEqual([
      { rarity: 'R+', name: 'ストライクルージュ(パラレル)', priceYen: 780, stock: 3, parallel: true },
      { rarity: 'R', name: 'ストライクルージュ', priceYen: 80, stock: null, parallel: false },
    ])
    expect(m.get('GD01-024')?.[0].priceYen).toBe(1280)
    expect(m.has('GD01-999')).toBe(false)
  })
  it('cheapest normal copy you can buy: skips parallels, promos and sold out', () => {
    const m = parseYytHtml(page)
    expect(cheapest(m.get('GD01-069')!)).toBe(80)
    expect(cheapest(m.get('GD01-027')!)).toBeNull()
    expect(cheapest([{ rarity: 'P', name: 'X(ショップバトル)', priceYen: 50, stock: null, parallel: false }, { rarity: 'R', name: 'X', priceYen: 90, stock: 2, parallel: false }])).toBe(90)
  })
  it('the bookmark only talks to Gunbrew and reads YUYU-TEI pages', () => {
    const url = yytBookmarklet('https://gunbrew.netlify.app')
    expect(url.startsWith('javascript:')).toBe(true)
    const js = decodeURIComponent(url.slice('javascript:'.length))
    expect(js).toContain("'https://gunbrew.netlify.app'")
    expect(js).toContain('/sell/gcg/s/')
    expect(js).toContain('e.origin!==G')
    expect(() => new Function(js)).not.toThrow()
    expect(js).not.toMatch(/\n/)
  })
})
