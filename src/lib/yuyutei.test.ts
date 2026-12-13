import { describe, it, expect } from 'vitest'
import { parseSetPage, toPriceFile } from './yuyutei'

// shaped like YUYU-TEI's set page: picture alt text, number, name, price, cart button
const card = (label: string, num: string, name: string, price: string) => `
  <div class="col-md"><div class="card-product">
    <img alt="${label}" src="https://card.yuyu-tei.jp/gcg/100_140/gd01/1.jpg">
    <span class="d-block">${num}</span><h4 class="text-primary">${name}</h4>
    ${price}<button>カートへ</button></div></div>`
const page = `<html><head><script>var price = 99999; var a = "GD01-001 LR x 5 円"</script></head><body>
  <h3>LR++ Card List</h3>
  ${card('GD01-001 LR++ ガンダム(パラレル)', 'GD01-001', 'ガンダム(パラレル)', '<strong>24,800 円</strong>')}
  ${card('GD01-001 LR+ ガンダム(パラレル)', 'GD01-001', 'ガンダム(パラレル)', '<strong>9,980 円</strong>')}
  ${card('GD01-001 LR ガンダム', 'GD01-001', 'ガンダム', '<strong>2,480 円</strong>')}
  ${card('GD01-006 R デルタプラス', 'GD01-006', 'デルタプラス', '<del>400 円</del> <strong>320 円</strong>')}
  ${card('GD01-054 R デュエルガンダム', 'GD01-054', 'デュエルガンダム', '<span>在庫なし</span>')}
  ${card('GD01-005 R+ ユニコーンガンダム(ユニコーンモード)(パラレル)(GD01収録)', 'GD01-005', 'x', '<strong>1,480 円</strong>')}
  ${card('GD01-005 R+ ユニコーンガンダム(デストロイモード)(パラレル)(GD01収録)', 'GD01-005', 'y', '<strong>2,100 円</strong>')}
  ${card('GD01-124 C サイド7(GD01収録)', 'GD01-124', 'サイド7', '<strong>30 円</strong>')}
  <footer>送料 300 円</footer></body></html>`

describe('YUYU-TEI set page', () => {
  const p = parseSetPage(page)
  it('reads normal and alt-art prices by number and rarity', () => {
    expect(p['GD01-001']).toEqual({
      'LR++': [{ yen: 24800, name: 'ガンダム(パラレル)' }],
      'LR+': [{ yen: 9980, name: 'ガンダム(パラレル)' }],
      LR: [{ yen: 2480, name: 'ガンダム' }],
    })
    expect(p['GD01-124'].C[0].yen).toBe(30)
  })
  it('uses the sale price and skips sold-out cards and script numbers', () => {
    expect(p['GD01-006'].R[0].yen).toBe(320)
    expect(p['GD01-054']).toBeUndefined()
    expect(JSON.stringify(p)).not.toContain('99999')
  })
  it('keeps both versions when two alt arts share a rarity', () => {
    expect(p['GD01-005']['R+'].map(v => v.yen)).toEqual([1480, 2100])
    const f = toPriceFile({ GD01: { updated: '2026-12-13T00:00:00Z', prices: p } })
    expect(f.prices['GD01-005']['R+']).toEqual({ yen: 1480, versions: 2 })
    expect(f.prices['GD01-001'].LR).toEqual({ yen: 2480, versions: 1 })
    expect(f.updated).toBe('2026-12-13T00:00:00Z')
  })
  it('merges sets, keeping the cheaper listing of a reprint', () => {
    const a = parseSetPage(card('ST01-001 C ガンダム', '', '', '<b>50 円</b>'))
    const b = parseSetPage(card('ST01-001 C ガンダム', '', '', '<b>30 円</b>'))
    expect(toPriceFile({ ST01: { updated: '1', prices: a }, GD02: { updated: '2', prices: b } }).prices['ST01-001'].C.yen).toBe(30)
  })
})
