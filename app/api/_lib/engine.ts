// Coach command engine. Same command names and JSON shapes as scripts/coach.mjs, reading Firestore.
import { admin, db } from './admin.ts'
import { pushTo } from './push.ts'
import { bagFromRoot, loadBag, loadColsInto, loadKeysInto, putKey, val, type Bag } from './state.ts'
import * as L from '../../src/lib/logic.ts'
import * as T from '../../src/lib/training.ts'
import * as P from '../../src/lib/pantry.ts'
import { normalizePoints, sharePoints } from '../../src/lib/points.ts'

type Flags = Record<string, string | boolean | undefined>
const today = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(now)
const nowHM = (now = new Date()) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: false }).format(now)
const uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4)
const canon = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '')
const readJson = (s: string) => JSON.parse(s)
const QUIET = (k: string) => /^(push:|nlog:|nack:|loc:|coach:|chat:read$|notif:read$|train:active$|patterns$)/.test(k)

function flag(flags: Flags, n: string, d?: string) { const v = flags[n]; return v === undefined || v === true ? d : String(v) }
function bool(flags: Flags, n: string) { return flags[n] === true || flags[n] === 'true' }

const dayKeys = (S: Bag) => Object.keys(S.state).filter((k) => k.startsWith('day:') && S.state[k].v).sort()
const startDate = (S: Bag, p: any) => [p?.startDate, ...Object.keys(S.state).filter((k) => (k.startsWith('day:') || k.startsWith('body:')) && S.state[k].v).map((k) => k.split(':')[1])].filter(Boolean).sort()[0] || today()
function streaksOf(S: Bag, t = today()) {
  const p = val(S, 'profile') as any
  const base = p?.targets?.kcal ?? L.autoTargets(p || {}).kcal
  return L.allStreaks({ today: t, start: startDate(S, p), day: (d) => val(S, `day:${d}`) as any, body: (d) => val(S, `body:${d}`) as any, kcalTarget: (d) => (val(S, `plan:${d}`) as any)?.targets?.kcal ?? base })
}
const brief = (st: any) => ({ gym: { days: st.gym.days, sessions: st.gym.sessions, pending: st.gym.pending, alive: st.gym.alive, atRisk: st.gym.atRisk, daysLeft: st.gym.daysLeft, best: st.gym.best, last: st.gym.last, doneToday: st.gym.doneToday }, snap: { days: st.snap.days, pending: st.snap.pending, alive: st.snap.alive, atRisk: st.snap.atRisk, doneToday: st.snap.doneToday, best: st.snap.best }, food: { weeks: st.food.weeks, best: st.food.best, atRisk: st.food.atRisk, current: st.food.current } })
const sessionsOf = (S: Bag, days = 30) => { const from = L.addDays(today(), -days); return Object.keys(S.state).filter((k) => k.startsWith('session:') && S.state[k].v && (S.state[k].v as any).date >= from).map((k) => S.state[k].v as any).sort((a, b) => b.startedAt.localeCompare(a.startedAt)) }
const sessionBrief = (x: any) => ({ id: x.id, date: x.date, place: x.place, workout: x.workout, title: x.title, startedAt: x.startedAt, endedAt: x.endedAt ?? null, minutes: x.minutes ?? null, kcal: x.kcal ?? null, status: x.endedAt ? T.sessionV(x) : 'active', ...T.sessionStats(x), photos: x.proof?.photos ?? [], text: x.proof?.text || null, foods: x.foods ?? [], note: x.note || null, reviewNote: x.reviewNote || null, exercises: x.exercises })
const chatMsgs = (S: Bag) => Object.keys(S.state).filter((k) => k.startsWith('cmsg:') && S.state[k].v).map((k) => S.state[k].v as any).sort((a, b) => a.at.localeCompare(b.at))
const chatAnswered = (S: Bag) => (val(S, 'coach:chat') as any)?.answered || ''
const chatPending = (S: Bag) => chatMsgs(S).filter((m) => m.from === 'me' && m.at > chatAnswered(S))
function langOf(text: string) {
  if (/[\u0600-\u06FF]/.test(text)) return 'ar'
  if (/\b(3|7|2|5)\w|\b(el|al|mesh|msh|bas|keda|kda|ya)\b/i.test(text)) return 'franco'
  return 'en'
}
function findItem(S: Bag, id: string) {
  if (id.startsWith('session:')) { const x = val(S, id) as any; return x ? { type: 'session', key: id, date: x.date, v: x } : null }
  if (id.startsWith('snap:')) { const x = val(S, `body:${id.slice(5)}`) as any; return x ? { type: 'snap', key: `body:${id.slice(5)}`, date: id.slice(5), v: x } : null }
  for (const k of dayKeys(S)) {
    const v = val(S, k) as any
    const meal = (v.meals || []).find((m: any) => m.id === id)
    if (meal) return { type: 'meal', key: k, date: k.slice(4), v, item: meal }
    const gym = (v.gym || []).find((g: any) => g.id === id)
    if (gym) return { type: 'gym', key: k, date: k.slice(4), v, item: gym }
  }
  return null
}
function unverifiedOf(S: Bag, days = 21) {
  const from = L.addDays(today(), -days); const items: any[] = []
  for (const k of Object.keys(S.state)) {
    const v = S.state[k].v as any; if (!v) continue
    if (k.startsWith('day:') && k.slice(4) >= from) {
      for (const m of v.meals || []) if (m.status === 'pending' || (!m.verified && !m.rejected && m.status !== 'analysed')) items.push({ id: m.id, type: 'meal', date: k.slice(4) })
      for (const g of v.gym || []) if (!g.verified && !g.rejected) items.push({ id: g.id, type: 'gym', date: k.slice(4) })
    }
    if (k.startsWith('body:') && k.slice(5) >= from && v.photos?.length && !v.verified && !v.rejected) items.push({ id: `snap:${k.slice(5)}`, type: 'snap', date: k.slice(5) })
    if (k.startsWith('session:') && v.endedAt && v.date >= from && T.sessionV(v) === 'pending') items.push({ id: k, type: 'session', date: v.date })
  }
  return items
}

const threadId = (a: string, b: string) => { const [x, y] = [canon(a), canon(b)].sort(); return `DM_${x}_${y}` }
const coupleId = (a: string, b: string) => [canon(a), canon(b)].sort().join('_')
const slim = (x: any) => x && !x.deleted && { name: x.name, sex: x.sex, coachName: x.coachName, at: x.at, date: x.date, shares: x.shares, streaks: x.streaks, gym: x.gym, food: x.food, weight: x.weight, location: x.location, points: x.points ? { week: x.points.week, month: x.points.month, ws: x.points.ws, ms: x.points.ms, total: x.points.total, ps: x.points.ps, pe: x.points.pe, period: x.points.period } : undefined, avatar: x.avatar ? 'image' : undefined, snaps: x.snaps ? { last: x.snaps.last, count: x.snaps.count, thumb: x.snaps.thumb ? 'image' : undefined } : undefined }

const cairoDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
/** Points for the space's current period (falls back to a pre-Points weekly score on a default week). */
const pts = (s: any, cfg?: unknown) => sharePoints(s, cairoDay(), normalizePoints(cfg))
async function sharesOf(col: string, id: string) {
  const qs = await db.collection(`${col}/${id}/shares`).get()
  return qs.docs.map((d) => d.data())
}
async function togetherOf(S: Bag) {
  const p = (val(S, 'profile') as any) || {}
  const code = S.code
  const inbox = await db.collection(`inboxes/${canon(code)}/requests`).get().catch(() => null)
  const requests = (inbox?.docs || []).map((d) => d.data()).filter((r) => r.from !== p.couple?.code).map((r) => ({ name: r.name, sex: r.sex ?? null, at: r.at }))
  let couple: any = null
  if (p.couple?.code) {
    const id = coupleId(code, p.couple.code)
    const [list, parent] = await Promise.all([sharesOf('couples', id).catch(() => []), db.doc(`couples/${id}`).get().then((d) => d.data()).catch(() => null)])
    const mine = list.find((s) => canon(s.code || '') === canon(code))
    const theirs = list.find((s) => canon(s.code || '') === canon(p.couple.code))
    couple = { status: theirs?.deleted ? 'left' : p.couple.status === 'active' || (theirs && !theirs.deleted) ? 'active' : 'pending', name: theirs?.name ?? p.couple.name ?? null, sex: p.couple.sex ?? null, since: p.couple.since, iShare: !!(mine && !mine.deleted), partner: slim(theirs) ?? null, points: parent?.points }
  }
  let family: any = null
  if (p.family?.code) {
    const fam = await db.doc(`families/${canon(p.family.code)}`).get()
    const list = await sharesOf('families', canon(p.family.code)).catch(() => [])
    family = { name: fam.data()?.name ?? p.family.name ?? 'Family', owner: !!p.family.owner, points: fam.data()?.points, iShare: list.some((s) => canon(s.code || '') === canon(code) && !s.deleted), members: list.filter((s) => canon(s.code || '') !== canon(code) && !s.deleted).map(slim) }
  }
  const groups: any[] = []
  for (const g of p.groups || []) {
    const id = canon(g.code)
    const meta = (await db.doc(`groups/${id}`).get()).data() || {}
    const roles = await db.collection(`groups/${id}/roles`).get().catch(() => null)
    const role = (c: string) => roles?.docs.find((d) => d.id === canon(c))?.data() || {}
    const list = await sharesOf('groups', id).catch(() => [])
    const members = list.filter((s) => !s.deleted && !role(s.code).kicked).map((s) => ({ me: canon(s.code) === canon(code), admin: canon(meta.by || '') === canon(s.code) || !!role(s.code).admin, competing: role(s.code).plays !== false, ...slim(s) }))
    const ranked = members.filter((m) => m.competing).sort((a, b) => (pts(b, meta.points) ?? -1) - (pts(a, meta.points) ?? -1) || (b.streaks?.gym?.days ?? -1) - (a.streaks?.gym?.days ?? -1))
    const mine = role(code)
    groups.push({ name: meta.name ?? g.name ?? 'Group', desc: meta.desc || null, tier: meta.tier || 'C', creator: canon(meta.by || '') === canon(code), admin: canon(meta.by || '') === canon(code) || !!mine.admin, competing: mine.plays !== false, removed: !!mine.kicked, myRank: ranked.findIndex((m) => m.me) + 1 || null, size: members.length, leaderboard: ranked.map((m, i) => ({ rank: i + 1, name: m.me ? 'You' : m.name, weekScore: pts(m, meta.points), points: pts(m, meta.points), gymDays: m.streaks?.gym?.days ?? null, trainingNow: !!m.gym?.active })), members: members.filter((m) => !m.me) })
  }
  return { sex: p.sex ?? null, canLink: !!p.sex, requests, couple, family, groups }
}
const togetherBrief = (t: any) => ({ canLink: t.canLink, requests: t.requests.length, couple: t.couple && { status: t.couple.status, name: t.couple.name, gymDays: t.couple.partner?.streaks?.gym.days, trainingNow: t.couple.partner?.gym?.active, kcal: t.couple.partner?.food?.kcal, kcalTarget: t.couple.partner?.food?.target, location: t.couple.partner?.location?.now, updated: t.couple.partner?.at }, family: t.family && { name: t.family.name, members: t.family.members.map((m: any) => ({ name: m.name, gymDays: m.streaks?.gym.days, weekScore: pts(m, t.family.points), points: pts(m, t.family.points), kcal: m.food?.kcal, trainingNow: m.gym?.active })) }, groups: (t.groups || []).map((g: any) => ({ name: g.name, tier: g.tier, admin: g.admin, competing: g.competing, myRank: g.myRank, size: g.size, top: g.leaderboard.slice(0, 3) })) })

async function chatMediaOf(S: Bag) {
  const p = (val(S, 'profile') as any) || {}
  const peers: { code: string; name: string }[] = []
  if (p.couple?.code) peers.push({ code: p.couple.code, name: p.couple.name || 'Partner' })
  if (p.family?.code) {
    const list = await sharesOf('families', canon(p.family.code)).catch(() => [])
    for (const s of list) if (s.code && canon(s.code) !== canon(S.code) && !s.deleted) peers.push({ code: s.code, name: s.name || 'Family' })
  }
  const items: any[] = []
  const drive = (S.root.drive || {}) as any
  const target = (kind: string) => ({ path: `Fitness Coach/${p.name || S.id}/${kind}`, sub: kind, folderId: drive[kind] || null, parentId: drive.folder || null })
  for (const peer of peers) {
    const id = threadId(S.code, peer.code)
    const msgs = await db.collection(`threads/${id}/messages`).get().catch(() => null)
    const filed = await db.collection(`threads/${id}/drive`).get().catch(() => null)
    const done = new Set((filed?.docs || []).map((d) => d.id))
    for (const d of msgs?.docs || []) {
      const m = d.data()
      // deleted messages carry no media; disappearing ones that ran out are skipped (the cron removes them)
      if (m.deletedAt || (m.exp && m.exp <= new Date().toISOString())) continue
      if (m.kind === 'media' && m.media && canon(m.from || '') === canon(S.code) && !done.has(m.id)) {
        items.push({ ref: `t:${id}:m:${m.id}`, kind: m.media.kind, mime: m.media.mime, bytes: m.media.bytes, at: m.at, with: peer.name, target: { ...target('chatMedia'), file: `${(m.at || '').slice(0, 10)} ${m.media.kind} ${m.id.slice(-5)}.jpg` } })
      }
    }
  }
  return { items }
}

async function bytesOf(paths: string[]) {
  const { getObject } = await import('./media.ts')
  const parts: Buffer[] = []
  for (const p of paths || []) {
    const buf = await getObject(p)
    if (buf) parts.push(buf)
  }
  return Buffer.concat(parts)
}

async function notifyUser(S: Bag, title: string, body: string, url: string) {
  if (S.id.startsWith('legacy:')) return false
  const r = await pushTo(S.id, { title, body, url, tag: 'coach' })
  return r.some((x) => x.ok)
}

const inWin = (t: string, at: string, len = 90) => { const [h, m] = at.split(':').map(Number); const [H, M] = t.split(':').map(Number); const diff = H * 60 + M - (h * 60 + m); return diff >= 0 && diff < len }

type ReminderJob = [string, string, boolean, string, string, string]
function buildReminderJobs(
  p: any,
  plan: any,
  body: any,
  trained: boolean,
  gymOk: boolean,
  st: { gym: { days: number; atRisk: boolean }; snap: { days: number; atRisk: boolean } },
): ReminderJob[] {
  return [
    ['photo', plan.photo, !body?.photos?.length, 'Daily snap', st.snap.days ? `Keep your ${st.snap.days}-day snap streak going.` : 'Snap today’s progress photo.', '#/progress?photo=1'],
    ['workout', plan.workout, !trained && gymOk, st.gym.atRisk ? 'Gym streak at risk' : 'Time to train', st.gym.atRisk ? `Train today or your ${st.gym.days}-day gym streak resets.` : 'Your session is ready. Even 20 minutes counts.', '#/today?train=1'],
    ['streak', plan.streakCheck, (st.gym.atRisk && !trained) || (st.snap.atRisk && !body?.photos?.length), 'Streak at risk', st.gym.atRisk && !trained ? 'A quick session still counts tonight.' : 'One photo saves your snap streak.', '#/today'],
    ...(p.reminders.meals || []).map((m: string, i: number) => [`meal${i}`, m, true, 'Log your meals', 'What did you eat? Just snap it.', '#/food?add=1'] as ReminderJob),
  ]
}

export async function runReminders(S: Bag, opts: { dry?: boolean; force?: boolean; now?: Date } = {}) {
  const p = val(S, 'profile') as any
  if (!p?.reminders?.enabled) return { skipped: 'reminders off' }
  const d = today(opts.now), t = nowHM(opts.now)
  const sent = ((val(S, 'remind:sent') as any) || {})
  const sentToday = sent._d === d ? sent : { _d: d }
  const day = (val(S, `day:${d}`) as any) || { meals: [], workouts: [] }
  const body = val(S, `body:${d}`) as any
  const habits = (val(S, 'coach:habits') as any) || null
  const timing = val(S, 'coach:timing') as any
  const plan = L.applyTiming(L.habitPlan(L.reminderPlan(p.reminders, val(S, 'patterns') as any, d), habits), timing, d) as any
  const st = streaksOf(S, d)
  const here = L.currentLoc(val(S, `loc:${d}`) as any)?.state ?? day.location
  const trained = !!((day.workouts || []).length || (day.gym || []).length || val(S, 'train:active'))
  const gymOk = plan.source === 'fixed' || here === 'home'
  const jobs = buildReminderJobs(p, plan, body, trained, gymOk, st)
  const log = ((val(S, `nlog:${d}`) as any[]) || []).slice()
  const sentOut: any[] = []
  for (const [k, at, need, title, body2, url] of jobs) {
    if (!need || sentToday[k]) continue
    if (!(opts.force || inWin(t, at))) continue
    const n = 'n' + uid()
    if (!opts.dry) await notifyUser(S, title, body2, `${url}${url.includes('?') ? '&' : '?'}n=${n}`)
    sentToday[k] = { at: new Date().toISOString(), n, t }
    log.push({ id: n, k, at: new Date().toISOString(), follow: false, title, devices: 1 })
    sentOut.push({ k, title, dry: !!opts.dry })
  }
  if (!opts.dry && sentOut.length) {
    await putKey(S, 'remind:sent', sentToday, 'coach')
    await putKey(S, `nlog:${d}`, log.slice(-40), 'coach')
  }
  return { now: t, date: d, plan, sent: sentOut, streaks: brief(st) }
}

/**
 * Low-read reminder runner for the 15-minute cron. Reads only the 4 state docs needed to compute the schedule;
 * when no job is due in this window, exits immediately without loading any subcollection history.
 */
export async function runCronReminders(id: string, root: Record<string, any>, opts: { dry?: boolean; force?: boolean; now?: Date } = {}) {
  const p = root.profile as any
  if (!p?.reminders?.enabled) return { skipped: 'reminders off', sent: [] as any[] }
  const d = today(opts.now), t = nowHM(opts.now)
  const S = bagFromRoot(id, root)
  await loadKeysInto(S, ['remind:sent', 'patterns', 'coach:habits', 'coach:timing'])
  const sent = ((val(S, 'remind:sent') as any) || {})
  const sentToday = sent._d === d ? sent : { _d: d }
  const habits = (val(S, 'coach:habits') as any) || null
  const timing = val(S, 'coach:timing') as any
  const plan = L.applyTiming(L.habitPlan(L.reminderPlan(p.reminders, val(S, 'patterns') as any, d), habits), timing, d) as any
  const schedule: [string, string][] = [
    ['photo', plan.photo],
    ['workout', plan.workout],
    ['streak', plan.streakCheck],
    ...(p.reminders.meals || []).map((m: string, i: number) => [`meal${i}`, m] as [string, string]),
  ]
  const dueKeys = new Set(schedule.filter(([k, at]) => !sentToday[k] && (opts.force || inWin(t, at))).map(([k]) => k))
  if (!dueKeys.size) return { now: t, date: d, plan, sent: [] as any[] }

  const needPhoto = dueKeys.has('photo')
  const needWorkout = dueKeys.has('workout')
  const needStreak = dueKeys.has('streak')
  const todayKeys: string[] = []
  if (needPhoto || needStreak) todayKeys.push(`body:${d}`)
  if (needWorkout || needStreak) todayKeys.push(`day:${d}`, `loc:${d}`, 'train:active')
  if (todayKeys.length) await loadKeysInto(S, todayKeys)

  const day = (val(S, `day:${d}`) as any) || { meals: [], workouts: [] }
  const body = val(S, `body:${d}`) as any
  const here = L.currentLoc(val(S, `loc:${d}`) as any)?.state ?? day.location
  const trained = !!((day.workouts || []).length || (day.gym || []).length || val(S, 'train:active'))
  const gymOk = plan.source === 'fixed' || here === 'home'

  const needSnapStreak = (needPhoto || needStreak) && !body?.photos?.length
  const needGymStreak = (needWorkout && !trained && gymOk) || (needStreak && !trained)
  const colsNeeded: string[] = []
  if (needSnapStreak) colsNeeded.push('snaps')
  if (needGymStreak) colsNeeded.push('days')
  if (colsNeeded.length) await loadColsInto(S, colsNeeded)

  const base = p?.targets?.kcal ?? L.autoTargets(p || {}).kcal
  const streakInput = {
    today: d,
    start: startDate(S, p),
    day: (x: string) => val(S, `day:${x}`) as any,
    body: (x: string) => val(S, `body:${x}`) as any,
    kcalTarget: () => base,
  }
  const st = {
    gym: needGymStreak ? L.gymStreak(streakInput) : { days: 0, atRisk: false },
    snap: needSnapStreak ? L.snapStreak(streakInput) : { days: 0, atRisk: false },
  }

  const jobs = buildReminderJobs(p, plan, body, trained, gymOk, st)
  const ready = jobs.filter(([k, at, need]) => need && !sentToday[k] && (opts.force || inWin(t, at)))
  if (!ready.length) return { now: t, date: d, plan, sent: [] as any[] }

  await loadKeysInto(S, [`nlog:${d}`])
  const log = ((val(S, `nlog:${d}`) as any[]) || []).slice()
  const sentOut: any[] = []
  for (const [k, , , title, body2, url] of ready) {
    const n = 'n' + uid()
    if (!opts.dry) await notifyUser(S, title, body2, `${url}${url.includes('?') ? '&' : '?'}n=${n}`)
    sentToday[k] = { at: new Date().toISOString(), n, t }
    log.push({ id: n, k, at: new Date().toISOString(), follow: false, title, devices: 1 })
    sentOut.push({ k, title, dry: !!opts.dry })
  }
  if (!opts.dry && sentOut.length) {
    await putKey(S, 'remind:sent', sentToday, 'coach')
    await putKey(S, `nlog:${d}`, log.slice(-40), 'coach')
  }
  return { now: t, date: d, plan, sent: sentOut }
}
async function reactTo(S: Bag, m: any, r: string, quiet: boolean) {
  const at = new Date().toISOString()
  await putKey(S, `creact:${m.id}`, { r, at }, 'coach')
  const coach = ((val(S, 'profile') as any)?.coachName || 'Coach').trim()
  const pushed = quiet ? false : await notifyUser(S, coach, `${r === 'like' ? '👍' : '👎'} ${m.text || ''}`.trim(), '#/talk')
  return { pushed }
}

export async function dispatch(cmd: string, bag: Bag | null, args: string[], flags: Flags, extra: { mark?: string[] } = {}): Promise<unknown> {
  const need = () => { if (!bag) throw new Error('pass --user or --sid'); return bag }
  switch (cmd) {
    case 'keys': { const S = need(); return Object.keys(S.state).filter((k) => S.state[k].v != null).sort() }
    case 'dump': { const S = need(); const o: Record<string, unknown> = {}; for (const k of Object.keys(S.state).sort()) if (S.state[k].v != null) o[k] = S.state[k].v; return o }
    case 'get': return val(need(), args[0]) ?? null
    case 'history': {
      const S = need()
      const qs = await db.collection(`${S.path}/history`).where('key', '==', args[0]).get()
      const rows = qs.docs.map((d) => ({ at: d.data().at, d: d.data().by, v: d.data().v })).sort((a, b) => String(a.at).localeCompare(String(b.at)))
      if (!rows.length && val(S, args[0]) != null) return [{ at: S.state[args[0]].t, d: S.state[args[0]].d, v: val(S, args[0]) }]
      return rows
    }
    case 'put': { const S = need(); return { id: await putKey(S, args[0], readJson(args[1])) } }
    case 'del': { const S = need(); return { id: await putKey(S, args[0], null) } }
    case 'pending': {
      const S = need(); const meals: any[] = []; const blobs: any[] = []
      for (const k of Object.keys(S.state)) {
        const v = S.state[k].v as any; if (!v) continue
        if (k.startsWith('day:')) for (const m of v.meals || []) if (m.status === 'pending') meals.push({ date: k.slice(4), ...m })
        if (k.startsWith('blob:') && v.drive?.status !== 'done') blobs.push({ id: v.id, kind: v.kind, date: v.date, pose: v.pose, bytes: v.bytes, createdAt: v.createdAt, storage: v.chunks, target: { path: `Fitness Coach/${(val(S, 'profile') as any)?.name || S.id}/${v.kind}`, folderId: (S.root.drive || {})[v.kind] || null, parentId: S.root.drive?.folder || null } })
      }
      const sessions = sessionsOf(S, 14).filter((x) => !x.endedAt || T.sessionV(x) === 'pending').map((x) => ({ id: `session:${x.id}`, date: x.date, place: x.place, title: x.title, status: x.endedAt ? 'pending' : 'active', photos: x.proof?.photos ?? [], text: x.proof?.text || null }))
      const { signGet } = await import('./media.ts')
      const urls = await signGet(blobs.flatMap((b) => [...(b.storage || []), ...(b.thumb || [])]).filter(Boolean))
      for (const b of blobs) b.signedUrls = Object.fromEntries([...(b.storage || []), ...(b.thumb || [])].filter(Boolean).map((k: string) => [k, urls[k]?.url || null]))
      return { meals, blobs, sessions, unverified: unverifiedOf(S).length, pendingChat: chatPending(S).length, now: new Date().toISOString() }
    }
    case 'export-blob': {
      const S = need(); const m = val(S, `blob:${args[0]}`) as any; if (!m) throw new Error('no such blob')
      const buf = await bytesOf(bool(flags, 'thumb') ? m.thumb : m.chunks)
      return { base64: buf.toString('base64'), bytes: buf.length, kind: m.kind, date: m.date, pose: m.pose }
    }
    case 'import-image': {
      const S = need(); const buf = Buffer.from(args[0], 'base64'); const kind = flag(flags, 'kind', 'body'); const date = flag(flags, 'date', today()); const id = uid()
      const { putObject } = await import('./media.ts')
      const full = `users/${S.id}/media/${id}-full.jpg`; const thumb = `users/${S.id}/media/${id}-thumb.jpg`
      await putObject(full, buf, 'image/jpeg'); await putObject(thumb, buf, 'image/jpeg')
      const meta = { id, kind, mime: 'image/jpeg', w: 0, h: 0, bytes: buf.length, chunks: [full], thumb: [thumb], date, pose: flag(flags, 'pose'), drive: { status: 'pending' }, createdAt: new Date().toISOString() }
      await putKey(S, `blob:${id}`, meta)
      if (kind === 'body') { const b = (val(S, `body:${date}`) as any) || { date, photos: [] }; b.photos = [...(b.photos || []), id]; await putKey(S, `body:${date}`, b) }
      return { id, chunks: 1, bytes: buf.length }
    }
    case 'mark-drive': { const S = need(); const m = val(S, `blob:${args[0]}`) as any; if (!m) throw new Error('no such blob'); m.drive = { status: 'done', fileId: args[1], link: args[2] }; return { id: await putKey(S, `blob:${args[0]}`, m) } }
    case 'meal-update': {
      const S = need(); const [date, mealId, json] = args; const d = val(S, `day:${date}`) as any; if (!d) throw new Error('no day'); const patch = readJson(json)
      d.meals = d.meals.map((m: any) => m.id === mealId ? { ...m, ...patch, status: patch.status || 'analysed', verified: patch.verified ?? true, rejected: patch.verified === false ? true : undefined, verifiedAt: new Date().toISOString() } : m)
      return { id: await putKey(S, `day:${date}`, d) }
    }
    case 'note': {
      const S = need(); const kind = flag(flags, 'kind', 'tip'); const mood = flag(flags, 'mood', ({ win: 'proud', warn: 'fedup', plan: 'thinking' } as any)[kind!] || 'happy'); const quiet = bool(flags, 'quiet')
      const n = ((val(S, 'coach:notes') as any[]) || []).slice(); n.push({ id: uid(), date: today(), at: new Date().toISOString(), title: args[0], body: args[1], kind, mood })
      const id = await putKey(S, 'coach:notes', n.slice(-30))
      const coach = ((val(S, 'profile') as any)?.coachName || 'Coach').trim()
      return { id, pushed: quiet ? false : await notifyUser(S, `${coach}: ${args[0]}`, String(args[1] || '').slice(0, 160), '#/talk') }
    }
    case 'chat': {
      const S = need(); const p = (val(S, 'profile') as any) || {}; const pend = chatPending(S); const all = chatMsgs(S)
      return { coach: p.coachName || 'Coach', user: (p.name || '').split(' ')[0] || null, lang: langOf(pend.map((m) => m.text).filter(Boolean).join(' ') || all.filter((m) => m.from === 'me').slice(-3).map((m) => m.text).join(' ')), unanswered: pend.map((m) => ({ id: m.id, at: m.at, text: m.text || null, image: m.image || null })), recent: all.slice(-14).map((m) => ({ id: m.id, from: m.from, at: m.at, text: m.text || null, image: m.image || null, mood: m.mood || undefined, reaction: (val(S, `creact:${m.id}`) as any)?.r })), moods: ['happy', 'proud', 'thinking', 'lazy', 'fedup', 'mad', 'sad'], answered: chatAnswered(S) || null, pendingChat: pend.length }
    }
    case 'chat-reply': {
      const S = need(); const text = args[0]; if (!text) throw new Error('chat-reply "<text>"')
      const mood = flag(flags, 'mood', 'happy'); const quiet = bool(flags, 'quiet'); const at = new Date().toISOString()
      const id = Date.now().toString(36).padStart(9, '0') + '-c' + uid().slice(0, 4)
      const react = flag(flags, 'react'); let reacted: any = null
      if (react) { const pend = chatPending(S); const m = pend[pend.length - 1] || chatMsgs(S).filter((x) => x.from === 'me').pop(); if (m) { await reactTo(S, m, react, true); reacted = { msg: m.id, r: react } } }
      await putKey(S, `cmsg:${id}`, { id, from: 'coach', text, at, kind: 'text', mood }); await putKey(S, 'coach:chat', { answered: at })
      await db.doc(S.path).set({ signal: { ...(S.root.signal || {}), chat: 0, open: true, at } }, { merge: true })
      const coach = ((val(S, 'profile') as any)?.coachName || 'Coach').trim()
      return { id, at, ...(reacted ? { reacted } : {}), pushed: quiet ? false : await notifyUser(S, coach, text.slice(0, 160), '#/talk') }
    }
    case 'react': {
      const S = need(); const r = args[1]; if (!['like', 'dislike'].includes(r)) throw new Error('react <msgId|last> like|dislike')
      const mine = chatMsgs(S).filter((m) => m.from === 'me'); const m = args[0] === 'last' ? mine[mine.length - 1] : mine.find((x) => x.id === args[0])
      if (!m) throw new Error('no such user message')
      return { msg: m.id, r, ...(await reactTo(S, m, r, bool(flags, 'quiet'))) }
    }
    case 'chat-media': { const r = await chatMediaOf(need()); return { count: r.items.length, items: r.items, then: 'export-chat-media <ref> <file> → upload to target folder → mark-chat-media <ref> <fileId> <link>' } }
    case 'export-chat-media': {
      const S = need(); const [, tid, , mid] = args[0].split(':'); const msg = (await db.doc(`threads/${tid}/messages/${mid}`).get()).data()
      if (!msg?.media) throw new Error(msg?.deletedAt ? 'message deleted by its sender' : 'no such media')
      const buf = await bytesOf(msg.media.chunks)
      return { base64: buf.toString('base64'), bytes: buf.length, kind: msg.media.kind, mime: msg.media.mime, user: S.id }
    }
    case 'mark-chat-media': {
      const [, tid, kind, mid] = args[0].split(':')
      await db.doc(`threads/${tid}/drive/${kind === 'mem' ? mid : mid}`).set({ fileId: args[1], link: args[2], at: new Date().toISOString() })
      return { id: args[0] }
    }
    case 'users-scan': { const qs = await db.collection('users').get(); return { added: qs.docs.filter((d) => d.data().signal?.hello).map((d) => ({ u: d.id.slice(0, 8), name: d.data().profile?.name || null })), users: qs.size } }
    case 'plan': { const S = need(); const p = readJson(args[1]); p.date = args[0]; p.by = 'coach'; p.updatedAt = new Date().toISOString(); return { id: await putKey(S, `plan:${args[0]}`, p) } }
    case 'profile-patch': { const S = need(); const p = { ...((val(S, 'profile') as any) || {}), ...readJson(args[0]) }; return { id: await putKey(S, 'profile', p) } }
    case 'game': {
      const S = need()
      const date = String(flag(flags, 'date', today()))
      const { gameFromEntries } = await import('../../src/lib/game.ts')
      const { ranksForAccount } = await import('./ranks.ts')
      const ranks = await ranksForAccount(S.root.profile, S.code)
      return gameFromEntries(S.state, date, { ranks })
    }
    case 'summary': {
      const S = need(); const date = flag(flags, 'date', today()) as string; const p = val(S, 'profile') as any; const day = (val(S, `day:${date}`) as any) || { meals: [], workouts: [] }
      const sum = (day.meals || []).reduce((a: any, m: any) => ({ kcal: a.kcal + (m.kcal || 0), protein: a.protein + (m.protein || 0) }), { kcal: 0, protein: 0 })
      const loc = val(S, `loc:${date}`) as any; const pats = (val(S, 'patterns') as any) || L.computePatterns(Object.keys(S.state).filter((k) => k.startsWith('loc:') && S.state[k].v).map((k) => S.state[k].v as any), p || {}, today())
      const together = togetherBrief(await togetherOf(S))
      return { date, profile: p, day, eaten: sum, plan: val(S, `plan:${date}`) || null, pantry: val(S, 'pantry') || null, body: val(S, `body:${date}`) || null, scans: val(S, 'scans') || [], expenses: val(S, `exp:${date.slice(0, 7)}`) || [], location: { now: L.currentLoc(loc)?.state ?? null, events: loc?.events ?? [] }, patterns: { ready: pats.ready, observedDays: pats.observedDays, needed: pats.needed, today: pats.ready ? pats.weekdays?.[L.dow(date)] : null }, streaks: brief(streaksOf(S, date)), unverified: unverifiedOf(S).map((x) => ({ id: x.id, type: x.type, date: x.date })), reminders: L.applyTiming(L.habitPlan(L.reminderPlan(p?.reminders || { photo: '08:00', workout: '15:30', meals: [] }, val(S, 'patterns') as any, date), val(S, 'coach:habits') as any), val(S, 'coach:timing') as any, date), training: { active: val(S, 'train:active') ?? null, customExercises: ((val(S, 'ex:custom') as any[]) || []).map((c) => ({ id: c.id, name: c.name, kind: c.kind })), sessions: sessionsOf(S, 7).map((x) => ({ id: x.id, date: x.date, place: x.place, title: x.title, minutes: x.minutes, status: x.endedAt ? T.sessionV(x) : 'active', ...T.sessionStats(x) })) }, together, pendingChat: chatPending(S).length, lastRun: val(S, 'coach:lastRun') ?? null }
    }
    case 'push': { const S = need(); const ok = await notifyUser(S, args[0], args[1], flag(flags, 'url', '#/today')!); return [{ ok, k: 'fcm' }] }
    case 'remind': return runReminders(need(), { dry: bool(flags, 'dry'), force: bool(flags, 'force') })
    case 'compact': return { deleted: 0, note: 'Firestore does not need compact' }
    case 'gc-blobs': return { orphanChunks: 0, note: 'Storage files are deleted with the account' }
    case 'purge': {
      const S = need(); if (!bool(flags, 'yes')) return { error: 'Deletes ALL data for this account. Re-run with --yes' }
      const { deleteAccount } = await import('./delete.ts')
      if (S.id.startsWith('legacy:')) { await db.recursiveDelete(db.doc(S.path)); return { deleted: true, legacy: true } }
      await deleteAccount(S.id); return { deleted: true }
    }
    case 'unverified': { const items = unverifiedOf(need(), +(flag(flags, 'days', '21') || 21)); return { count: items.length, items } }
    case 'verify': {
      const S = need(); const patch = args[1] ? readJson(args[1]) : {}; const f = findItem(S, args[0]); if (!f) throw new Error(`nothing to verify for ${args[0]}`)
      const ok = patch.verified !== false; const now = new Date().toISOString(); const { verified: _v, reason, ...rest } = patch
      const stamp = { verified: ok, rejected: ok ? undefined : true, reviewNote: reason ?? patch.reviewNote, verifiedAt: now }
      if (f.type === 'snap' || f.type === 'session') { await putKey(S, f.key, { ...f.v, ...rest, ...stamp }); return { ok: true, type: f.type, date: f.date, verified: ok } }
      const v = f.v
      if (f.type === 'meal') v.meals = v.meals.map((m: any) => m.id === args[0] ? { ...m, ...rest, ...stamp, status: 'analysed' } : m)
      else v.gym = v.gym.map((g: any) => g.id === args[0] ? { ...g, ...rest, ...stamp } : g)
      await putKey(S, f.key, v); return { ok: true, type: f.type, date: f.date, id: args[0], verified: ok }
    }
    case 'location-log': {
      const S = need(); const n = +(args[0] || 7); const res: any[] = []
      for (let i = n - 1; i >= 0; i--) { const d = L.addDays(today(), -i); const ld = val(S, `loc:${d}`) as any; if (!ld) continue
        res.push({ date: d, weekday: L.dow(d), observed: L.observed(ld), events: (ld.events || []).map((e: any) => ({ state: e.state, at: e.at, local: L.hm(L.minOfDay(e.at)), auto: !!e.auto })) }) }
      return { days: res }
    }
    case 'patterns': { const S = need(); const days = Object.keys(S.state).filter((k) => k.startsWith('loc:') && S.state[k].v).map((k) => S.state[k].v); const pt = L.computePatterns(days as any, (val(S, 'profile') as any) || {}, today()); if (bool(flags, 'save')) await putKey(S, 'patterns', pt); return pt }
    case 'streaks': { const st = streaksOf(need()); return { ...brief(st), food: { ...brief(st).food, history: st.food.history }, gymCalendar: st.gym.cal, snapCalendar: st.snap.cal } }
    case 'drive-folders': { const S = need(); const drive = S.root.drive || null; const name = (val(S, 'profile') as any)?.name || null; return drive ? { name, ...drive } : { missing: true, name, create: { folder: `${name || 'User'} under Fitness Coach`, subfolders: ['Body Progress', 'Food', 'Body Scans', 'Gym Check-ins', 'Profile', 'Chat media', 'Memories'] }, then: 'drive-set \'{"folder":"…","bodyProgress":"…","food":"…","bodyScans":"…","gymCheckins":"…","profile":"…","chatMedia":"…","memories":"…"}\'' } }
    case 'drive-set': { const S = need(); const patch = readJson(args[0]); const drive = { ...(S.root.drive || {}), ...patch, dated: { ...(S.root.drive?.dated || {}), ...(patch.dated || {}) } }; await db.doc(S.path).set({ drive }, { merge: true }); S.root.drive = drive; return drive }
    case 'pending-deletions': { const qs = await db.collection('deletions').where('status', '==', 'pending').get().catch(() => null); return { count: qs?.size || 0, requests: (qs?.docs || []).map((d) => ({ id: d.id, ...d.data() })), note: 'Account deletion now happens immediately in the app. This list is only for requests the server could not finish.' } }
    case 'deletion-done': { await db.doc(`deletions/${args[0]}`).set({ status: 'done', at: new Date().toISOString() }, { merge: true }); return { done: args[0] } }
    case 'together': return togetherOf(need())
    case 'exercises': {
      const custom = bag ? ((val(bag, 'ex:custom') as any[]) || []) : []
      const own = custom.map((c) => T.customToExercise(c))
      let list = bool(flags, 'custom') ? own : [...own, ...T.EX_LIST]
      const q = flag(flags, 'q', '') || ''; const cat = flag(flags, 'cat')
      list = T.searchEx(list, q, cat === 'mine' ? undefined : cat); if (cat === 'mine') list = list.filter((e) => e.custom)
      const full = bool(flags, 'full')
      const row = (e: any) => ({ id: e.id, name: e.name, kind: e.kind, cat: e.cat ?? null, equip: e.equip ?? null, target: `${e.sets}x${e.reps ?? (e.sec ? e.sec + 's' : e.min ? e.min + 'm' : '')}`, ...(e.custom ? { custom: true } : {}), ...(full ? { rest: e.rest, cue: e.cue, video: T.yt(e.video, e.name) } : {}) })
      return { total: T.EX_LIST.length + own.length, custom: own.length, count: list.length, exercises: list.slice(0, +(flag(flags, 'limit', full ? '40' : '300') || 300)).map(row) }
    }
    case 'exercise-add': {
      const S = need(); const x = readJson(args[0]); if (!x.name || !['reps', 'weighted', 'time', 'cardio'].includes(x.kind)) throw new Error('need name and kind')
      const list = ((val(S, 'ex:custom') as any[]) || []); const id = x.id || 'c-' + uid(); const prev = list.find((c) => c.id === id)
      const c = { rest: 60, sets: 3, ...prev, ...x, id, createdAt: prev?.createdAt || new Date().toISOString() }
      return { id, record: await putKey(S, 'ex:custom', [...list.filter((e) => e.id !== id), c]) }
    }
    case 'exercise-del': { const S = need(); const list = ((val(S, 'ex:custom') as any[]) || []); if (!list.some((c) => c.id === args[0])) throw new Error('no such custom exercise'); return { record: await putKey(S, 'ex:custom', list.filter((c) => c.id !== args[0])) } }
    case 'pantry': {
      const S = need(); const pa = (val(S, 'pantry') as any) || { fridge: [], mum: [] }; const p = (val(S, 'profile') as any) || {}; const d = flag(flags, 'date', today())!
      const now = L.currentLoc(val(S, `loc:${d}`) as any)?.state ?? (val(S, `day:${d}`) as any)?.location ?? p.weekPattern?.[L.dow(d)] ?? null
      const items = (pa.fridge || []).map((x: any) => ({ id: x.id, item: x.item, text: P.fmtAmt(x), where: x.where ?? 'fridge', low: P.isLow(x), out: P.isOut(x) }))
      const ideas = P.canMake((pa.fridge || []).filter((x: any) => !P.isOut(x))).map((r: any) => ({ id: r.id, title: r.title, slot: r.slot, ok: r.ok, missing: r.missing, kcal: r.kcal, protein: r.protein, how: r.how, uses: r.need }))
      return { date: d, atHome: now === 'home', where: now, items, low: items.filter((x: any) => x.low && !x.out).map((x: any) => x.item), finished: items.filter((x: any) => x.out).map((x: any) => x.item), canMake: ideas.filter((x: any) => x.ok), almost: ideas.filter((x: any) => !x.ok && x.missing.length === 1), mum: (pa.mum || []).filter((m: any) => m.date >= d), notes: pa.notes || null }
    }
    case 'pantry-use': {
      const S = need(); const pa = (val(S, 'pantry') as any) || { fridge: [], mum: [] }; const rid = flag(flags, 'recipe'); const uses = rid ? P.RECIPES.find((r) => r.id === rid)?.need : readJson(args[0])
      if (!uses) throw new Error('unknown recipe'); const r = P.consumeItems(pa.fridge, uses)
      return { record: await putKey(S, 'pantry', { ...pa, fridge: r.items }), low: r.low }
    }
    case 'pantry-set': {
      const S = need(); const pa = (val(S, 'pantry') as any) || { fridge: [], mum: [] }; const x = readJson(args[0]); const now = new Date().toISOString()
      const cur = (pa.fridge || []).find((i: any) => (x.id && i.id === x.id) || (x.item && i.item.toLowerCase() === String(x.item).toLowerCase()))
      const it = cur ? { ...cur, ...x, id: cur.id, updatedAt: now } : { id: uid(), added: today(), where: 'fridge', ...x, updatedAt: now }
      if (!it.item) throw new Error('need item')
      return { id: it.id, record: await putKey(S, 'pantry', { ...pa, fridge: cur ? pa.fridge.map((i: any) => i.id === cur.id ? it : i) : [...(pa.fridge || []), it] }) }
    }
    case 'pantry-del': { const S = need(); const pa = (val(S, 'pantry') as any) || { fridge: [], mum: [] }; return { record: await putKey(S, 'pantry', { ...pa, fridge: (pa.fridge || []).filter((i: any) => i.id !== args[0]) }) } }
    case 'templates': { const ts = (val(need(), 'ex:templates') as any[]) || []; return { count: ts.length, templates: ts.map((t) => ({ id: t.id, name: t.name, place: t.place, shared: !!t.share, updatedAt: t.updatedAt })) } }
    case 'sessions': { const S = need(); const xs = sessionsOf(S, +(args[0] || 14)); return { count: xs.length, active: val(S, 'train:active') ?? null, sessions: bool(flags, 'full') ? xs.map(sessionBrief) : xs.map((x) => { const b = sessionBrief(x); delete b.exercises; return b }) } }
    case 'session': { const S = need(); const x = val(S, args[0].startsWith('session:') ? args[0] : `session:${args[0]}`); if (!x) throw new Error('no such session'); return sessionBrief(x) }
    case 'remove-photo': {
      const S = need(); const f = findItem(S, args[0]); if (!f) throw new Error('no such entry')
      const reason = flag(flags, 'reason', 'Not a photo of this entry'); const reject = bool(flags, 'reject')
      let ids: string[] = f.type === 'meal' || f.type === 'gym' ? [f.item?.photo].filter(Boolean) : f.type === 'snap' ? (f.v.photos || []) : (f.v.proof?.photos || [])
      if (args[1]) ids = ids.filter((x) => x === args[1])
      if (!ids.length) throw new Error('no matching photo')
      const { deleteKeys } = await import('./media.ts')
      for (const b of ids) { const m = val(S, `blob:${b}`) as any; if (m) { await deleteKeys([...(m.chunks || []), ...(m.thumb || [])]); await putKey(S, `blob:${b}`, null) } }
      const mark = { photoRemoved: { at: new Date().toISOString(), reason }, ...(reject ? { verified: false, rejected: true, reviewNote: reason } : {}) }
      if (f.type === 'meal' || f.type === 'gym') { const list = f.type === 'meal' ? 'meals' : 'gym'; f.v[list] = f.v[list].map((x: any) => x.id === args[0] ? { ...x, photo: undefined, ...mark } : x); await putKey(S, f.key, f.v) }
      else if (f.type === 'snap') await putKey(S, f.key, { ...f.v, photos: (f.v.photos || []).filter((x: string) => !ids.includes(x)), ...mark })
      else await putKey(S, f.key, { ...f.v, proof: { ...f.v.proof, photos: (f.v.proof?.photos || []).filter((x: string) => !ids.includes(x)) }, ...mark })
      return { ok: true, type: f.type, removed: ids.length }
    }
    case 'tip': {
      const S = need(); const title = flag(flags, 'title', 'Coach tip'); const body = args[0]; if (!body) throw new Error('tip "<text>"')
      const notes = ((val(S, 'coach:notes') as any[]) || []).slice(); notes.push({ id: uid(), date: today(), at: new Date().toISOString(), title, body, kind: 'tip', mood: 'happy' }); await putKey(S, 'coach:notes', notes.slice(-30))
      if (bool(flags, 'now')) await notifyUser(S, title!, body, flag(flags, 'url', '#/today')!)
      return { queued: true, sentNow: bool(flags, 'now') }
    }
    case 'engagement': return { sent: 0, note: 'opens are tracked in nack:* ; habits come from coach:habits', habits: val(need(), 'coach:habits') ?? null }
    case 'adapt':
    case 'habits-explain': {
      const S = need(); const p = (val(S, 'profile') as any) || {}; const habits = val(S, 'coach:habits'); const timing = val(S, 'coach:timing')
      const plan = L.applyTiming(L.habitPlan(L.reminderPlan(p.reminders || { photo: '08:30', workout: '16:00', meals: [] }, val(S, 'patterns') as any, today()), habits as any), timing as any, today())
      return { remindersOn: !!p.reminders?.enabled, plan, habits, coachTiming: timing, log: ((val(S, 'coach:adapt') as any)?.log || []).slice(-25) }
    }
    case 'adapt-set': {
      const S = need(); const reason = flag(flags, 'reason', '') || ''; const cur = (val(S, 'coach:timing') as any) || {}; const at = new Date().toISOString()
      let next: any = null; let entry: any
      if (args[0] === 'clear') { next = null; entry = { at, type: 'coach-set', what: 'all', to: null, why: reason || 'cleared' } }
      else {
        const k = args[0]; const v = args[1]; if (!['photo', 'workout', 'streakCheck', 'tip', 'meals'].includes(k) || !v) throw new Error('adapt-set <kind> <HH:MM|off>')
        next = { ...cur, reason, setAt: at }; if (v === 'off') delete next[k]; else next[k] = k === 'meals' ? v.split(',') : v
        entry = { at, type: 'coach-set', what: k, from: cur[k] ?? null, to: v === 'off' ? null : next[k], why: reason || 'coach adjustment' }
      }
      await putKey(S, 'coach:timing', next)
      const log = ((val(S, 'coach:adapt') as any)?.log || []).slice(-79); log.push(entry); await putKey(S, 'coach:adapt', { log, last: entry })
      return { timing: next, logged: entry }
    }
    case 'habits': { const S = need(); const h = val(S, 'coach:habits') || { ready: false }; if (bool(flags, 'save')) await putKey(S, 'coach:habits', h); return h }
    case 'tick': return tick(flags, extra.mark)
    default: throw new Error(`unknown command ${cmd}`)
  }
}

/** Bounded loader for tick: reads only recent days/snaps/sessions, unanswered chat, and docs updated since lastRun. */
async function loadForTick(id: string, root: Record<string, any>, since: string, t: string): Promise<Bag> {
  const S = bagFromRoot(id, root)
  await loadKeysInto(S, ['coach:chat', 'train:active'])
  const answered = (val(S, 'coach:chat') as any)?.answered || ''
  const fp = admin.firestore.FieldPath.documentId()
  const from21 = L.addDays(t, -21)
  const from7 = L.addDays(t, -7)
  const putSnap = (pre: string, qs: FirebaseFirestore.QuerySnapshot | null) => {
    qs?.forEach((docSnap) => {
      const k = pre ? pre + docSnap.id : docSnap.id
      const dd = docSnap.data()
      S.state[k] = { v: dd.value, t: dd.updatedAt || '', d: dd.by || 'user' }
    })
  }
  const col = (name: string) => db.collection(`${S.path}/${name}`)
  const sinceIso = since || ''
  const queries: Promise<void>[] = [
    col('days').where(fp, '>=', from21).get().then((q) => putSnap('day:', q)),
    col('snaps').where(fp, '>=', from7).get().then((q) => putSnap('body:', q)),
    col('sessions').where('updatedAt', '>=', from7).get().then((q) => putSnap('session:', q)),
    (answered ? col('messages').where('updatedAt', '>', answered) : col('messages')).get().then((q) => putSnap('cmsg:', q)),
  ]
  if (sinceIso) {
    queries.push(
      col('days').where('updatedAt', '>', sinceIso).get().then((q) => putSnap('day:', q)),
      col('snaps').where('updatedAt', '>', sinceIso).get().then((q) => putSnap('body:', q)),
      ...(sinceIso < from7 ? [col('sessions').where('updatedAt', '>', sinceIso).get().then((q) => putSnap('session:', q))] : []),
      col('plans').where('updatedAt', '>', sinceIso).limit(1).get().then((q) => putSnap('plan:', q)),
      col('expenses').where('updatedAt', '>', sinceIso).limit(1).get().then((q) => putSnap('exp:', q)),
      col('media').where('updatedAt', '>', sinceIso).limit(1).get().then((q) => putSnap('blob:', q)),
      col('state').where('updatedAt', '>', sinceIso).get().then((q) => putSnap('', q)),
    )
  } else {
    queries.push(
      col('plans').limit(1).get().then((q) => putSnap('plan:', q)),
      col('expenses').limit(1).get().then((q) => putSnap('exp:', q)),
      col('media').limit(1).get().then((q) => putSnap('blob:', q)),
      col('state').limit(10).get().then((q) => putSnap('', q)),
    )
  }
  await Promise.all(queries)
  return S
}

async function tick(flags: Flags, mark?: string[]) {
  if (mark?.length) {
    const done: string[] = []
    const fp = admin.firestore.FieldPath.documentId()
    const seen = new Set<string>()
    for (const m of mark) {
      if (!m) continue
      const qs = await db.collection('users').orderBy(fp).startAt(m).endAt(m + '\uf8ff').limit(5).get()
      for (const d of qs.docs) {
        if (seen.has(d.id)) continue
        seen.add(d.id)
        const at = new Date().toISOString()
        const signal = { ...(d.data().signal || {}), open: false, chat: 0, hello: false, at }
        await d.ref.set({ coachLastRun: { at, by: 'api', state: 'done' }, signal }, { merge: true })
        done.push(d.id.slice(0, 8))
      }
    }
    return { marked: done }
  }
  const lock = db.doc('meta/tickLock')
  if (!bool(flags, 'peek')) {
    const got = await db.runTransaction(async (tx) => {
      const s = await tx.get(lock)
      const at = s.data()?.at || 0
      if (Date.now() - at < 120_000 && s.data()?.held) return false
      tx.set(lock, { at: Date.now(), held: true })
      return true
    })
    if (!got) return { work: false, busy: true }
  }
  try {
    const qs = await db.collection('users').where('signal.open', '==', true).get()
    if (qs.empty) return { work: false }
    const users: any[] = []
    const now = Date.now()
    const t = today()
    for (const d of qs.docs) {
      const data = d.data()
      const last = Date.parse(data.coachLastRun?.at || 0)
      const chat = data.signal?.chat || 0
      if (data.coachLastRun?.state === 'claimed' && now - last < 4 * 60_000) continue
      if (now - last < 10 * 60_000 && !chat) continue
      const since = data.coachLastRun?.at || ''
      const bag = await loadForTick(d.id, data, since, t)
      const pendChat = chatPending(bag).length
      const meals = Object.keys(bag.state).filter((k) => k.startsWith('day:') && bag.state[k].v).reduce((a, k) => a + (((bag.state[k].v as any).meals || []).filter((m: any) => m.status === 'pending').length), 0)
      const changed = [...new Set(Object.keys(bag.state).filter((k) => !QUIET(k) && bag.state[k].v != null && bag.state[k].t > since && bag.state[k].d !== 'coach').map((k) => k.replace(/^(day|body|plan|exp|blob|cmsg):.*/, '$1').replace(/^cmsg$/, 'chat')))]
      if (data.profileWriter === 'coach') { const i = changed.indexOf('profile'); if (i >= 0) changed.splice(i, 1) }
      const entry = { u: d.id.slice(0, 8), name: (data.profile?.name || '').split(' ')[0] || null, changed, ...(pendChat ? { chat: pendChat, pendingChat: true } : {}), ...(meals ? { meals } : {}), unverified: unverifiedOf(bag, 7).length, active: !!val(bag, 'train:active'), hello: !!data.signal?.hello }
      const hasWork = !!(entry.changed.length || entry.chat || entry.meals || entry.unverified || entry.hello)
      if (!hasWork) {
        // Clear stale signal.open atomically only if signal.at hasn't advanced concurrently (so a new chat/meal is never lost).
        if (!bool(flags, 'peek')) {
          const sigAt = data.signal?.at ?? null
          await db.runTransaction(async (tx) => {
            const fresh = await tx.get(d.ref)
            const curSig = fresh.data()?.signal
            if (curSig?.open === true && (curSig?.at ?? null) === sigAt) {
              tx.set(d.ref, { signal: { ...curSig, open: false, chat: 0, hello: false } }, { merge: true })
            }
          }).catch(() => null)
        }
        continue
      }
      users.push(entry)
      if (!bool(flags, 'peek')) await d.ref.set({ coachLastRun: { at: new Date().toISOString(), by: 'api', state: 'claimed' } }, { merge: true })
    }
    return users.length ? { work: true, users } : { work: false }
  } finally {
    if (!bool(flags, 'peek')) await lock.set({ held: false, at: Date.now() }, { merge: true })
  }
}
