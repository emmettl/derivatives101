import type { KodaParams } from "../koda-kodd/engine";
import { TRADING_DAYS } from "../shared/simulation";
import { vanillaPrice } from "../strategy/engine";
import type { Market } from "../strategy/types";

/** Six-month accumulator with one fixing on every trading day. */
export const LESSON_ACCUMULATOR = {
  kind: "koda",
  knockOut: 105,
  baseUnits: 10,
  tenor: 0.5,
  frequency: TRADING_DAYS,
  guaranteed: 0,
  vol: 30,
} as const satisfies Partial<KodaParams>;

export interface ProtectionInputs {
  /** Annual risk-free rate, as a decimal. It prices the call. */
  riskFree: number;
  /** Issuer funding spread over the risk-free rate, as a decimal. It only cheapens the floor. */
  spread: number;
  /** Protected amount per 100 issued. */
  protection: number;
  /** Upfront fees per 100 issued. */
  fee: number;
}

/** Splits 100 of issue proceeds of a five-year protected note into floor, fees and options. */
export function capitalProtectedTerms({ riskFree, spread, protection, fee }: ProtectionInputs) {
  const tenor = 5;
  const market: Market = {
    spot: 100,
    volatility: 0.2,
    tenor,
    rate: Math.log(1 + riskFree),
    dividend: 0.02,
  };
  const floor = protection / Math.pow(1 + riskFree + spread, tenor);
  const budget = 100 - floor - fee;
  const call = vanillaPrice(market, "call", 100);
  return { floor, budget, call, participation: Math.max(0, budget / call) };
}
