import { describe, expect, it } from "vitest";
import { normalizePhone, PHONE_RE } from "@/lib/mpesa";
import { markItemsReady, placeOrder, setState } from "@/lib/store";

describe("M-Pesa phone", () => {
  it("accepts only 2547XXXXXXXX", () => {
    expect(PHONE_RE.test("254712345678")).toBe(true);
    expect(PHONE_RE.test("0712345678")).toBe(false);
    expect(PHONE_RE.test("25471234567")).toBe(false);
  });
  it("normalizes 07 numbers", () => expect(normalizePhone("0712 345 678")).toBe("254712345678"));
});

describe("order pipeline", () => {
  it("order becomes ready only when every seller marks ready", () => {
    let latest: any;
    const o = placeOrder({ customer: "T", phone: "254712345678", location: "CBD", cart: [{ productId: "p1", qty: 1 }, { productId: "p4", qty: 1 }], receipt: "X" });
    markItemsReady(o.id, "s1");
    setState((s) => { latest = s.orders.find((x) => x.id === o.id); return s; });
    expect(latest.status).toBe("paid");
    markItemsReady(o.id, "s2");
    setState((s) => { latest = s.orders.find((x) => x.id === o.id); return s; });
    expect(latest.status).toBe("ready");
  });
});
