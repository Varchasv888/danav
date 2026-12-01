import { describe, expect, it } from "vitest";
import { posBill, settlePayments } from "../src/pos.js";
import { taxFreePosBill, taxFreePosReturn } from "../src/tax-free-pos.js";

describe("Manav tax-free counter", () => {
  it("preserves the untaxed bill total through discount, rounding and mixed payments", () => {
    const lines = [{ qty: 1, price: "100.0000", discount: "2.27" }, { qty: 2, price: "3.50" }];
    const bill = taxFreePosBill(lines, { billDiscount: "5" });
    const original = posBill(lines.map((line) => ({ ...line, gstRate: 0 })), { billDiscount: "5", inclusive: false });
    expect(bill).toMatchObject({ billDiscount: "5.00", total: original.total, roundOff: original.roundOff });
    expect(settlePayments(bill.total, [{ mode: "upi", amount: "40" }, { mode: "cash", amount: "60" }]))
      .toMatchObject({ cash: "60.00", upi: "40.00", change: "0.00" });
  });

  it("ignores catalogue rates and slabs in fresh Manav counter pricing", () => {
    const bill = posBill([{ qty: 2, price: "118", gstRate: "18", cessRate: "12", gstSlab: "apparel", discount: "5.20" }],
      { taxFreePricing: true, inclusive: false, billDiscount: "10.25" });
    expect(bill).toMatchObject({ taxable: "220.55", total: "221.00", roundOff: "0.45",
      cgst: "0.00", sgst: "0.00", cess: "0.00", taxByRate: [] });
    expect(bill.lines[0]).toMatchObject({ gstRate: "0", discount: "15.45", total: "220.55" });
  });

  it("keeps every discounted line within its price even for a tiny bill", () => {
    const lines = Array.from({ length: 4 }, () => ({ qty: 1, price: "0.01" }));
    const bill = taxFreePosBill(lines, { billDiscount: "0.02", roundOff: false });
    expect(bill.lines.map((line) => line.total)).toEqual(["0.00", "0.01", "0.00", "0.01"]);
    expect(bill.total).toBe("0.02");
  });

  it("prorates what was charged when a customer returns part of a line", () => {
    expect(taxFreePosReturn([{ soldQty: 3, returnedQty: 2, charged: "93.00" }]))
      .toEqual({ parts: ["62.00"], refund: "62.00", roundOff: "0.00" });
    expect(() => taxFreePosReturn([{ soldQty: 1, returnedQty: 2, charged: "93.00" }]))
      .toThrow("invalid_return_line");
  });
});
