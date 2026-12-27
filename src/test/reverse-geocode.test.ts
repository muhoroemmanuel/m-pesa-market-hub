import { describe, expect, it } from "vitest";
import { composePlaceLine, parseNominatimAddress, placeArea, placeStreet } from "@/lib/reverse-geocode";

describe("reverse geocoding parser", () => {
  it("parses a Nairobi Nominatim response", () => {
    const place = parseNominatimAddress({
      display_name: "12 Rhapta Road, Westlands, Nairobi, Kenya",
      address: {
        house_number: "12",
        road: "Rhapta Road",
        suburb: "Westlands",
        city: "Nairobi",
        county: "Nairobi County",
        country: "Kenya",
      },
    });
    expect(place).not.toBeNull();
    expect(place!.road).toBe("12 Rhapta Road");
    expect(place!.suburb).toBe("Westlands");
    expect(place!.area).toBe("Nairobi");
    expect(place!.county).toBe("Nairobi"); // " County" suffix stripped
    expect(placeArea(place!)).toBe("Nairobi");
    expect(placeStreet(place!)).toBe("Westlands, 12 Rhapta Road");
    expect(composePlaceLine(place!)).toBe("12 Rhapta Road, Westlands, Nairobi");
  });

  it("uses town when there is no city (e.g. Thika)", () => {
    const place = parseNominatimAddress({
      display_name: "Section 9, Thika, Kiambu County, Kenya",
      address: { suburb: "Section 9", town: "Thika", county: "Kiambu County" },
    });
    expect(place!.area).toBe("Thika");
    expect(placeArea(place!)).toBe("Thika");
    expect(placeStreet(place!)).toBe("Section 9");
    expect(composePlaceLine(place!)).toBe("Section 9, Thika");
  });

  it("falls back to neighbourhood and dedupes suburb == area", () => {
    const place = parseNominatimAddress({
      address: { road: "Kijabe Street", neighbourhood: "Nairobi", city: "Nairobi" },
    });
    expect(place!.suburb).toBe("Nairobi");
    expect(composePlaceLine(place!)).toBe("Kijabe Street, Nairobi"); // Nairobi once
  });

  it("returns a display-name-only place when address is missing", () => {
    const place = parseNominatimAddress({ display_name: "Somewhere, Kenya" });
    expect(place).toEqual({ road: "", suburb: "", area: "", county: "", displayName: "Somewhere, Kenya" });
    expect(composePlaceLine(place!)).toBe("Somewhere, Kenya");
  });

  it("returns null for unusable payloads", () => {
    expect(parseNominatimAddress(null)).toBeNull();
    expect(parseNominatimAddress(undefined)).toBeNull();
    expect(parseNominatimAddress({})).toBeNull();
    expect(parseNominatimAddress({ address: {} })).toBeNull();
    expect(parseNominatimAddress("not json")).toBeNull();
  });
});
