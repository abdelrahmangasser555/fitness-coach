import assert from 'node:assert/strict'
import { adjustRest, gameFromEntries, levelOf, placeOf, ranksFor } from '../app/src/lib/game.ts'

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
assert.ok(g.xp >= 50 + 20 + 25 + 30 + 40, `xp ${g.xp}`)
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
console.log('game ok', g.xp, 'level', g.level.level)
