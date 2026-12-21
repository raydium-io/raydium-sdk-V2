import { setTransactionMessageComputeUnitLimit } from "@solana/transaction-messages";
import { compileTransaction, type Base64EncodedWireTransaction, type Transaction } from "@solana/transactions";
import { buildV1TransactionMessage, serializeV1Transaction, type BuildV1TxParams } from "./buildV1Tx";

type SimulateV1 = (wire: Base64EncodedWireTransaction) => Promise<{ value: { err: unknown; unitsConsumed?: bigint } }>;

/**
 * Simulate the unsigned V1 transaction once and reserve 10% above measured usage.
 * The supplied computeUnitLimit is a ceiling. The total priority fee stays fixed.
 *
 * @example
 * ```ts
 * const tx = await buildV1TransactionWithSimulation(params, (wire) =>
 *   rpc.simulateTransaction(wire, { encoding: "base64", sigVerify: false }).send(),
 * );
 * ```
 */
export async function buildV1TransactionWithSimulation(
  params: BuildV1TxParams,
  simulate: SimulateV1,
): Promise<Transaction> {
  const { computeUnitLimit } = params;
  const message = buildV1TransactionMessage(params);
  const { value } = await simulate(serializeV1Transaction(compileTransaction(message)));
  if (value.err !== null) throw new Error("V1 transaction simulation failed");

  const consumed = value.unitsConsumed;
  if (typeof consumed !== "bigint" || consumed <= BigInt(0) || consumed > computeUnitLimit) {
    throw new RangeError("Expected positive unitsConsumed within the requested compute limit");
  }
  const limit = Math.min(computeUnitLimit, Math.ceil((Number(consumed) * 11) / 10));
  return compileTransaction(setTransactionMessageComputeUnitLimit(limit, message));
}
