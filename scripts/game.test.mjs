import assert from 'node:assert/strict'
import { adjustRest, gameFromEntries, levelOf, placeOf, ranksFor, xpRates } from '../app/src/lib/game.ts'
import { defaultPoints, normalizePoints, pointsLedger, pointsSummary, sharePoints, POINT_ITEMS } from '../app/src/lib/points.ts'

assert.equal(adjustRest(40, -15), 25)
assert.equal(adjustRest(20, -15), 15)
assert.equal(adjustRest(15, -15), 15)
assert.equal(adjustRest(15, 15), 30)

const lv = levelOf(0)
assert.equal(lv.level, 1)
assert.equal(levelOf(100).level, 2)
assert.ok(levelOf(500).level > 2)

const today = '2026-11-18'
const state = {
  profile: { v: { startDate: '2026-11-01', weightKg: 90, targetWeightKg: 84, targets: { kcal: 2000 }, onboarded: true, name: 'Omar' } },
  'body:2026-11-18': { v: { date: '2026-11-18', photos: ['p1'], weightKg: 88, verified: true } },
  'day:2026-11-18': { v: { meals: [{ kcal: 1800, verified: true, status: 'analysed' }], gym: [{ verified: true }] } },
  'session:a': { v: { date: '2026-11-18', endedAt: '2026-11-18T10:00:00Z', verified: true, title: 'Upper', exercises: [{ id: 'bench', name: 'Bench press', sets: [{ kg: 40, reps: 8, done: true }, { kg: 50, reps: 5, done: true }] }] } },
  'session:b': { v: { date: '2026-11-11', endedAt: '2026-11-11T10:00:00Z', verified: true, title: 'Upper', exercises: [{ id: 'bench', name: 'Bench press', sets: [{ kg: 45, reps: 6, done: true }] }] } },
}
const g = gameFromEntries(state, today, { ranks: [1] })
assert.ok(g.xp >= 50 + 20, `xp ${g.xp}`)
assert.equal(g.xp, Object.values(g.xpParts).reduce((a, b) => a + b, 0))
assert.equal(g.weight.lost, 2)
assert.ok(g.achievements.find((a) => a.id === 'first-workout')?.unlocked)
assert.ok(g.achievements.find((a) => a.id === 'kg-1')?.unlocked)
assert.equal(g.achievements.find((a) => a.id === 'group-win')?.unlocked, true)
assert.equal(g.prs.find((p) => p.id === 'bench')?.kg, 50)
assert.ok(g.quests.every((q) => q.progress <= q.goal))
const empty = gameFromEntries({ profile: { v: { startDate: today, name: 'New' } } }, today)
assert.equal(placeOf(10, [4, 10, 12]), 2)
assert.deepEqual(ranksFor(5, [{ others: [3] }, { others: [] }, { others: [9, 1] }]), [1, 2])
assert.equal(empty.level.level, 1)
assert.equal(empty.achievements.filter((a) => a.unlocked).length, 0)

// XP scales with your own goals: a 3x/week goal earns more per visit than 6x/week; a smaller weight goal more per kg
assert.equal(xpRates({ gymDaysPerWeek: 3 }).session, 50)
assert.equal(xpRates({ gymDaysPerWeek: 6 }).session, 25)
assert.ok(xpRates({ weightKg: 90, targetWeightKg: 85 }).kg > xpRates({ weightKg: 100, targetWeightKg: 80 }).kg)
const g6 = gameFromEntries({ ...state, profile: { v: { ...state.profile.v, gymDaysPerWeek: 6 } } }, today)
const g3 = gameFromEntries({ ...state, profile: { v: { ...state.profile.v, gymDaysPerWeek: 3 } } }, today)
assert.ok(g3.xpParts.training > g6.xpParts.training, 'fewer goal days, more XP per session')

// Points
const cfg = defaultPoints()
assert.equal(POINT_ITEMS.length, 8)
assert.equal(normalizePoints({ v: 1, values: { trainOut: 999, eatDay: -4 } }).values.trainOut, POINT_ITEMS.find((i) => i.key === 'trainOut').max)
assert.equal(normalizePoints({ v: 1, values: { eatDay: -4 } }).values.eatDay, 0)
assert.equal(normalizePoints(undefined).values.trainOut, cfg.values.trainOut)
const days = {}
const sess = []
const T = '2026-11-19' // Thursday; week starts Sat 11-14
for (const d of ['2026-11-14', '2026-11-15', '2026-11-16']) sess.push({ date: d, endedAt: d + 'T10:00:00Z', verified: true, place: 'gym' })
sess.push({ date: '2026-11-17', endedAt: '2026-11-17T10:00:00Z', verified: true, place: 'home' })
days['2026-11-15'] = { meals: [{ kcal: 900, verified: true, status: 'analysed' }, { kcal: 900, verified: true, status: 'analysed' }] }
days['2026-11-16'] = { meals: [{ kcal: 1900, verified: true, status: 'analysed' }] } // one food: does not count
const input = { today: T, start: '2026-11-14', day: (d) => days[d], body: () => undefined, kcalTarget: () => 2000, sessions: sess }
const ev = pointsLedger(input, cfg, '2026-11-14')
const k = (x) => ev.filter((e) => e.k === x).length
assert.equal(k('trainOut'), 3); assert.equal(k('trainIn'), 1); assert.equal(k('eatDay'), 1); assert.equal(k('streak3'), 1)
const outOnly = pointsLedger(input, { ...cfg, streak3Outside: true }, '2026-11-14')
assert.equal(outOnly.filter((e) => e.k === 'streak3').length, 1)
const sum = pointsSummary(input, cfg)
assert.equal(sum.week, 3 * cfg.values.trainOut + cfg.values.trainIn + cfg.values.eatDay + cfg.values.streak3)
assert.equal(sharePoints({ points: sum }, 'week', T), sum.week)
assert.equal(sharePoints({ points: sum }, 'week', '2026-11-28'), 0, 'stale week reads 0')
assert.equal(sharePoints({ streaks: { week: { score: 7 } } }), 7, 'old shares still readable')
assert.equal(pointsLedger(input, normalizePoints({ v: 1, values: { trainOut: 0 } }), '2026-11-14').filter((e) => e.k === 'trainOut').length, 0, 'an emptied wheel awards nothing')
console.log('game ok', g.xp, 'level', g.level.level, '· points ok', sum.week)
