const assert = require("node:assert/strict");
const { test } = require("node:test");
const { ComputeBudgetProgram } = require("@solana/web3.js");
const { addComputeBudget, InstructionType } = require("../lib");

const computeBudgetProgram = ComputeBudgetProgram.programId.toBase58();
const dataHex = (instruction) => Buffer.from(instruction.data).toString("hex");

test("omitting compute budget values returns no instructions", () => {
  assert.deepEqual(addComputeBudget({}), { instructions: [], instructionTypes: [] });
  assert.deepEqual(addComputeBudget({ units: 0, microLamports: 0, loadedAccountsDataSize: 0 }), {
    instructions: [],
    instructionTypes: [],
  });
});

test("encodes all compute budget settings in stable order with no accounts", () => {
  const result = addComputeBudget({ microLamports: 7, units: 200001, loadedAccountsDataSize: 65536 });

  assert.deepEqual(result.instructionTypes, [
    InstructionType.SetComputeUnitPrice,
    InstructionType.SetComputeUnitLimit,
    InstructionType.SetLoadedAccountsDataSizeLimit,
  ]);
  assert.deepEqual(
    result.instructions.map((instruction) => instruction.programId.toBase58()),
    [computeBudgetProgram, computeBudgetProgram, computeBudgetProgram],
  );
  assert.deepEqual(
    result.instructions.map((instruction) => instruction.keys),
    [[], [], []],
  );
  assert.deepEqual(result.instructions[0], ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 7 }));
  assert.deepEqual(result.instructions[1], ComputeBudgetProgram.setComputeUnitLimit({ units: 200001 }));
  assert.deepEqual(result.instructions.map(dataHex), ["030700000000000000", "02410d0300", "0400000100"]);
});

test("preserves the full safe integer priority fee without rounding", () => {
  const result = addComputeBudget({ microLamports: Number.MAX_SAFE_INTEGER });
  assert.equal(result.instructions.length, 1);
  assert.equal(dataHex(result.instructions[0]), "03ffffffffffff1f00");
});

test("preserves bigint prices across the full u64 range", () => {
  const microLamports = 0xffff_ffff_ffff_ffffn;
  const { instructions } = addComputeBudget({ microLamports });
  assert.deepEqual(instructions, [ComputeBudgetProgram.setComputeUnitPrice({ microLamports })]);
  assert.deepEqual(addComputeBudget({ microLamports: 0n }).instructions, []);
});

test("rejects values outside compute budget wire formats", () => {
  const invalid = [
    { microLamports: -1 },
    { microLamports: -1n },
    { microLamports: 1n << 64n },
    { units: -1 },
    { units: 1.5 },
    { units: Number.NaN },
    { units: 0x1_0000_0000 },
    { loadedAccountsDataSize: -1 },
    { loadedAccountsDataSize: 1.5 },
    { loadedAccountsDataSize: 0x1_0000_0000 },
    { microLamports: Number.MAX_SAFE_INTEGER + 1 },
  ];

  for (const config of invalid) {
    assert.throws(() => addComputeBudget(config));
  }
});
