import { useMemo } from 'react'
import { useStoreVersion } from './hooks'
import { store } from './store'
import { today } from './model'
import { gameFromEntries, type GameState } from './game'

export function useGame(ranks: number[] = []): GameState {
  const v = useStoreVersion()
  return useMemo(() => {
    const keys = ['profile', 'scans', ...store.keysWithPrefix('day:'), ...store.keysWithPrefix('body:'), ...store.keysWithPrefix('session:'), ...store.keysWithPrefix('plan:')]
    const state: Record<string, { v: unknown }> = {}
    for (const k of keys) { const value = store.get(k); if (value != null) state[k] = { v: value } }
    return gameFromEntries(state, today(), { ranks })
  }, [v, ranks.join(',')])
}
