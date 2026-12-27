import { useEffect, useRef } from "react";
import { validPin } from "@/lib/delivery";
import "leaflet/dist/leaflet.css";

export type Pin = { lat: number; lng: number; label: string; kind: "pickup" | "dropoff" | "rider"; accuracy?: number | null };

/** Free OpenStreetMap map; Leaflet loads in the browser only. */
export function DeliveryMap({ pins, className = "h-48" }: { pins: Pin[]; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const safePins = pins.filter((pin) => validPin(pin.lat, pin.lng));
  const key = JSON.stringify(safePins);
  useEffect(() => {
    if (!ref.current || safePins.length === 0) return;
    let map: import("leaflet").Map | undefined;
    let cancelled = false;
    void import("leaflet").then((L) => {
      if (cancelled || !ref.current) return;
      const instance = L.map(ref.current, { scrollWheelZoom: false });
      map = instance;
      const theme = getComputedStyle(ref.current);
      const pickupColor = theme.getPropertyValue("--primary").trim() || "#16a34a";
      const dropoffColor = theme.getPropertyValue("--gold").trim() || "#d97706";
      const riderColor = "#2563eb"; // live rider position — always blue, any theme
      const borderColor = theme.getPropertyValue("--card").trim() || "#ffffff";
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap contributors" }).addTo(map);
      const allPts: import("leaflet").LatLng[] = [];
      const routePts: import("leaflet").LatLng[] = [];
      for (const p of safePins) {
        const label = document.createElement("span");
        label.textContent = p.label;
        // Accuracy circle: shows how trustworthy this pin is (±m from the device).
        if (p.accuracy && p.accuracy > 0) {
          L.circle([p.lat, p.lng], { radius: p.accuracy, color: "#2563eb", weight: 1, fillOpacity: 0.1 }).addTo(instance);
        }
        const fillColor = p.kind === "pickup" ? pickupColor : p.kind === "dropoff" ? dropoffColor : riderColor;
        L.circleMarker([p.lat, p.lng], { radius: p.kind === "rider" ? 11 : 9, color: borderColor, weight: 2, fillOpacity: 1, fillColor })
          .bindTooltip(label).addTo(instance);
        const ll = L.latLng(p.lat, p.lng);
        allPts.push(ll);
        if (p.kind !== "rider") routePts.push(ll); // route line is shop → customer only
      }
      if (routePts.length > 1) {
        L.polyline(routePts, { color: "#2563eb", weight: 3, dashArray: "6 8", opacity: 0.8 }).addTo(instance);
      }
      if (allPts.length > 1) {
        instance.fitBounds(L.latLngBounds(allPts), { padding: [30, 30], maxZoom: 15 });
      } else {
        const first = allPts[0];
        if (first) instance.setView(first, 15);
      }
      instance.invalidateSize();
    }).catch(() => { map?.remove(); });
    return () => { cancelled = true; map?.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (safePins.length === 0) return null;
  return <div ref={ref} role="region" aria-label="Shop pickup, rider and delivery locations" className={`z-0 w-full overflow-hidden rounded-2xl border ${className}`} />;
}
