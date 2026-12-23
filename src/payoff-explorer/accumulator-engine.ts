export interface AccumulatorTerms {
  direction: "acc" | "dec";
  strike: number;
  knockOut: number;
  gearing: number;
  /** Scheduled trading days. */
  days: number;
  /** Opening days that always trade, even after a knock-out. */
  guaranteedDays: number;
}

export interface AccumulatorOutcome {
  units: number;
  cost: number;
  pnl: number;
  knockedOut: boolean;
  /** Last day on which the contract was alive. */
  life: number;
}

/**
 * Runs one contract day by day. A knock-out is remembered: guaranteed days that follow it
 * trade the base quantity, and the contract then ends even if the price has moved back.
 */
export function runAccumulator(
  nextLevel: () => number,
  terms: AccumulatorTerms,
): AccumulatorOutcome {
  const { direction, strike, knockOut, gearing, days, guaranteedDays } = terms;
  const accumulating = direction === "acc";
  let level = 0,
    units = 0,
    knockedOut = false,
    life = 0;
  for (let day = 1; day <= days; day += 1) {
    level = nextLevel();
    life = day;
    if (accumulating ? level >= knockOut : level <= knockOut) knockedOut = true;
    const adverse = accumulating ? level < strike : level > strike;
    // The knock-out day itself still trades one base quantity in this explorer.
    units += adverse && !knockedOut ? gearing : 1;
    if (knockedOut && day >= guaranteedDays) break;
  }
  const cost = units * strike;
  const pnl = accumulating ? units * level - cost : cost - units * level;
  return { units, cost, pnl, knockedOut, life };
}
