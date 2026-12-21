// Run against the built SDK with node --test test/v1ComputeBudget.test.js
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { ComputeBudgetProgram, Keypair, SystemProgram, TransactionInstruction } = require("@solana/web3.js");
const { getCompiledTransactionMessageDecoder, decompileTransactionMessage } = require("@solana/transaction-messages");
const { TxBuilder } = require("../lib");

const feePayer = Keypair.generate().publicKey;
const lifetime = { recentBlockhash: feePayer.toBase58(), lastValidBlockHeight: 123 };
const transfer = SystemProgram.transfer({ fromPubkey: feePayer, toPubkey: Keypair.generate().publicKey, lamports: 1 });
const limit = ComputeBudgetProgram.setComputeUnitLimit({ units: 200001 });
const price = ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 7 });

function builder(instructions, endInstructions = []) {
  const tx = new TxBuilder({ feePayer, cluster: "devnet" });
  tx.getComputeBudgetConfig = async () => {
    throw new Error("unexpected fee lookup");
  };
  return tx.addInstruction({ instructions, endInstructions });
}

function decode(transaction) {
  const compiled = getCompiledTransactionMessageDecoder().decode(transaction.messageBytes);
  assert.equal(compiled.version, 1);
  assert.equal(compiled.numInstructions, 1);
  assert.ok(!compiled.staticAccounts.includes(ComputeBudgetProgram.programId.toBase58()));
  return decompileTransactionMessage(compiled).config;
}

test("V1 moves inline limits and per-CU prices to the header without mutating legacy instructions", async () => {
  const tx = builder([limit, transfer], [price]);
  const { transaction } = await tx.buildV1(lifetime);
  const config = decode(transaction);
  assert.equal(config.computeUnitLimit, 200001);
  assert.equal(config.priorityFeeLamports, 2n);
  assert.deepEqual(tx.pureAllInstructions, [transfer]);
  assert.deepEqual(tx.allInstructions, [limit, transfer, price]);
});

test("split V1 messages inherit the full budget and preserve bigint prices", async () => {
  const microLamports = 9007199254740993n;
  const loaded = new TransactionInstruction({
    programId: ComputeBudgetProgram.programId,
    keys: [],
    data: Buffer.from([4, 0, 0, 16, 0]),
  });
  const tx = builder([
    limit,
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports }),
    ComputeBudgetProgram.requestHeapFrame({ bytes: 65536 }),
    loaded,
    transfer,
    transfer,
  ]);
  const { transactions } = await tx.sizeCheckBuildV1({ ...lifetime, insCountLimit: 1 });
  assert.equal(transactions.length, 2);
  for (const transaction of transactions) {
    const config = decode(transaction);
    assert.equal(config.priorityFeeLamports, (microLamports * 200001n + 999999n) / 1000000n);
    assert.equal(config.heapSize, 65536);
    assert.equal(config.loadedAccountsDataSizeLimit, 1048576);
  }
});

test("explicit V1 settings win, including a zero fee", async () => {
  const tx = builder([limit, price, transfer]);
  tx.setCustomComputeBudget({ units: 400000, microLamports: 50 });
  const { transaction } = await tx.buildV1({ ...lifetime, computeUnitLimit: 300000, priorityFeeLamports: 0 });
  const config = decode(transaction);
  assert.equal(config.computeUnitLimit, 300000);
  assert.equal(config.priorityFeeLamports, 0n);
});

test("reject ambiguous or malformed budgets before splitting", async () => {
  await assert.rejects(builder([price, transfer, price]).sizeCheckBuildV1(lifetime), /Duplicate/);
  const malformed = new TransactionInstruction({ programId: price.programId, keys: [], data: Buffer.from([3]) });
  await assert.rejects(builder([malformed, transfer]).buildV1(lifetime), /Invalid/);
});

test("an inline heap request still inherits the estimated price and limit", async () => {
  const tx = builder([ComputeBudgetProgram.requestHeapFrame({ bytes: 65536 }), transfer]);
  tx.getComputeBudgetConfig = async () => ({ units: 400000, microLamports: 25 });
  const { transaction } = await tx.buildV1(lifetime);
  const config = decode(transaction);
  assert.equal(config.computeUnitLimit, 400000);
  assert.equal(config.priorityFeeLamports, 10n);
  assert.equal(config.heapSize, 65536);
});
