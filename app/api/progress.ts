// Signed-in user's XP, level, quests and achievements. Same function the coach command `game` uses.
import { authAdmin, bearer } from './_lib/admin.ts'
import { loadBag } from './_lib/state.ts'
import { gameFromEntries } from '../src/lib/game.ts'

function today() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'GET' && req.method !== 'POST') { res.status(405).json({ error: 'GET' }); return }
  try {
    const user = await authAdmin.verifyIdToken(bearer(req))
    const bag = await loadBag(user.uid)
    res.json(gameFromEntries(bag.state, today()))
  } catch (e) {
    res.status(401).json({ error: (e as Error).message || 'unauthorized' })
  }
}
