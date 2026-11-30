import { describe, expect, it } from "vitest";
import { computeInvoiceTax } from "../src/gst.js";
import { preTaxCataloguePrice, taxFreeInvoiceTotals } from "../src/invoice-money.js";

describe("Manav tax-free invoice migration", () => {
  it("retains old decimal behavior with taxes removed", () => {
    const lines = [{ qty: "3.125", rate: "17.25", discount: "2.51" }, { qty: "2", rate: "18.30" }];
    const previous = computeInvoiceTax(lines.map((line) => ({ ...line, gstRate: 0 })),
      { supplierState: "27", placeOfSupply: "27" });
    expect(taxFreeInvoiceTotals(lines)).toMatchObject({
      total: previous.grandTotal, net: previous.taxableValue, roundOff: previous.roundOff,
    });
  });

  it("preserves the selected pre-GST base and rounds after discount", () => {
    expect(preTaxCataloguePrice("118", "18")).toBe("100.0000");
    expect(preTaxCataloguePrice("100", "0")).toBe("100.0000");
    expect(taxFreeInvoiceTotals([{ qty: 1, rate: "100", discount: "2.27" }], { discount: "5" }))
      .toMatchObject({ subtotal: "100.00", discounts: "7.27", net: "92.73", roundOff: "0.27", total: "93.00" });
  });

  it("rejects discounts exceeding the running invoice total", () => {
    expect(() => taxFreeInvoiceTotals([{ qty: 1, rate: "2.00" }], { discount: "3.00" }))
      .toThrow("invalid invoice discount");
  });
});
