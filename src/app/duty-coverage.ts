export interface DutyCoverageAlert {
  dateKey: string;
  date: Date;
  isNextOpenDay: boolean;
  booked: number;
  required: number;
  shortfall: number;
  status: 'none' | 'insufficient';
  title: string;
  message: string;
}

/**
 * Evaluates tomorrow's (or Monday's, if tomorrow is Sunday) student duty coverage.
 * Returns null when the target day has all required seats filled or data is not yet loaded.
 */
export function buildTomorrowCoverageAlert(
  bookedForKey: (dateKey: string) => number,
  requiredSeats = 5,
  now = new Date()
): DutyCoverageAlert | null {
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  let isNextOpenDay = false;
  // Library duty runs Mon–Sat; when tomorrow is Sunday, inspect Monday instead.
  if (target.getDay() === 0) {
    target.setDate(target.getDate() + 1);
    isNextOpenDay = true;
  }

  const m = String(target.getMonth() + 1).padStart(2, '0');
  const d = String(target.getDate()).padStart(2, '0');
  const dateKey = `${target.getFullYear()}-${m}-${d}`;
  const booked = Math.max(0, bookedForKey(dateKey));
  if (booked >= requiredSeats) return null;

  const dayName = target.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });
  const shortfall = requiredSeats - booked;

  if (booked === 0) {
    return {
      dateKey,
      date: target,
      isNextOpenDay,
      booked,
      required: requiredSeats,
      shortfall,
      status: 'none',
      title: isNextOpenDay
        ? `No students scheduled for Monday (${dayName})`
        : `No students scheduled for tomorrow (${dayName})`,
      message: `${isNextOpenDay ? 'The next duty day' : 'Tomorrow'} has 0 of ${requiredSeats} students scheduled on duty.`,
    };
  }

  return {
    dateKey,
    date: target,
    isNextOpenDay,
    booked,
    required: requiredSeats,
    shortfall,
    status: 'insufficient',
    title: isNextOpenDay
      ? `Insufficient students for Monday (${dayName})`
      : `Insufficient students scheduled for tomorrow (${dayName})`,
    message: `Only ${booked} of ${requiredSeats} students scheduled on duty (${shortfall} more needed).`,
  };
}
