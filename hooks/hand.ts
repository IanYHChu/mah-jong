// Whether concealed tiles complete a hand: melds (three of a kind, or a run within one suit) and
// one pair. The melds laid down are already melds, so only the concealed tiles are checked; with
// five down, the pair alone is left. Special hands (嚦咕嚦咕, 八仙過海) come with the scoring.
// Also how far a hand is from winning (shanten), and the tile a bot throws.
import type { Tile } from '../types'

// a tile's slot among the 34 kinds: 萬 0-8, 筒 9-17, 條 18-26, honors 27-33
function slot(t: Tile): number {
  const base = { m: 0, p: 9, s: 18, z: 27 }[t[0] as 'm' | 'p' | 's' | 'z']
  return base === undefined ? -1 : base + Number(t.slice(1)) - 1
}

function counts(ts: readonly Tile[]): number[] | null {
  const c = new Array<number>(34).fill(0)
  for (const t of ts) {
    const i = slot(t)
    if (i < 0) return null
    c[i]!++
  }
  return c
}

// every tile used up as melds, taking the lowest tile first: as a triplet, or as the start of a run
function allMelds(c: number[]): boolean {
  const i = c.findIndex(n => n > 0)
  if (i < 0) return true
  if (c[i]! >= 3) {
    c[i]! -= 3
    const ok = allMelds(c)
    c[i]! += 3
    if (ok) return true
  }
  if (i < 27 && i % 9 <= 6 && c[i + 1]! > 0 && c[i + 2]! > 0) {
    c[i]!--, c[i + 1]!--, c[i + 2]!--
    const ok = allMelds(c)
    c[i]!++, c[i + 1]!++, c[i + 2]!++
    if (ok) return true
  }
  return false
}

// a complete hand split one way: the pair's slot, and each meld as a triplet (set) or a run from
// its lowest slot
export type Group = { set: boolean; slot: number }
export type Split = { pair: number; groups: Group[] }

// every way the concealed tiles split into melds and one pair; none when they do not
export function splits(concealed: readonly Tile[]): Split[] {
  const c = counts(concealed)
  if (!c || concealed.length % 3 !== 2) return []
  const out: Split[] = []
  const groups: Group[] = []
  const walk = (pair: number) => {
    const i = c.findIndex(n => n > 0)
    if (i < 0) return void out.push({ pair, groups: [...groups] })
    if (c[i]! >= 3) {
      c[i]! -= 3, groups.push({ set: true, slot: i })
      walk(pair)
      c[i]! += 3, groups.pop()
    }
    if (i < 27 && i % 9 <= 6 && c[i + 1]! > 0 && c[i + 2]! > 0) {
      c[i]!--, c[i + 1]!--, c[i + 2]!--, groups.push({ set: false, slot: i })
      walk(pair)
      c[i]!++, c[i + 1]!++, c[i + 2]!++, groups.pop()
    }
  }
  for (let i = 0; i < 34; i++) {
    if (c[i]! < 2) continue
    c[i]! -= 2
    walk(i)
    c[i]! += 2
  }
  return out
}

// the tiles that would complete a hand of 3n+1
export function waits(concealed: readonly Tile[]): Tile[] {
  const out: Tile[] = []
  for (const s of ['m', 'p', 's']) for (let n = 1; n <= 9; n++) if (isWinning([...concealed, `${s}${n}`])) out.push(`${s}${n}`)
  for (let n = 1; n <= 7; n++) if (isWinning([...concealed, `z${n}`])) out.push(`z${n}`)
  return out
}

export { slot }

export function isWinning(concealed: readonly Tile[]): boolean {
  if (concealed.length % 3 !== 2) return false
  const c = counts(concealed)
  if (!c) return false
  for (let i = 0; i < 34; i++) {
    if (c[i]! < 2) continue
    c[i]! -= 2
    const ok = allMelds(c)
    c[i]! += 2
    if (ok) return true
  }
  return false
}

// How far a hand is from ready is counted suit by suit. A suit's nine counts are one number, a
// base-5 digit a slot, and what it can make is worked out once and kept: a bot weighing each throw
// changes one suit at a time, so nearly every suit it asks about is already known.
const POW = [1, 5, 25, 125, 625, 3125, 15625, 78125, 390625]
// five melds at most, so an entry for each number of melds from none to five
const MELDS = 6
// for each number of melds, the most partials (a pair, 45, 46) left beside them; -1 when the suit
// does not hold that many melds
type Makes = readonly number[]
const NOTHING: Makes = [0, -1, -1, -1, -1, -1]
const NEVER: Makes = [-1, -1, -1, -1, -1, -1]
// the suits' and the honors' (which make no runs), and the same with a pair set aside
const KEPT_MAX = 20000
const plain = [new Map<number, Makes>(), new Map<number, Makes>()] as const
const paired = [new Map<number, Makes>(), new Map<number, Makes>()] as const

const digit = (code: number, r: number) => Math.floor(code / POW[r]!) % 5

function keep(kept: Map<number, Makes>, code: number, makes: Makes): Makes {
  if (kept.size >= KEPT_MAX) kept.clear()
  kept.set(code, makes)
  return makes
}

// what the tiles make, taking the lowest slot first: a meld or a partial from it, or none
function makes(code: number, honors: 0 | 1): Makes {
  if (code === 0) return NOTHING
  const known = plain[honors].get(code)
  if (known) return known
  let r = 0
  while (digit(code, r) === 0) r++
  const n = digit(code, r)
  const one = POW[r]!
  const best = [...makes(code - n * one, honors)]
  const meld = (rest: number) => {
    const m = makes(rest, honors)
    for (let k = 1; k < MELDS; k++) if (m[k - 1]! > best[k]!) best[k] = m[k - 1]!
  }
  const partial = (rest: number) => {
    const m = makes(rest, honors)
    for (let k = 0; k < MELDS; k++) if (m[k]! >= 0 && m[k]! + 1 > best[k]!) best[k] = m[k]! + 1
  }
  const next = !honors && r <= 7 && digit(code, r + 1) > 0
  const after = !honors && r <= 6 && digit(code, r + 2) > 0
  if (n >= 3) meld(code - 3 * one)
  if (next && after) meld(code - one - POW[r + 1]! - POW[r + 2]!)
  if (n >= 2) partial(code - 2 * one)
  if (next) partial(code - one - POW[r + 1]!)
  if (after) partial(code - one - POW[r + 2]!)
  return keep(plain[honors], code, best)
}

// the same with one pair set aside, whichever leaves the most
function makesPaired(code: number, honors: 0 | 1): Makes {
  const known = paired[honors].get(code)
  if (known) return known
  let best = NEVER
  for (let r = 0; r < 9; r++) if (digit(code, r) >= 2) best = most(best, makes(code - 2 * POW[r]!, honors))
  return keep(paired[honors], code, best)
}

const most = (a: Makes, b: Makes): Makes => a.map((n, k) => Math.max(n, b[k]!))

// two suits' together
function join(a: Makes, b: Makes): Makes {
  const out = [...NEVER]
  for (let i = 0; i < MELDS; i++) {
    if (a[i]! < 0) continue
    for (let j = 0; i + j < MELDS; j++) if (b[j]! >= 0) out[i + j] = Math.max(out[i + j]!, a[i]! + b[j]!)
  }
  return out
}

// how many tiles short of ready (聽牌) the concealed tiles are: 0 ready, -1 complete. They need
// floor(n / 3) melds; each meld counts two, each partial (a pair, 45, 46) one, the pair one more
export function shanten(concealed: readonly Tile[]): number {
  const codes = [0, 0, 0, 0]
  for (const t of concealed) {
    const i = slot(t)
    if (i < 0) return Infinity
    codes[Math.floor(i / 9)]! += POW[i % 9]!
  }
  const need = Math.floor(concealed.length / 3)
  let without = NOTHING
  let withPair = NEVER
  codes.forEach((code, s) => {
    const honors = s === 3 ? 1 : 0
    const m = makes(code, honors)
    withPair = most(join(withPair, m), join(without, makesPaired(code, honors)))
    without = join(without, m)
  })
  let best = 0
  for (let k = 0; k <= need; k++) {
    if (without[k]! >= 0) best = Math.max(best, 2 * k + Math.min(without[k]!, need - k))
    if (withPair[k]! >= 0) best = Math.max(best, 2 * k + Math.min(withPair[k]!, need - k) + 1)
  }
  return 2 * need - best
}

// how much a tile leans on its neighbours: the same tile, then one and two apart in its suit
function ties(c: number[], i: number): number {
  let n = (c[i]! - 1) * 4
  if (i < 27) {
    const r = i % 9
    if (r >= 1) n += c[i - 1]! * 2
    if (r <= 7) n += c[i + 1]! * 2
    if (r >= 2) n += c[i - 2]!
    if (r <= 6) n += c[i + 2]!
  }
  return n
}

// each tile a hand of 3n+2 might throw, with how far from ready that leaves it and how loose the
// tile is (its ties to neighbours, then honors before terminals before the middle)
export type Throw = { tile: Tile; shanten: number; loose: number[] }

export function throws(concealed: readonly Tile[]): Throw[] {
  const c = counts(concealed)!
  return [...new Set(concealed)].map(t => {
    const i = slot(t)
    const r = i % 9
    const rest = [...concealed]
    rest.splice(rest.indexOf(t), 1)
    return { tile: t, shanten: shanten(rest), loose: [ties(c, i), i >= 27 ? 0 : r === 0 || r === 8 ? 1 : 2] }
  })
}

// the tile to throw: the one leaving the hand fewest tiles from ready; among those, the loosest
export function bestDiscard(concealed: readonly Tile[]): Tile {
  return pickBy(throws(concealed), w => [w.shanten, ...w.loose]).tile
}

// the item whose key sorts first, comparing key by key
export function pickBy<T>(items: readonly T[], key: (item: T) => number[]): T {
  let pick: T = items[0]!
  let best = key(pick)
  for (const item of items.slice(1)) {
    const k = key(item)
    if (before(k, best)) (pick = item, best = k)
  }
  return pick
}

const before = (a: number[], b: number[]) => {
  for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) return a[k]! < b[k]!
  return false
}
