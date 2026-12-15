import { describe, it, expect } from 'vitest'
import { parseYyt, parseYytPage, yytCardId } from './yuyutei'

// shape of YUYU-TEI's search page: listings, then promo boxes that repeat cards without stock
const page = `<html><body><script>var x = "GD05-017 LR 1 円"</script>
<div class="card-list"><div><a>GD05-017 LR++ νガンダム(パラレル)</a><span>GD05-017</span><h4><a>νガンダム(パラレル)</a></h4><strong>79,800 円</strong><label>在庫 : 1 点</label></div>
<div><a>GD05-017 LR+ νガンダム(パラレル)</a><span>GD05-017</span><h4><a>νガンダム(パラレル)</a></h4><strong>2,480 円</strong><label>在庫 : ×</label></div>
<div><a>GD05-017 LR νガンダム</a><span>GD05-017</span><h4><a>νガンダム</a></h4><strong>500 円</strong><label>在庫 : ◯</label></div></div>
<section>PICKUP<div><a>GD06-097 R+ ハリー・オード(パラレル)</a><span>GD06-097</span><h4>ハリー・オード(パラレル)</h4><strong>3,480 円</strong></div>
<div><a>GD05-017 LR+ νガンダム(パラレル)</a><span>GD05-017</span><h4>νガンダム(パラレル)</h4><strong>2,480 円</strong></div></section></body></html>`

describe('YUYU-TEI', () => {
  it('reads each version with price and stock', () => {
    expect(parseYyt(page, 'GD05-017')).toEqual([
      { rarity: 'LR++', name: 'νガンダム(パラレル)', priceYen: 79800, stock: 1, parallel: true },
      { rarity: 'LR+', name: 'νガンダム(パラレル)', priceYen: 2480, stock: 'out', parallel: true },
      { rarity: 'LR', name: 'νガンダム', priceYen: 500, stock: 'in', parallel: false },
    ])
  })
  it('ignores other cards', () => {
    expect(parseYyt(page, 'GD01-001')).toEqual([])
  })
  it('reads every card in the search results, skipping promo boxes', () => {
    expect([...parseYytPage(page).keys()]).toEqual(['GD05-017'])
  })
  it('only accepts card numbers', () => {
    expect(yytCardId('GD05-017')).toBe('GD05-017')
    expect(yytCardId('../x')).toBeNull()
  })
})
