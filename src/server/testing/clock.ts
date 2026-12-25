// A clock the route tests can move. The publisher reads the calendar (holiday seasons pick holiday
// cases - src/shared/seasons.ts), so a suite that ran on the real date would test a different bank
// in December than in March. Imported FIRST by routes.test.ts: it pins "now" to an ordinary day, and
// setToday() moves it. Time still runs - only an offset is applied - so every `Date.now() - x` the
// suite builds keeps its meaning.
const RealDate = Date;
let offsetMs = 0;

class ShiftedDate extends RealDate {
  constructor(...args: unknown[]) {
    if (args.length === 0) super(RealDate.now() + offsetMs);
    else super(...(args as [string | number | Date]));
  }
  static override now(): number { return RealDate.now() + offsetMs; }
}
(globalThis as { Date: DateConstructor }).Date = ShiftedDate as unknown as DateConstructor;

/** Make "now" the given UTC day, at the current real time of day. */
export function setToday(isoDay: string): void {
  const real = new RealDate(RealDate.now());
  const msOfDay = real.getTime() - RealDate.UTC(real.getUTCFullYear(), real.getUTCMonth(), real.getUTCDate());
  offsetMs = RealDate.parse(`${isoDay}T00:00:00Z`) + msOfDay - RealDate.now();
}

// An ordinary day, outside every season, unless a section asks for another.
export const ORDINARY_DAY = "2026-11-16";
setToday(ORDINARY_DAY);
