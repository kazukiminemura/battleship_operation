import { useCallback, useReducer, type SetStateAction } from 'react'
import { cloneHLGDesign, type HLGDesign } from './hlg-system'
import type { OutfitMode } from './optimal-outfit'
import { returnNuclearFunnels } from './funnel-stock'

// Keep the source of an automatic layout in editing history, outside saved ship data.
type Snapshot = { present: HLGDesign; mode?: OutfitMode }
interface DesignHistory extends Snapshot { past: Snapshot[]; future: Snapshot[] }
type HistoryAction = { type: 'edit'; update: SetStateAction<HLGDesign>; mode?: OutfitMode } | { type: 'reset'; design: HLGDesign; mode?: OutfitMode } | { type: 'undo' | 'redo' }
const HISTORY_LIMIT = 40

export function initialDesignHistory(design: HLGDesign): DesignHistory {
  return { past: [], present: cloneHLGDesign(design), future: [] }
}

export function reduceDesignHistory(history: DesignHistory, action: HistoryAction): DesignHistory {
  if (action.type === 'reset') return { ...initialDesignHistory(action.design), mode: action.mode }
  const current = { present: history.present, mode: history.mode }
  if (action.type === 'undo') {
    const previous = history.past.at(-1)
    return previous ? { past: history.past.slice(0, -1), ...previous, future: [current, ...history.future] } : history
  }
  if (action.type === 'redo') {
    const next = history.future[0]
    return next ? { past: [...history.past, current], ...next, future: history.future.slice(1) } : history
  }
  if (action.type !== 'edit') return history
  const updated = typeof action.update === 'function' ? action.update(history.present) : action.update
  const next = returnNuclearFunnels(history.present, updated)
  if (next === history.present || JSON.stringify(next) === JSON.stringify(history.present)) {
    return action.mode && action.mode !== history.mode ? { ...history, mode: action.mode } : history
  }
  return { past: [...history.past, current].slice(-HISTORY_LIMIT), present: cloneHLGDesign(next), mode: action.mode, future: [] }
}

export function useDesignHistory(initial: HLGDesign) {
  const [history, dispatch] = useReducer(reduceDesignHistory, initial, initialDesignHistory)
  return {
    design: history.present, mode: history.mode,
    setDesign: useCallback((update: SetStateAction<HLGDesign>, mode?: OutfitMode) => dispatch({ type: 'edit', update, mode }), []),
    resetDesign: useCallback((design: HLGDesign, mode?: OutfitMode) => dispatch({ type: 'reset', design, mode }), []),
    undo: useCallback(() => dispatch({ type: 'undo' }), []),
    redo: useCallback(() => dispatch({ type: 'redo' }), []),
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
  }
}
