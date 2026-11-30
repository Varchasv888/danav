import assert from "node:assert/strict";
import test from "node:test";
import { allocatePosDiscount } from "../packages/domain/src/pos-allocation.ts";

test("one- and two-paise allocations retain the original line cap", () => {
  assert.deepEqual(allocatePosDiscount([1n, 1n, 1n, 1n], 2n), [1n, 0n, 1n, 0n]);
  assert.deepEqual(allocatePosDiscount([0n, 0n, 1n, 0n], 1n), [0n, 0n, 1n, 0n]);
  assert.deepEqual(allocatePosDiscount([0n], 0n), [0n]);
});

test("allocation never loses money or exceeds the value of a line", () => {
  for (let a = 0n; a < 8n; a++) {
    for (let b = 0n; b < 8n; b++) {
      for (let c = 0n; c < 8n; c++) {
        const amounts = [a, b, c];
        for (let allowed = 0n; allowed <= a + b + c; allowed++) {
          const shares = allocatePosDiscount(amounts, allowed);
          assert.equal(shares.reduce((total, line) => total + line, 0n), allowed);
          assert.ok(shares.every((share, index) => share >= 0n && share <= amounts[index]));
        }
      }
    }
  }
});

test("discounts and input amounts are bounded", () => {
  assert.throws(() => allocatePosDiscount([1n], 2n), /discount_exceeds_amount/);
  assert.throws(() => allocatePosDiscount([1n], -1n), /negative_discount_or_amount/);
  assert.throws(() => allocatePosDiscount([-1n, 3n], 1n), /negative_discount_or_amount/);
  const cash = 999999999999999999n;
  assert.deepEqual(allocatePosDiscount([cash, cash], cash), [(cash + 1n) / 2n, cash / 2n]);
});
