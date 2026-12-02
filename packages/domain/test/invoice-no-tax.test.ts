import { expect, it } from "vitest";
import { calculateInvoiceTotals } from "../src/invoice-totals.js";

const lines = [{ qty: "2", rate: "100.25", discount: "10.50" }];

it("applies a rupee discount after the line discount and rounds only when requested", () => {
  const discount = { mode: "amount", value: "13.16" } as const;
  expect(calculateInvoiceTotals(lines, discount)).toMatchObject({
    subtotal: "190.00", billDiscount: "13.16", net: "176.84", roundOff: "0.16", grandTotal: "177.00",
  });
  expect(calculateInvoiceTotals(lines, discount, false)).toMatchObject({ grandTotal: "176.84", roundOff: "0.00" });
});

it("calculates percentage discounts and allows an empty or full discount", () => {
  expect(calculateInvoiceTotals(lines, { mode: "percent", value: "10" }).grandTotal).toBe("171.00");
  expect(calculateInvoiceTotals(lines, { mode: "percent", value: "" }).grandTotal).toBe("190.00");
  expect(calculateInvoiceTotals(lines, { mode: "percent", value: "100" }).grandTotal).toBe("0.00");
  expect(calculateInvoiceTotals(lines, { mode: "amount", value: "190" }).grandTotal).toBe("0.00");
});

it("rejects excessive and invalid discounts", () => {
  expect(() => calculateInvoiceTotals(lines, { mode: "amount", value: "190.01" })).toThrow("bill_discount_exceeds_subtotal");
  expect(() => calculateInvoiceTotals(lines, { mode: "percent", value: "100.01" })).toThrow("bill_discount_exceeds_subtotal");
  for (const invalid of ["-1", "abc", "2.001"]) {
    expect(() => calculateInvoiceTotals(lines, { mode: "amount", value: invalid })).toThrow("invalid_bill_discount");
  }
});
