import { describe, expect, it } from "vitest";
import { evaluate as evaluateBasket } from "./basket/engine";
import { outperformance, redemption as participationRedemption } from "./participation/engine";
import { evaluate as evaluateKoda, generatePath as generateKodaPath } from "./koda-kodd/engine";
import { LESSON_ACCUMULATOR, capitalProtectedTerms } from "./lessons/terms";
import { runAccumulator, type AccumulatorTerms } from "./payoff-explorer/accumulator-engine";
import { evaluate as evaluateStructured } from "./structured/engine";

describe("basket engine", () => {
  it("delivers the worst name when downside physical settlement is active", () => {
    const paths = [
      new Float64Array(253).fill(100),
      new Float64Array(253).fill(100),
      new Float64Array(253).fill(100),
    ];
    paths[2][252] = 50;
    const result = evaluateBasket(paths, {
      basis: "worst",
      coupon: 0,
      couponLevel: 70,
      autocall: false,
      callLevel: 100,
      barrier: 60,
      settlement: "physical",
      tenor: 1,
      frequency: 4,
      vol: 30,
      correlation: 45,
    });

    expect(result.worstName).toBe("Asset C");
    expect(result.physicalDelivery).toBe(true);
    expect(result.deliveryValue).toBe(50);
  });
});

describe("participation engine", () => {
  const params = {
    product: "bonus_outperformance",
    participation: 1.1,
    bonus: 110,
  } as const;

  it("keeps the bonus floor only while the barrier state is intact", () => {
    expect(participationRedemption(95, false, params)).toBe(110);
    expect(participationRedemption(95, true, params)).toBe(95);
  });

  it("applies leveraged participation above the strike", () => {
    expect(outperformance(120, params)).toBeCloseTo(122);
  });
});

describe("KODA/KODD engine", () => {
  it("accumulates base trades and values their stop-date P&L", () => {
    const path = new Float64Array(253).fill(100);
    const result = evaluateKoda(path, {
      kind: "koda",
      strike: 90,
      knockOut: 105,
      baseUnits: 10,
      gearing: 2,
      tenor: 1,
      frequency: 4,
      guaranteed: 0,
      vol: 30,
    });

    expect(result.knockedOut).toBe(false);
    expect(result.totalUnits).toBe(40);
    expect(result.pnl).toBe(400);
  });
});

describe("lesson explorers", () => {
  it("fixes the lesson accumulator on every trading day", () => {
    const params = { ...LESSON_ACCUMULATOR, strike: 88, gearing: 2 };
    const fall = evaluateKoda(
      generateKodaPath({ ...params, scenario: "geared", seed: 5197 }),
      params,
    );
    expect(fall.executedFixings).toBe(126);
    expect(fall.totalUnits).toBeGreaterThan(2_000);

    const rally = evaluateKoda(
      generateKodaPath({ ...params, scenario: "knockout", seed: 5197 }),
      params,
    );
    expect(rally.knockedOut).toBe(true);
    expect(rally.knockOutDay).toBeLessThan(40);
    expect(rally.totalUnits).toBeGreaterThan(0);
  });

  it("lets the issuer spread cheapen the floor without moving the call", () => {
    const inputs = { riskFree: 0.03, protection: 100, fee: 1 };
    const strong = capitalProtectedTerms({ ...inputs, spread: 0.01 });
    const weak = capitalProtectedTerms({ ...inputs, spread: 0.03 });
    expect(weak.call).toBe(strong.call);
    expect(strong.participation).toBeCloseTo(0.94, 2);
    expect(weak.participation).toBeCloseTo(1.36, 2);
    expect(capitalProtectedTerms({ ...inputs, riskFree: 0, spread: 0 }).participation).toBe(0);
  });
});

describe("payoff explorer accumulator", () => {
  const terms: AccumulatorTerms = {
    direction: "acc",
    strike: 88,
    knockOut: 103,
    gearing: 2,
    days: 120,
    guaranteedDays: 20,
  };
  const run = (levels: (day: number) => number, overrides: Partial<AccumulatorTerms> = {}) => {
    let day = 0;
    return runAccumulator(() => levels(++day), { ...terms, ...overrides });
  };

  it("remembers a knock-out during the guaranteed days and trades only the base quantity", () => {
    const result = run((day) => (day === 5 ? 104 : day < 5 ? 100 : 80));
    expect(result).toMatchObject({ knockedOut: true, life: 20, units: 20 });
  });

  it("stops on the knock-out day once the guaranteed days have passed", () => {
    expect(run((day) => (day === 40 ? 104 : 100))).toMatchObject({ knockedOut: true, life: 40 });
  });

  it("keeps the geared quantity to term when nothing knocks out, in both directions", () => {
    expect(run(() => 80)).toMatchObject({ knockedOut: false, life: 120, units: 240 });
    expect(run(() => 120, { direction: "dec", strike: 112, knockOut: 97 })).toMatchObject({
      knockedOut: false,
      units: 240,
      pnl: -1_920,
    });
  });
});

describe("barrier convention", () => {
  const schedule = { tenor: 1, frequency: 4, coupon: 0, barrier: 60 };
  const ending = (level: number) => {
    const path = new Float64Array(253).fill(100);
    path[252] = level;
    return path;
  };

  it("treats a level exactly on the barrier as a breach in every lifecycle engine", () => {
    for (const [level, principal] of [
      [60, 60],
      [60.01, 100],
    ]) {
      const path = ending(level);
      expect(
        evaluateStructured("rc", path, { ...schedule, barrierObservation: "maturity" }).principal,
      ).toBe(principal);
      expect(
        evaluateStructured("coupon", path, {
          ...schedule,
          style: "fixed",
          couponLevel: 70,
          autocall: false,
          callLevel: 100,
        }).principal,
      ).toBe(principal);
      expect(
        evaluateStructured("lock", path, {
          ...schedule,
          style: "par",
          lockLevel: 110,
          initialFloor: 0,
          capture: 0,
        }).principal,
      ).toBe(principal);
      expect(
        evaluateBasket([path, ending(100), ending(100)], {
          ...schedule,
          basis: "worst",
          couponRule: "fixed",
          couponLevel: 70,
          autocall: false,
          callLevel: 100,
          settlement: "cash",
          vol: 30,
          correlation: 45,
        }).principal,
      ).toBe(principal);
    }
  });

  it("pays every coupon of an unconditional basket note", () => {
    const params = {
      ...schedule,
      coupon: 12,
      basis: "worst",
      couponLevel: 70,
      autocall: false,
      callLevel: 100,
      settlement: "cash",
      vol: 30,
      correlation: 45,
    } as const;
    const low = new Float64Array(253).fill(50);
    expect(evaluateBasket([low, low, low], { ...params, couponRule: "fixed" }).coupons).toBeCloseTo(
      12,
    );
    expect(evaluateBasket([low, low, low], params).coupons).toBe(0);
  });
});
