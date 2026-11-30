import { useEffect, useRef } from "react";
import { validPin } from "@/lib/delivery";
import "leaflet/dist/leaflet.css";

export type Pin = { lat: number; lng: number; label: string; kind: "pickup" | "dropoff" };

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
      const pickupColor = theme.getPropertyValue("--primary").trim();
      const dropoffColor = theme.getPropertyValue("--gold").trim();
      const borderColor = theme.getPropertyValue("--card").trim();
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap contributors" }).addTo(map);
      const pts = safePins.map((p) => {
        const label = document.createElement("span");
        label.textContent = p.label;
        L.circleMarker([p.lat, p.lng], { radius: 9, color: borderColor, weight: 2, fillOpacity: 1, fillColor: p.kind === "pickup" ? pickupColor : dropoffColor })
          .bindTooltip(label).addTo(instance);
        return L.latLng(p.lat, p.lng);
      });
      if (pts.length > 1) instance.fitBounds(L.latLngBounds(pts), { padding: [30, 30], maxZoom: 15 });
      else { const first = pts[0]; if (first) instance.setView(first, 15); }
      instance.invalidateSize();
    }).catch(() => { map?.remove(); });
    return () => { cancelled = true; map?.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (safePins.length === 0) return null;
  return <div ref={ref} role="region" aria-label="Shop pickup and delivery locations" className={`z-0 w-full overflow-hidden rounded-2xl border ${className}`} />;
}
