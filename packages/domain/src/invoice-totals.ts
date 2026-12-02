import { dec, money, round2, sum } from "./money.js";
import { taxFreeInvoiceTotals } from "./invoice-money.js";

export type BillDiscount = { mode: "amount" | "percent"; value: string };
export type InvoiceLineAmount = { qty: string; rate: string; discount?: string };

export function calculateInvoiceTotals(
  inputs: readonly InvoiceLineAmount[],
  discount: BillDiscount = { mode: "amount", value: "" },
  roundOff = true,
) {
  const lines = inputs.map((line) => {
    const qty = dec(line.qty);
    const rate = dec(line.rate);
    const reduction = dec(line.discount || "0");
    const gross = round2(qty.times(rate));
    if (!qty.isFinite() || !rate.isFinite() || !reduction.isFinite() ||
        !qty.gt(0) || rate.lt(0) || reduction.lt(0) || reduction.gt(gross)) {
      throw new RangeError("invalid_invoice_line");
    }
    const lineDiscount = round2(reduction);
    return { gross: money(gross), discount: money(lineDiscount), subtotal: money(gross.minus(lineDiscount)) };
  });
  const subtotal = sum(lines.map((line) => line.subtotal));
  const value = discount.value.trim() || "0";
  if (!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(value)) {
    throw new RangeError("invalid_bill_discount");
  }
  const requested = dec(value);
  if (discount.mode === "percent" ? requested.gt(100) : requested.gt(subtotal)) {
    throw new RangeError("bill_discount_exceeds_subtotal");
  }
  const amount = round2(discount.mode === "percent" ? subtotal.times(requested).div(100) : requested);
  const posted = taxFreeInvoiceTotals(lines.map((line) => ({ qty: 1, rate: line.subtotal })), { discount: amount, roundOff });
  return { lines, subtotal: posted.subtotal, billDiscount: money(amount), net: posted.net,
    roundOff: posted.roundOff, grandTotal: posted.total };
}
