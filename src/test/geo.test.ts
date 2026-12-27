import { describe, expect, it } from "vitest";
import { averageFixes, formatAge, isFresh, isInKenya, isValidPin, shouldSendPosition } from "@/lib/geo";

describe("geo helpers", () => {
  it("validates pins against Kenya bounds and the (0,0) sentinel", () => {
    expect(isValidPin(-1.2921, 36.8219)).toBe(true); // Nairobi
    expect(isValidPin(-4.05, 39.66)).toBe(true); // Mombasa
    expect(isValidPin(0, 0)).toBe(false);
    expect(isValidPin(51.5, -0.12)).toBe(false); // London
    expect(isValidPin(null, 36.8)).toBe(false);
    expect(isValidPin(-1.29, null)).toBe(false);
    expect(isInKenya({ lat: 0.09, lng: 37.4 })).toBe(true); // Equator / Nanyuki
  });

  it("weighted-averages fixes toward the accurate one", () => {
    const avg = averageFixes([
      { lat: -1.2921, lng: 36.8219, accuracy: 10, timestamp: 1000 },
      { lat: -1.3000, lng: 36.8300, accuracy: 100, timestamp: 2000 },
    ]);
    // The ±10m fix should dominate: result stays close to it.
    expect(Math.abs(avg.lat - -1.2921)).toBeLessThan(0.001);
    expect(avg.accuracy).toBeLessThan(30);
  });

  it("throttles live-position reports by movement or time", () => {
    const t0 = 1_000_000;
    const last = { lat: -1.2921, lng: 36.8219, accuracy: 20, timestamp: t0 };
    expect(shouldSendPosition(null, last)).toBe(true);
    // Same spot 5s later: too soon, hasn't moved — don't send.
    expect(shouldSendPosition(last, { ...last, timestamp: t0 + 5_000 })).toBe(false);
    // Moved ~110m after 5s: send now.
    expect(shouldSendPosition(last, { ...last, lat: -1.2931, timestamp: t0 + 5_000 })).toBe(true);
    // Same spot after 15s: heartbeat send.
    expect(shouldSendPosition(last, { ...last, timestamp: t0 + 15_000 })).toBe(true);
  });

  it("formats position age for riders and customers", () => {
    const now = 10_000_000;
    expect(formatAge(now - 5_000, now)).toBe("just now");
    expect(formatAge(now - 45_000, now)).toBe("45 sec ago");
    expect(formatAge(now - 3 * 60_000, now)).toBe("3 min ago");
    expect(formatAge(now - 2 * 3_600_000, now)).toBe("2 h ago");
    expect(formatAge(now + 60_000, now)).toBe("just now"); // future clock skew clamps
  });

  it("rejects stale fixes", () => {
    expect(isFresh({ lat: -1.29, lng: 36.82, accuracy: 10, timestamp: Date.now() })).toBe(true);
    expect(isFresh({ lat: -1.29, lng: 36.82, accuracy: 10, timestamp: Date.now() - 60_000 })).toBe(false);
  });
});
