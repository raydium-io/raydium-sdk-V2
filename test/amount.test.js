// Run against the built SDK: node --test test/amount.test.js
const assert = require("node:assert/strict");
const { test } = require("node:test");
const BN = require("bn.js");
const { Currency, CurrencyAmount, Token, TokenAmount } = require("../lib");

const token = new Token({ mint: "TEST", decimals: 6, skipMint: true });

for (const [name, Amount, unit] of [
  ["TokenAmount", TokenAmount, token],
  ["CurrencyAmount", CurrencyAmount, Currency.SOL],
]) {
  test(`${name} scales a non-raw BN without changing the input`, () => {
    const value = new BN("9007199254740993");
    const amount = new Amount(unit, value, false);
    assert.equal(amount.raw.toString(), "9007199254740993" + "0".repeat(unit.decimals));
    assert.equal(value.toString(), "9007199254740993");
    assert.equal(new Amount(unit, new BN(-2), false).raw.toString(), "-2" + "0".repeat(unit.decimals));
  });

  test(`${name} leaves raw BN amounts in base units`, () => {
    assert.equal(new Amount(unit, new BN(2)).raw.toString(), "2");
  });
}
