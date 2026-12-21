// Run against the built SDK: node --test test/ammLpDecimals.test.js
const assert = require("node:assert/strict");
const { test } = require("node:test");
const BN = require("bn.js");
const Decimal = require("decimal.js");
const { Keypair } = require("@solana/web3.js");
const { AMM_V4, getAssociatedPoolKeys, OPEN_BOOK_PROGRAM, toAmmComputePoolInfo } = require("../lib");

const key = (seed) => Keypair.fromSeed(Buffer.alloc(32, seed)).publicKey;

const rpcPool = (baseDecimal, quoteDecimal, lpReserve) => ({
  status: new BN(6),
  programId: AMM_V4,
  baseMint: key(1),
  quoteMint: key(2),
  lpMint: key(3),
  marketId: key(4),
  baseDecimal: new BN(baseDecimal),
  quoteDecimal: new BN(quoteDecimal),
  baseReserve: new BN(1),
  quoteReserve: new BN(1),
  mintAAmount: new BN(1),
  mintBAmount: new BN(1),
  poolPrice: new Decimal(1),
  tradeFeeNumerator: new BN(25),
  tradeFeeDenominator: new BN(10000),
  poolOpenTime: new BN(0),
  lpReserve: new BN(lpReserve),
});

test("amm v4 lp mint uses the base mint decimals", () => {
  // same shape as SOL-USDC, 9 and 6 decimals with a 9 decimals lp mint
  const info = toAmmComputePoolInfo({ pool: rpcPool(9, 6, "60049015086290") }).pool;
  assert.equal(info.lpMint.decimals, 9);
  assert.equal(info.lpAmount, 60049.01508629);

  const keys = getAssociatedPoolKeys({
    version: 4,
    marketVersion: 3,
    marketId: key(4),
    baseMint: key(1),
    quoteMint: key(2),
    baseDecimals: 9,
    quoteDecimals: 6,
    programId: AMM_V4,
    marketProgramId: OPEN_BOOK_PROGRAM,
  });
  assert.equal(info.lpMint.decimals, keys.lpDecimals);
});

test("amm v4 lp mint decimals when the base mint has fewer decimals", () => {
  const info = toAmmComputePoolInfo({ pool: rpcPool(6, 9, "5000000") }).pool;
  assert.equal(info.lpMint.decimals, 6);
  assert.equal(info.lpAmount, 5);
});
