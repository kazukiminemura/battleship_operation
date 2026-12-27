import { TICKS_PER_SECOND } from './ticker'

// One command point removes 10 ms. Never fire before the requested delay.
export function commandDelayTicks(command: number): number {
  const points = Math.max(0, Math.min(100, command))
  return Math.ceil((100 - points) * TICKS_PER_SECOND / 100)
}

export function commandDelaySeconds(command: number): number {
  return commandDelayTicks(command) / TICKS_PER_SECOND
}
