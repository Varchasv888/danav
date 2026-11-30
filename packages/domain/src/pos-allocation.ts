/**
 * Allocates a nonnegative discount over nonnegative line amounts, all in paise.
 * Round cumulative shares so no line absorbs an oversized rounding remainder.
 */
export function allocatePosDiscount(amounts: readonly bigint[], discount: bigint): bigint[] {
  if (discount < 0n || amounts.some((amount) => amount < 0n)) {
    throw new RangeError("negative_discount_or_amount");
  }
  const subtotal = amounts.reduce((total, amount) => total + amount, 0n);
  if (discount > subtotal) throw new RangeError("discount_exceeds_amount");
  if (subtotal === 0n) return amounts.map(() => 0n);

  let runningAmount = 0n;
  let allocated = 0n;
  return amounts.map((amount) => {
    runningAmount += amount;
    const roundedCumulative = (2n * discount * runningAmount + subtotal) / (2n * subtotal);
    const lineShare = roundedCumulative - allocated;
    allocated = roundedCumulative;
    return lineShare;
  });
}
