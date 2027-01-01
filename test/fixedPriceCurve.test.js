// Run against the built SDK: node --test test/fixedPriceCurve.test.js
const assert = require("node:assert/strict");
const { test } = require("node:test");
const BN = require("bn.js");
const { Curve } = require("../lib");

const totalSellA = new BN("500000000000000");
const totalFundRaisingB = new BN("85000000000");
const [decimalA, decimalB, curveType] = [6, 9, 1];

for (const soldPercent of [0, 25, 50, 99, 100]) {
  test(`fixed price curve: the end price is the fixed price with ${soldPercent}% sold`, () => {
    const poolInfo = {
      virtualA: totalSellA,
      virtualB: totalFundRaisingB,
      realA: totalSellA.muln(soldPercent).divn(100),
      realB: totalFundRaisingB.muln(soldPercent).divn(100),
      totalSellA,
      totalFundRaisingB,
    };
    const params = { poolInfo, curveType, decimalA, decimalB };

    // 85 B for 500,000,000 A
    assert.equal(Curve.getPoolEndPriceReal(params).toNumber(), 85 / 500_000_000);
    assert.equal(Curve.getPoolEndPriceReal(params).toString(), Curve.getPrice(params).toString());
  });
}
