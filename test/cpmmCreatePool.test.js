// Run against the built SDK: node --test test/cpmmCreatePool.test.js
const assert = require("node:assert/strict");
const { test } = require("node:test");
const BN = require("bn.js");
const { PublicKey, TransactionMessage } = require("@solana/web3.js");
const { TOKEN_PROGRAM_ID } = require("@solana/spl-token");
const { makeCreateCpmmPoolInInstruction, makeCreateCpmmPoolV2InInstruction } = require("../lib");

const key = (seed) => new PublicKey(Buffer.alloc(32, seed));

for (const [name, build] of [
  ["Initialize", makeCreateCpmmPoolInInstruction],
  ["InitializeV2", (...args) => makeCreateCpmmPoolV2InInstruction(...args, null)],
]) {
  test(`${name} keeps the pool creator writable with a separate fee payer`, () => {
    const creator = key(2);
    const instruction = build(
      key(1),
      creator,
      key(3),
      key(4),
      key(5),
      key(6),
      key(7),
      key(8),
      key(9),
      key(10),
      key(11),
      key(12),
      key(13),
      key(14),
      TOKEN_PROGRAM_ID,
      TOKEN_PROGRAM_ID,
      key(15),
      new BN(1),
      new BN(1),
      new BN(0),
    );
    const message = new TransactionMessage({
      payerKey: key(16),
      recentBlockhash: key(17).toBase58(),
      instructions: [instruction],
    });

    const legacy = message.compileToLegacyMessage();
    const legacyCreatorIndex = legacy.accountKeys.findIndex((account) => account.equals(creator));
    assert.ok(legacyCreatorIndex > 0);
    assert.ok(legacy.isAccountSigner(legacyCreatorIndex));
    assert.ok(legacy.isAccountWritable(legacyCreatorIndex));

    const v0 = message.compileToV0Message();
    const v0CreatorIndex = v0.staticAccountKeys.findIndex((account) => account.equals(creator));
    assert.ok(v0CreatorIndex > 0);
    assert.ok(v0.isAccountSigner(v0CreatorIndex));
    assert.ok(v0.isAccountWritable(v0CreatorIndex));
  });
}
