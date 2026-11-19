// One full-screen moment at a time. Streak milestones and level-ups share this queue.
let holder = false
const q: (() => void)[] = []

export function enqueuePopup(run: () => void) {
  const go = () => { holder = true; run() }
  if (!holder) go()
  else q.push(go)
}
export function releasePopup() {
  if (!holder) return
  holder = false
  q.shift()?.()
}
