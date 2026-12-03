import { U64_MAX, U128_MAX } from "@/raydium/clmm";
import BN from "bn.js";
import Decimal from "decimal.js";
import { LaunchpadPool } from "../layout";
import { CurveBase, PoolBaseAmount } from "./curveBase";
import { ceilDivBN } from "@/common";
import { sqrtFloorBN } from "./func";

const Q129 = new BN(1).shln(129);
const DECIMAL_Q128 = new Decimal(new BN(1).shln(128).toString());

export class LinearPriceCurve extends CurveBase {
  static joinSlope(low: BN, high: BN): BN {
    return high.shln(64).add(low);
  }

  static splitSlope(aX128: BN): { low: BN; high: BN } {
    return { low: aX128.maskn(64), high: aX128.shrn(64) };
  }

  static slopeOf(poolInfo: { virtualA: BN; virtualB: BN }): BN {
    return this.joinSlope(poolInfo.virtualA, poolInfo.virtualB);
  }

  static quoteAt(aX128: BN, base: BN): BN {
    const quote = ceilDivBN(aX128.mul(base).mul(base), Q129);
    if (quote.gt(U64_MAX)) throw Error("math overflow");
    return quote;
  }

  static baseAt(aX128: BN, quote: BN): BN {
    if (aX128.isZero()) throw Error("math overflow");
    const baseSquared = quote.shln(129).div(aX128);
    if (baseSquared.gt(U128_MAX)) return U64_MAX.clone();
    return sqrtFloorBN(baseSquared);
  }

  static rawPrice(aX128: BN, realA: BN): Decimal {
    return new Decimal(aX128.mul(realA).toString()).div(DECIMAL_Q128);
  }

  static getPoolInitPriceByPool({
    poolInfo,
    decimalA,
    decimalB,
  }: {
    poolInfo: ReturnType<typeof LaunchpadPool.decode> | PoolBaseAmount;
    decimalA: number;
    decimalB: number;
  }): Decimal {
    return new Decimal(0);
  }
  static getPoolInitPriceByInit({
    a,
    b,
    decimalA,
    decimalB,
  }: {
    a: BN;
    b: BN;
    decimalA: number;
    decimalB: number;
  }): Decimal {
    return new Decimal(0);
  }
  static getPoolPrice({
    poolInfo,
    decimalA,
    decimalB,
  }: {
    poolInfo: ReturnType<typeof LaunchpadPool.decode> | { virtualA: BN; virtualB: BN; realA: BN; realB: BN };
    decimalA: number;
    decimalB: number;
  }): Decimal {
    return this.rawPrice(this.slopeOf(poolInfo), poolInfo.realA).mul(10 ** (decimalA - decimalB));
  }
  static getPoolEndPrice({
    supply,
    totalSell,
    totalLockedAmount,
    totalFundRaising,
    migrateFee,
    decimalA,
    decimalB,
  }: {
    supply: BN;
    totalSell: BN;
    totalLockedAmount: BN;
    totalFundRaising: BN;
    migrateFee: BN;
    decimalA: number;
    decimalB: number;
  }): Decimal {
    return new Decimal(totalFundRaising.sub(migrateFee).toString())
      .div(supply.sub(totalSell).sub(totalLockedAmount).toString())
      .mul(10 ** (decimalA - decimalB));
  }
  static getPoolEndPriceReal({
    poolInfo,
    decimalA,
    decimalB,
  }: {
    poolInfo: ReturnType<typeof LaunchpadPool.decode>;
    decimalA: number;
    decimalB: number;
  }): Decimal {
    const endRealA = poolInfo.status !== 0 ? poolInfo.realA : poolInfo.totalSellA;
    return this.rawPrice(this.slopeOf(poolInfo), endRealA).mul(10 ** (decimalA - decimalB));
  }

  static getInitParam({
    supply,
    totalFundRaising,
    totalSell,
    totalLockedAmount,
    migrateFee,
  }: {
    supply: BN;
    totalSell: BN;
    totalLockedAmount: BN;
    totalFundRaising: BN;
    migrateFee: BN;
  }): { a: BN; b: BN; c: BN } {
    const supplyMinusLocked = supply.sub(totalLockedAmount);
    if (supplyMinusLocked.lte(new BN(0))) throw Error("supplyMinusLocked need gt 0");
    if (totalFundRaising.gt(U64_MAX)) throw Error("total fund raising gt u64 max");

    const denominator = totalFundRaising.mul(new BN(3)).sub(migrateFee);
    if (denominator.lte(new BN(0))) throw Error("invalid input: 3 * totalFundRaising <= migrateFee");
    const numerator = totalFundRaising.mul(new BN(2)).mul(supplyMinusLocked);

    const totalSellExpect = numerator.div(denominator);
    if (totalSellExpect.gt(U64_MAX)) throw Error("total sell gt u64 max");
    if (totalSellExpect.lte(new BN(0))) throw Error("total sell need gt 0");

    // if (!totalSell.eq(totalSellExpect)) throw Error('invalid input')

    const aX128 = totalFundRaising.shln(129).div(totalSellExpect.mul(totalSellExpect));
    if (aX128.gt(U128_MAX)) throw Error("a need lte u128 max");
    if (aX128.lte(new BN(0))) throw Error("a need gt 0");

    const { low, high } = this.splitSlope(aX128);
    return { a: low, b: high, c: totalSellExpect };
  }

  static buyExactIn({
    poolInfo,
    amount,
  }: {
    poolInfo: ReturnType<typeof LaunchpadPool.decode> | PoolBaseAmount;
    amount: BN;
  }): BN {
    const newQuote = poolInfo.realB.add(amount);
    const newBase = this.baseAt(this.slopeOf(poolInfo), newQuote);
    const amountOut = newBase.sub(poolInfo.realA);
    if (amountOut.isNeg()) throw Error("math overflow");
    return amountOut;
  }

  static buyExactOut({
    poolInfo,
    amount,
  }: {
    poolInfo: ReturnType<typeof LaunchpadPool.decode> | PoolBaseAmount;
    amount: BN;
  }): BN {
    const newBase = poolInfo.realA.add(amount);
    const newQuote = this.quoteAt(this.slopeOf(poolInfo), newBase);
    const amountIn = newQuote.sub(poolInfo.realB);
    if (amountIn.isNeg()) throw Error("math overflow");
    return amountIn;
  }

  static sellExactIn({
    poolInfo,
    amount,
  }: {
    poolInfo: ReturnType<typeof LaunchpadPool.decode> | PoolBaseAmount;
    amount: BN;
  }): BN {
    const newBase = poolInfo.realA.sub(amount);
    if (newBase.isNeg()) throw Error("math overflow");
    const newQuote = this.quoteAt(this.slopeOf(poolInfo), newBase);
    const amountOut = poolInfo.realB.sub(newQuote);
    if (amountOut.isNeg()) throw Error("math overflow");
    return amountOut;
  }

  static sellExactOut({
    poolInfo,
    amount,
  }: {
    poolInfo: ReturnType<typeof LaunchpadPool.decode> | PoolBaseAmount;
    amount: BN;
  }): BN {
    const newQuote = poolInfo.realB.sub(amount);
    if (newQuote.isNeg()) throw Error("math overflow");
    const newBase = this.baseAt(this.slopeOf(poolInfo), newQuote);
    const amountIn = poolInfo.realA.sub(newBase);
    if (amountIn.isNeg()) throw Error("math overflow");
    if (amountIn.lte(new BN(0))) throw Error("invalid input: zero base in");
    return amountIn;
  }
}
