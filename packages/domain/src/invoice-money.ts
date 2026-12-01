import { dec, money, round2, roundOffToRupee, sum, type DecimalInput } from "./money.js";

export interface MoneyLine {
  qty: DecimalInput;
  rate: DecimalInput;
  discount?: DecimalInput;
}

export function invoiceLineNet(line: MoneyLine) {
  const net = round2(dec(line.qty).times(line.rate).minus(line.discount ?? 0));
  if (net.isNegative()) throw new Error("line discount exceeds line value");
  return net;
}

export function taxFreeInvoiceTotals(
  lines: MoneyLine[],
  options: { discount?: DecimalInput; roundOff?: boolean } = {},
) {
  const subtotal = sum(lines.map((line) => round2(dec(line.qty).times(line.rate))));
  const nets = lines.map(invoiceLineNet);
  const lineNet = sum(nets);
  const discount = round2(options.discount ?? 0);
  if (discount.isNegative() || discount.gt(lineNet)) throw new Error("invalid invoice discount");
  const net = lineNet.minus(discount);
  const rounded = options.roundOff === false
    ? { rounded: money(net), roundOff: "0.00" }
    : roundOffToRupee(net);
  return {
    lines: nets.map(money),
    subtotal: money(subtotal),
    discounts: money(subtotal.minus(net)),
    net: money(net),
    roundOff: rounded.roundOff,
    total: rounded.rounded,
  };
}
