// @ottili/foundation-tui — subpath "./stream"
//
// Streaming output with a bound on memory and an honest drop count.
//
// A ten-thousand-line log arriving faster than a terminal can draw has exactly two possible
// answers: buffer it, or drop some of it. Buffering without a ceiling is the one everybody
// implements and nobody measures, and it turns a burst of output into unbounded memory. This
// ring buffer takes the other answer, and *counts* what it dropped so the gap is visible in the
// output rather than silently absent.

export const MODULE_ID = 'ottili.foundation.tui/stream' as const;

export interface StreamStats {
  readonly received: number;
  readonly retained: number;
  readonly dropped: number;
  readonly cancelled: boolean;
}

export class LineStream {
  #lines: string[] = [];
  #received = 0;
  #dropped = 0;
  #cancelled = false;

  constructor(readonly ceiling: number) {
    if (ceiling < 1) throw new RangeError('a line stream needs room for at least one line');
  }

  /**
   * Take one line.
   *
   * Returns whether it was retained. A caller that wants to know about backpressure does not
   * have to compare counters before and after — which is the version people write, and it
   * races with every other push.
   */
  push(line: string): boolean {
    if (this.#cancelled) return false;
    this.#received += 1;
    this.#lines.push(line);
    if (this.#lines.length > this.ceiling) {
      this.#lines.shift();
      this.#dropped += 1;
      return false;
    }
    return true;
  }

  /**
   * Stop accepting output.
   *
   * Cancellation is a state, not a detached listener: after it, `push` returns false and the
   * counters stop moving. A stream that kept accepting lines after cancellation would keep the
   * producer alive, which is how a cancelled command goes on writing to a screen nobody is
   * watching.
   */
  cancel(): void {
    this.#cancelled = true;
  }

  get cancelled(): boolean {
    return this.#cancelled;
  }

  /** The last `count` lines, oldest first — what a follow-the-tail view renders. */
  tail(count: number): readonly string[] {
    return Object.freeze(this.#lines.slice(Math.max(0, this.#lines.length - count)));
  }

  stats(): StreamStats {
    return Object.freeze({
      received: this.#received,
      retained: this.#lines.length,
      dropped: this.#dropped,
      cancelled: this.#cancelled,
    });
  }

  /**
   * The line a reader sees where output was dropped.
   *
   * A returned marker rather than a silent gap. Someone reading a log needs to know that the
   * three seconds between two timestamps contain lines they are not being shown; a seamless jump
   * is indistinguishable from nothing having happened.
   */
  gapNotice(): string | null {
    return this.#dropped === 0 ? null : `… ${this.#dropped} line(s) dropped to keep up`;
  }
}
