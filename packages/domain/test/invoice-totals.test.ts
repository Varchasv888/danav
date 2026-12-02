import { describe, expect, it } from "vitest";
import { computeInvoiceTax } from "../src/gst.js";
import { applyInvoiceHeaderDiscounts } from "../src/money.js";

describe("invoice totals with bill-wide discounts", () => {
  const context = { supplierState: "18", placeOfSupply: "18" };

  it.each([
    { roundOff: true, total: "177.00", adjustment: "0.16" },
    { roundOff: false, total: "176.84", adjustment: "0.00" },
  ])("tallies discounts and round-off with roundOff=$roundOff", ({ roundOff, total, adjustment }) => {
    const lines = [{ rate: "100.25", qty: "2", discount: "0", gstRate: "0" }];
    expect(applyInvoiceHeaderDiscounts(lines, { special: "10", cash: "2" })).toEqual({
      shares: ["23.66"],
      summary: [
        { kind: "special", pct: "10.00", amount: "20.05" },
        { kind: "cash", pct: "2.00", amount: "3.61" },
      ],
    });
    expect(computeInvoiceTax(lines, { ...context, roundOff })).toMatchObject({
      taxableValue: "176.84", roundOff: adjustment, grandTotal: total,
    });
  });

  it("applies bill-wide discounts after line discounts with existing per-line rounding", () => {
    const lines = [{ rate: "0.06", qty: "1", discount: "0.01" }, { rate: "0.05", qty: "1", discount: "0" }];
    expect(applyInvoiceHeaderDiscounts(lines, { special: "10" }).shares).toEqual(["0.01", "0.01"]);
    expect(lines.map((line) => line.discount)).toEqual(["0.02", "0.01"]);
  });

  it("rejects discounts above 100 percent", () => {
    const lines = [{ rate: "100", qty: "1", discount: "0" }];
    expect(() => applyInvoiceHeaderDiscounts(lines, { cash: "101" })).toThrow("invalid_percent");
  });
});
