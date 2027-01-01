// Run against the built SDK: node --test test/cpmmPriceImpact.test.js
const assert = require("node:assert/strict");
const { before, test } = require("node:test");
const BN = require("bn.js");
const { Connection, Keypair } = require("@solana/web3.js");
const Decimal = require("decimal.js").default;
const { Raydium } = require("../lib");

const key = (seed) => Keypair.fromSeed(Buffer.alloc(32, seed)).publicKey;
const unit = (decimals) => new BN(10).pow(new BN(decimals));

let sdk;
before(async () => {
  sdk = await Raydium.load({
    connection: new Connection("http://127.0.0.1:19999"),
    owner: key(99),
    disableLoadToken: true,
    disableFeatureCheck: true,
    tokenAccounts: [],
    tokenAccountRawInfos: [],
  });
});

// 1,000 A and 60,000 B, so 1 A = 60 B, with a 0.25% trade fee
function pool(decimalsA, decimalsB) {
  const baseReserve = new BN(1000).mul(unit(decimalsA));
  const quoteReserve = new BN(60000).mul(unit(decimalsB));
  return {
    mintA: { address: key(1).toBase58(), decimals: decimalsA },
    mintB: { address: key(2).toBase58(), decimals: decimalsB },
    baseReserve,
    quoteReserve,
    // same formula as getRpcPoolInfos
    poolPrice: new Decimal(quoteReserve.toString())
      .div(new Decimal(10).pow(decimalsB))
      .div(new Decimal(baseReserve.toString()).div(new Decimal(10).pow(decimalsA))),
    configInfo: {
      tradeFeeRate: new BN(2500),
      creatorFeeRate: new BN(0),
      protocolFeeRate: new BN(0),
      fundFeeRate: new BN(0),
    },
    feeOn: 0,
    enableCreatorFee: false,
  };
}

function priceImpact(pool, baseIn, swapBaseIn) {
  const [reserveIn, reserveOut] = baseIn
    ? [pool.baseReserve, pool.quoteReserve]
    : [pool.quoteReserve, pool.baseReserve];
  // 1% of the input reserve in, or 1/101 of the output reserve out, which takes 1% of the input reserve after the fee
  const amountIn = swapBaseIn ? reserveIn.divn(100) : reserveOut.divn(101);
  return sdk.cpmm
    .computeSwapAmount({
      pool,
      amountIn,
      outputMint: (baseIn ? pool.mintB : pool.mintA).address,
      slippage: 0.01,
      swapBaseIn,
    })
    .priceImpact.toNumber();
}

const near = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-6, `expected about ${expected}, got ${actual}`);

for (const [decimalsA, decimalsB] of [
  [6, 6],
  [9, 6],
  [6, 9],
]) {
  for (const baseIn of [true, false]) {
    // In both cases the average price is the pool price * 0.9975 / (1 + input after the fee / input reserve)
    test(`exact in: decimals=${decimalsA}/${decimalsB}, baseIn=${baseIn}`, () => {
      near(priceImpact(pool(decimalsA, decimalsB), baseIn, true), 1 - 0.9975 / 1.009975);
    });

    test(`exact out: decimals=${decimalsA}/${decimalsB}, baseIn=${baseIn}`, () => {
      near(priceImpact(pool(decimalsA, decimalsB), baseIn, false), 1 - 0.9975 / 1.01);
    });
  }
}
