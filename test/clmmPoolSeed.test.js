const assert = require("node:assert/strict");
const { test } = require("node:test");
const { Connection, PublicKey } = require("@solana/web3.js");
const { TOKEN_PROGRAM_ID } = require("@solana/spl-token");
const Decimal = require("decimal.js");
const { getPdaCustomizablePoolV2Id, Raydium, TxVersion } = require("../lib");

const programId = new PublicKey(1);
const ammConfig = { id: new PublicKey(2), tickSpacing: 1, tradeFeeRate: 0 };
const [mintA, mintB] = [new PublicKey(3), new PublicKey(4)];
const mint = (address) => ({ address: address.toBase58(), decimals: 6, programId: TOKEN_PROGRAM_ID.toBase58() });
const poolId = (index) => getPdaCustomizablePoolV2Id(programId, ammConfig.id, mintA, mintB, index).publicKey;

async function build(options, freeSeeds) {
  const connection = new Connection("http://127.0.0.1:8899");
  connection.getMultipleAccountsInfo = async (keys) => {
    assert.notEqual(freeSeeds, undefined, "unexpected seed scan");
    assert.equal(keys.length, 100);
    const available = new Set(freeSeeds.map((index) => poolId(index).toBase58()));
    return keys.map((key) => (available.has(key.toBase58()) ? null : {}));
  };
  const sdk = await Raydium.load({
    connection,
    owner: new PublicKey(5),
    disableFeatureCheck: true,
    disableLoadToken: true,
  });
  return sdk.clmm.createCustomizablePoolV2({
    programId,
    ammConfig,
    mint1: mint(mintB),
    mint2: mint(mintA),
    initialPrice: new Decimal(1),
    txVersion: TxVersion.LEGACY,
    ...options,
  });
}

function checkSeed({ transaction, extInfo }, index) {
  const ix = transaction.instructions.find((item) => item.programId.equals(programId));
  assert.equal(ix.data.readUInt16LE(ix.data.length - 2), index);
  assert.ok(ix.keys[3].pubkey.equals(poolId(index)));
  assert.equal(extInfo.address.id, poolId(index).toBase58());
}

test("uses the first free seed in the scanned range", async () => {
  for (const seeds of [[1, 2], [4, 8], [100]]) checkSeed(await build({}, seeds), seeds[0]);
});

test("rejects a full seed range instead of reusing seed 1", async () => {
  await assert.rejects(build({}, []), /no available seed index/i);
});

test("forerunCreate skips the scan and respects an explicit seed", async () => {
  checkSeed(await build({ forerunCreate: true }), 1);
  checkSeed(await build({ forerunCreate: true, seedIndex: 2 }), 2);
});

test("explicit seeds bypass the scan and fit in a nonzero u16", async () => {
  for (const seedIndex of [1, 101, 65535]) checkSeed(await build({ seedIndex }), seedIndex);
  for (const seedIndex of [0, -1, 1.5, 65536, NaN, Infinity]) {
    await assert.rejects(build({ seedIndex }), /seedIndex must be/);
  }
});
