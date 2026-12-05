export type RoomTimer = { minutes: number; remaining: number; deadline: number | null; stoppedAtRemaining?: number }
export const roomDurations = [25, 50, 5] as const

export function freshTimer(minutes = 25): RoomTimer {
  return { minutes, remaining: minutes * 60_000, deadline: null }
}

export function remainingTime(timer: RoomTimer, now: number) {
  return timer.deadline === null ? timer.remaining : Math.max(0, timer.deadline - now)
}

export function toggleTimer(timer: RoomTimer, now: number): RoomTimer {
  const remaining = remainingTime(timer, now)
  if (timer.deadline !== null && remaining > 0) return { ...timer, remaining, deadline: null }
  return {
    minutes: timer.minutes,
    remaining: remaining || timer.minutes * 60_000,
    deadline: now + (remaining || timer.minutes * 60_000),
  }
}

export function restoreTimer(raw: string | null): RoomTimer {
  try {
    const t = JSON.parse(raw || 'null')
    if (
      t &&
      roomDurations.some((n) => n === t.minutes) &&
      Number.isFinite(t.remaining) &&
      t.remaining >= 0 &&
      t.remaining <= t.minutes * 60_000 &&
      (t.deadline === null || Number.isFinite(t.deadline))
    )
      return t
  } catch {
    /* Start a new focus block if its saved state is unreadable. */
  }
  return freshTimer()
}
