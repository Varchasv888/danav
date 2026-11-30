import { dec, money, round2, roundOffToRupee, sum, type DecimalInput } from "./money.js";
import { allocatePosDiscount } from "./pos-allocation.js";

export interface TaxFreePosLine {
  qty: DecimalInput;
  price: DecimalInput;
  discount?: DecimalInput;
}

const fromPaise = (value: bigint) => dec(value.toString()).div(100);

/** Uses pre-tax catalogue prices and leaves payment/loyalty settlement to the existing POS rules. */
export function taxFreePosBill(
  lines: readonly TaxFreePosLine[],
  options: { billDiscount?: DecimalInput; roundOff?: boolean } = {},
) {
  if (!lines.length) throw new Error("no_lines");
  const prepared = lines.map((line) => {
    const qty = dec(line.qty);
    const price = dec(line.price);
    const discount = dec(line.discount ?? 0);
    if (!qty.isFinite() || !qty.gt(0) || !price.isFinite() || price.isNegative()
      || !discount.isFinite() || discount.isNegative()) throw new Error("invalid_pos_line");
    const gross = qty.times(price);
    if (discount.gt(gross)) throw new Error("discount_exceeds_amount");
    return { qty, price, gross, net: round2(gross.minus(discount)) };
  });
  const discount = dec(options.billDiscount ?? 0);
  if (!discount.isFinite() || discount.isNegative()) throw new Error("invalid_bill_discount");
  const shares = allocatePosDiscount(prepared.map((line) => BigInt(line.net.times(100).toFixed(0))),
    BigInt(round2(discount).times(100).toFixed(0)));
  const output = prepared.map((line, index) => {
    const net = line.net.minus(fromPaise(shares[index]!));
    return { qty: line.qty.toString(), price: line.price.toFixed(4), discount: money(round2(line.gross).minus(net)), total: money(net) };
  });
  const exact = sum(output.map((line) => line.total));
  const rounded = options.roundOff === false ? { rounded: money(exact), roundOff: "0.00" } : roundOffToRupee(exact);
  return { lines: output, billDiscount: money(discount), net: money(exact), total: rounded.rounded, roundOff: rounded.roundOff };
}

/** Prorates the amounts actually paid under a tax-free bill, including both kinds of discount. */
export function taxFreePosReturn(lines: readonly { soldQty: DecimalInput; returnedQty: DecimalInput; charged: DecimalInput }[]) {
  const parts = lines.map((line) => {
    const sold = dec(line.soldQty);
    const returned = dec(line.returnedQty);
    const charged = dec(line.charged);
    if (!sold.isFinite() || !returned.isFinite() || !charged.isFinite() || !sold.gt(0) ||
      !returned.gt(0) || returned.gt(sold) || charged.isNegative()) throw new Error("invalid_return_line");
    return money(charged.times(returned).div(sold));
  });
  const { rounded: refund, roundOff } = roundOffToRupee(sum(parts));
  return { parts, refund, roundOff };
}
