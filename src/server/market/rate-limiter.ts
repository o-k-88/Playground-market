/**
 * Tracks API credits against per-minute and per-day budgets so we stay
 * inside the provider's free-plan limits instead of getting 429s.
 * In-process only; good enough for a single server instance.
 */
export class CreditLimiter {
  private minuteWindowStart = 0;
  private minuteUsed = 0;
  private dayKey = "";
  private dayUsed = 0;

  constructor(
    private readonly perMinute: number,
    private readonly perDay: number,
  ) {}

  private roll(now: number) {
    if (now - this.minuteWindowStart >= 60_000) {
      this.minuteWindowStart = now;
      this.minuteUsed = 0;
    }
    const day = new Date(now).toISOString().slice(0, 10);
    if (day !== this.dayKey) {
      this.dayKey = day;
      this.dayUsed = 0;
    }
  }

  available(now = Date.now()): number {
    this.roll(now);
    return Math.max(0, Math.min(this.perMinute - this.minuteUsed, this.perDay - this.dayUsed));
  }

  tryTake(credits: number, now = Date.now()): boolean {
    if (this.available(now) < credits) return false;
    this.minuteUsed += credits;
    this.dayUsed += credits;
    return true;
  }

  /** Called when the provider itself reports we are out of credits. */
  exhaustMinute(now = Date.now()) {
    this.roll(now);
    this.minuteUsed = this.perMinute;
  }
}
