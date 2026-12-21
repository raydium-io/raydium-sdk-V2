// Run against the built SDK with node --test.
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { Keypair, SystemProgram } = require("@solana/web3.js");
const { buildV1Transaction, buildV1TransactionWithSimulation, serializeV1Transaction } = require("../lib");
const { getCompiledTransactionMessageDecoder } = require("@solana/transaction-messages");

const payer = Keypair.fromSeed(Buffer.alloc(32, 7)).publicKey;
const destination = Keypair.fromSeed(Buffer.alloc(32, 8)).publicKey;
const recentBlockhash = Keypair.fromSeed(Buffer.alloc(32, 9)).publicKey.toBase58();
const instructions = [SystemProgram.transfer({ fromPubkey: payer, toPubkey: destination, lamports: 10 })];
const baseParams = {
  payer,
  recentBlockhash,
  lastValidBlockHeight: 123,
  instructions,
  computeUnitLimit: 600_000,
  priorityFeeLamports: 12_345n,
  loadedAccountsDataSize: 98_304,
};

const decodeConfig = (transaction) => {
  const message = getCompiledTransactionMessageDecoder().decode(transaction.messageBytes);
  return {
    configMask: message.configMask,
    configValues: message.configValues,
    lifetime: transaction.lifetimeConstraint,
  };
};

test("sizes a V1 transaction from a successful simulation", async () => {
  const seen = [];
  const simulated = await buildV1TransactionWithSimulation(baseParams, async (wire) => {
    seen.push(wire);
    return { value: { err: null, unitsConsumed: 321_001n } };
  });
  const expected = buildV1Transaction({ ...baseParams, computeUnitLimit: 353_102 });
  assert.equal(seen.length, 1);
  assert.equal(typeof seen[0], "string");
  assert.ok(Buffer.from(seen[0], "base64").length > 0);
  const provisional = serializeV1Transaction(buildV1Transaction(baseParams));
  assert.deepEqual(Buffer.from(seen[0], "base64"), Buffer.from(provisional, "base64"));
  assert.deepEqual(simulated.messageBytes, expected.messageBytes);
  assert.equal(simulated.lifetimeConstraint.lastValidBlockHeight, 123n);
  assert.deepEqual(decodeConfig(simulated), decodeConfig(expected));
});

test("applies the caller cap and keeps the priority fee", async () => {
  const params = { ...baseParams, computeUnitLimit: 400_000 };
  const simulated = await buildV1TransactionWithSimulation(params, async () => ({
    value: { err: null, unitsConsumed: 390_000n },
  }));
  const expected = buildV1Transaction({ ...params, computeUnitLimit: 400_000 });
  assert.deepEqual(simulated.messageBytes, expected.messageBytes);
  const decoded = decodeConfig(simulated);
  assert.equal(decoded.configValues[0].value, 12_345n);
  assert.equal(decoded.configValues[1].value, 400_000);
});

test("rejects unsuccessful or unusable simulation results", async () => {
  const cases = [
    { err: { InstructionError: [0, "Custom"] }, unitsConsumed: 100n },
    { err: null },
    { err: null, unitsConsumed: 0n },
    { err: null, unitsConsumed: -1n },
    { err: null, unitsConsumed: 1_400_001n },
  ];
  for (const value of cases) {
    await assert.rejects(
      buildV1TransactionWithSimulation(baseParams, async () => ({ value })),
      /simulation|unitsConsumed/i,
    );
  }
});

test("propagates simulation transport errors", async () => {
  await assert.rejects(
    buildV1TransactionWithSimulation(baseParams, async () => {
      throw new Error("RPC unavailable");
    }),
    /RPC unavailable/,
  );
});
