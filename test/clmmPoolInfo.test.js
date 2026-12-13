// Run against the built SDK: node --test test/clmmPoolInfo.test.js
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { Connection, PublicKey } = require("@solana/web3.js");
const { AccountLayout, MintLayout, TOKEN_PROGRAM_ID } = require("@solana/spl-token");
const { Raydium } = require("../lib");

const key = (seed) => new PublicKey(Buffer.alloc(32, seed));

async function fixture(withTickArrays) {
  const mintA = key(1);
  const mintB = key(2);
  const id = key(3);
  const programId = key(4);
  const vaultA = key(5);
  const vaultB = key(6);
  const poolId = id.toBase58();

  const mintData = Buffer.alloc(MintLayout.span);
  MintLayout.encode(
    {
      mintAuthorityOption: 0,
      mintAuthority: PublicKey.default,
      supply: 0n,
      decimals: 6,
      isInitialized: true,
      freezeAuthorityOption: 0,
      freezeAuthority: PublicKey.default,
    },
    mintData,
  );
  const vaultData = Buffer.alloc(AccountLayout.span);
  vaultData.writeBigUInt64LE(42n, 64);
  const accounts = new Map([
    [mintA.toBase58(), mintData],
    [mintB.toBase58(), mintData],
    [vaultA.toBase58(), vaultData],
    [vaultB.toBase58(), vaultData],
  ]);
  const connection = new Connection("http://127.0.0.1:19999");
  connection.getMultipleAccountsInfo = async (addresses) =>
    addresses.map((address) => {
      const data = accounts.get(address.toBase58());
      assert.ok(data, "test must use only mock accounts");
      return { data, executable: false, lamports: 1, owner: TOKEN_PROGRAM_ID, rentEpoch: 0 };
    });

  const sdk = await Raydium.load({
    connection,
    disableLoadToken: true,
    disableFeatureCheck: true,
    tokenAccounts: [],
    tokenAccountRawInfos: [],
  });

  const rpcPoolInfo = { mintA, mintB, vaultA, vaultB, programId, startTime: 0, rewardInfos: [] };
  const computePoolInfo = {
    id,
    programId,
    rewardInfos: [],
    currentPrice: { toNumber: () => 1 },
    ammConfig: { id: key(7), tradeFeeRate: 0 },
    startTime: 0,
    exBitmapAccount: key(8),
    observationId: key(9),
  };
  const tickArray = { address: key(10), startTickIndex: 0 };
  const otherPoolId = key(11).toBase58();
  const computePoolTickData = { [otherPoolId]: { 0: { address: key(12), startTickIndex: 0 } } };
  if (withTickArrays) computePoolTickData[poolId] = { 0: tickArray };

  sdk.clmm.getRpcClmmPoolInfo = async () => rpcPoolInfo;
  sdk.clmm.getComputeClmmPoolInfos = async () => ({
    computeClmmPoolInfo: { [poolId]: computePoolInfo },
    computePoolTickData,
  });

  return { sdk, poolId, tickArray, computePoolTickData };
}

test("getPoolInfoFromRpc returns no tick arrays if the requested pool has no cache entry", async () => {
  const { sdk, poolId, computePoolTickData } = await fixture(false);
  const result = await sdk.clmm.getPoolInfoFromRpc(poolId);
  assert.deepEqual(result.tickArrays, []);
  assert.deepEqual(result.tickData, computePoolTickData);
  assert.equal(result.poolInfo.id, poolId);
  assert.equal(result.poolInfo.mintAmountA, 42);
  assert.equal(result.poolInfo.mintAmountB, 42);
});

test("getPoolInfoFromRpc still returns initialized tick arrays", async () => {
  const { sdk, poolId, tickArray } = await fixture(true);
  const result = await sdk.clmm.getPoolInfoFromRpc(poolId);
  assert.deepEqual(result.tickArrays, [tickArray]);
});
