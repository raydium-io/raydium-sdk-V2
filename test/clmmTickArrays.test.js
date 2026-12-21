const assert = require("node:assert/strict");
const { test } = require("node:test");
const { PublicKey } = require("@solana/web3.js");
const { PoolUtils, TickArrayBitmapExtensionLayout, TickArrayLayout, getPdaTickArrayAddress } = require("../lib");

test("fetchMultiplePoolTickArrays keeps empty pools alongside initialized pools", async () => {
  const empty = {
    id: new PublicKey(1),
    programId: new PublicKey(2),
    tickSpacing: 1,
    tickCurrent: 0,
    tickArrayBitmap: Buffer.alloc(128),
    exBitmapInfo: TickArrayBitmapExtensionLayout.decode(Buffer.alloc(TickArrayBitmapExtensionLayout.span)),
  };
  const active = { ...empty, id: new PublicKey(3), tickArrayBitmap: Buffer.from(empty.tickArrayBitmap) };
  active.tickArrayBitmap[64] = 1; // Bit 512 marks the array starting at tick 0.
  const { publicKey } = getPdaTickArrayAddress(active.programId, active.id, 0);
  const data = Buffer.alloc(TickArrayLayout.span);
  active.id.toBuffer().copy(data, TickArrayLayout.offsetOf("poolId"));
  const connection = {
    getMultipleAccountsInfo: async (keys) => keys.map((key) => (key.equals(publicKey) ? { data } : null)),
  };

  const cache = await PoolUtils.fetchMultiplePoolTickArrays({ connection, poolKeys: [empty, active] });

  assert.deepEqual(cache[empty.id], {});
  assert.ok(cache[active.id][0].address.equals(publicKey));
});
