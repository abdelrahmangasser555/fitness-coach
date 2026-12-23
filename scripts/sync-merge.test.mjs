// Unit tests for deterministic 3-way field/item-level sync merge and safeCursor clock-skew handling.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mergeValue, safeCursor, isConflictProneKey } from '../app/src/lib/sync-merge.ts'

test('reproduces & fixes lost coach verification (meal ed76g8fb3g) when user logs another meal same day', () => {
  const base = {
    location: 'home',
    meals: [
      { id: 'ed76g8fb3g', time: '09:00', title: 'Eggs & toast', status: 'pending', photo: 'blob1' },
    ],
    workouts: [],
  }
  // Coach verifies ed76g8fb3g on server
  const remote = {
    location: 'home',
    meals: [
      {
        id: 'ed76g8fb3g',
        time: '09:00',
        title: 'Eggs & toast',
        status: 'analysed',
        verified: true,
        kcal: 420,
        protein: 28,
        carbs: 34,
        fat: 18,
        fibre: 4,
        reviewNote: 'Solid breakfast',
        verifiedAt: '2026-12-23T09:30:00.000Z',
        photo: 'blob1',
      },
    ],
    workouts: [],
  }
  // User offline (or stale snapshot) logs a second meal on the same day
  const local = {
    location: 'home',
    meals: [
      { id: 'ed76g8fb3g', time: '09:00', title: 'Eggs & toast', status: 'pending', photo: 'blob1' },
      { id: 'meal2', time: '14:00', title: 'Grilled chicken', status: 'pending', photo: 'blob2' },
    ],
    workouts: [],
  }

  const merged = mergeValue('day:2026-12-23', base, local, remote)
  assert.equal(merged.meals.length, 2)
  const m1 = merged.meals.find((m) => m.id === 'ed76g8fb3g')
  const m2 = merged.meals.find((m) => m.id === 'meal2')
  assert.ok(m1, 'first meal kept')
  assert.ok(m2, 'second meal kept')
  assert.equal(m1.verified, true, 'coach verification MUST NOT be overwritten')
  assert.equal(m1.status, 'analysed')
  assert.equal(m1.kcal, 420)
  assert.equal(m1.protein, 28)
  assert.equal(m1.reviewNote, 'Solid breakfast')
  assert.equal(m2.title, 'Grilled chicken')
})

test('coach photoRemoved on meal is preserved when user edits another field', () => {
  const base = { meals: [{ id: 'm1', title: 'Lunch', photo: 'bad-blob', status: 'pending' }], workouts: [] }
  const remote = {
    meals: [{ id: 'm1', title: 'Lunch', status: 'analysed', verified: false, rejected: true, reviewNote: 'Not food', photoRemoved: { at: '2026-12-23T10:00:00Z', reason: 'Not food' } }],
    workouts: [],
  }
  const local = { meals: [{ id: 'm1', title: 'Lunch (updated)', photo: 'bad-blob', status: 'pending' }], workouts: [] }
  const merged = mergeValue('day:2026-12-23', base, local, remote)
  assert.equal(merged.meals[0].photo, undefined)
  assert.equal(merged.meals[0].rejected, true)
  assert.equal(merged.meals[0].title, 'Lunch (updated)')
})

test('two devices logging different meals on the same day offline merge cleanly', () => {
  const base = { meals: [], workouts: [] }
  const devA = { meals: [{ id: 'a1', title: 'Oats' }], workouts: [] }
  const devB = { meals: [{ id: 'b1', title: 'Salad' }], workouts: [] }
  const merged = mergeValue('day:2026-12-23', base, devA, devB)
  assert.deepEqual(merged.meals.map((m) => m.id).sort(), ['a1', 'b1'])
})

test('body snap merges user weightKg with coach verification', () => {
  const base = { date: '2026-12-23', photos: ['p1'] }
  const remote = { date: '2026-12-23', photos: ['p1'], verified: true, verifiedAt: '2026-12-23T08:00:00Z' }
  const local = { date: '2026-12-23', photos: ['p1', 'p2'], weightKg: 81.4 }
  const merged = mergeValue('body:2026-12-23', base, local, remote)
  assert.equal(merged.verified, true)
  assert.equal(merged.weightKg, 81.4)
  assert.deepEqual(merged.photos, ['p1', 'p2'])
})

test('profile merges coach targets/drive with user weightKg and reminders', () => {
  const base = { name: 'Gasser', weightKg: 82, targets: { kcal: 2200, protein: 160 } }
  const remote = { name: 'Gasser', weightKg: 82, targets: { kcal: 2100, protein: 170, setBy: 'coach' }, drive: { root: { id: 'd1' } } }
  const local = { name: 'Gasser', weightKg: 80.5, targets: { kcal: 2200, protein: 160 }, reminders: { enabled: true } }
  const merged = mergeValue('profile', base, local, remote)
  assert.equal(merged.weightKg, 80.5)
  assert.equal(merged.reminders.enabled, true)
  assert.equal(merged.targets.kcal, 2100)
  assert.equal(merged.targets.protein, 170)
  assert.deepEqual(merged.drive, { root: { id: 'd1' } })
})

test('session merges user finish state with coach verification', () => {
  const base = { id: 's1', date: '2026-12-23', exercises: [{ id: 'e1', done: false }] }
  const remote = { id: 's1', date: '2026-12-23', exercises: [{ id: 'e1', done: false }], verified: true, reviewNote: 'Great form' }
  const local = { id: 's1', date: '2026-12-23', exercises: [{ id: 'e1', done: true }], endedAt: '2026-12-23T18:00:00Z' }
  const merged = mergeValue('session:s1', base, local, remote)
  assert.equal(merged.verified, true)
  assert.equal(merged.reviewNote, 'Great form')
  assert.equal(merged.endedAt, '2026-12-23T18:00:00Z')
  assert.equal(merged.exercises[0].done, true)
})

test('safeCursor subtracts overlap window for clock skew', () => {
  assert.equal(safeCursor('2026-12-23T10:00:00.000Z', 60_000), '2026-12-23T09:59:00.000Z')
  assert.equal(safeCursor(null), null)
  assert.equal(safeCursor('not-a-date'), null)
  assert.equal(isConflictProneKey('day:2026-12-23'), true)
  assert.equal(isConflictProneKey('profile'), true)
  assert.equal(isConflictProneKey('cmsg:123'), false)
})
