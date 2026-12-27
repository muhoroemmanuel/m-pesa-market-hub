import { describe, expect, it } from "vitest";
import { addressError, composeAddress, directionsUrl, earnings, emptyAddress, formatDistance, haversineM, MAX_CODE_TRIES, PER_DROP, pickupPins, validPin, whatsappUrl } from "@/lib/delivery";

describe("delivery rules", () => {
  it("requires both town and estate for checkout", () => {
    expect(addressError(emptyAddress)).not.toBeNull();
    expect(addressError({ ...emptyAddress, area: "Thika" })).not.toBeNull();
    expect(addressError({ ...emptyAddress, area: "Thika", street: "Section 9" })).toBeNull();
  });
  it("combines the structured address with gate notes", () => {
    expect(composeAddress({ area: " Thika ", street: "Section 9", building: "B4", landmark: "Blue gate" })).toBe("B4, Section 9, Thika (Blue gate)");
  });
  it("rejects incomplete and out-of-range map pins", () => {
    expect(validPin(0, 0)).toBe(false); // (0,0) is the Gulf of Guinea "no fix" sentinel
    expect(validPin(-1.2921, 36.8219)).toBe(true); // Nairobi CBD
    expect(validPin(51.5, -0.12)).toBe(false); // London — outside Kenya service area
    expect(validPin(91, 37)).toBe(false);
    expect(validPin(-1, 181)).toBe(false);
    expect(validPin(Number.NaN, 37)).toBe(false);
    expect(addressError({ ...emptyAddress, area: "Thika", street: "Section 9", lat: -1 })).not.toBeNull();
  });
  it("uses exact coordinates for directions and falls back to the address", () => {
    expect(new URL(directionsUrl({ lat: -1.03, lng: 37.07, text: "Thika" })).searchParams.get("destination")).toBe("-1.03,37.07");
    expect(new URL(directionsUrl({ lat: null, lng: null, text: "Section 9, Thika" })).searchParams.get("destination")).toBe("Section 9, Thika");
    expect(pickupPins([{ lat: null, lng: null, name: "Unpinned" }])).toEqual([]);
  });
  it("normalizes a Kenyan local phone for WhatsApp", () => {
    expect(whatsappUrl("0712 345 678")).toBe("https://wa.me/254712345678");
  });
  it("limits delivery code attempts to five", () => expect(MAX_CODE_TRIES).toBe(5));
  it("records KES 150 per completed delivery", () => expect(PER_DROP).toBe(150));
  it("computes haversine distance and formats it", () => {
    const d = haversineM({ lat: -1.2921, lng: 36.8219 }, { lat: -1.2864, lng: 36.8172 }); // Nairobi CBD -> Moi Ave, ~800m
    expect(d).toBeGreaterThan(500);
    expect(d).toBeLessThan(1200);
    expect(formatDistance(450)).toBe("450 m");
    expect(formatDistance(2500)).toBe("2.5 km");
  });
  it("rejects pins with poor GPS accuracy", () => {
    expect(addressError({ ...emptyAddress, area: "Thika", street: "Section 9", lat: -1.03, lng: 37.07, accuracy: 900 })).not.toBeNull();
    expect(addressError({ ...emptyAddress, area: "Thika", street: "Section 9", lat: -1.03, lng: 37.07, accuracy: 25 })).toBeNull();
  });
  it("computes earnings from saved payouts, not active order count", () => {
    expect(earnings([{ amount: 150, createdAt: "2026-11-30T08:00:00Z" }, { amount: 150, createdAt: "2026-11-29T08:00:00Z" }], new Date("2026-11-30T00:00:00Z"))).toEqual({ count: 1, total: 150 });
  });
});