import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";

export type Pin = { lat: number; lng: number; label: string; kind: "pickup" | "dropoff" };

/** Free OpenStreetMap map; Leaflet loads in the browser only. */
export function DeliveryMap({ pins, className = "h-48" }: { pins: Pin[]; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const key = JSON.stringify(pins);
  useEffect(() => {
    if (!ref.current || pins.length === 0) return;
    let map: import("leaflet").Map | undefined;
    let cancelled = false;
    void import("leaflet").then((L) => {
      if (cancelled || !ref.current) return;
      map = L.map(ref.current, { scrollWheelZoom: false });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap contributors" }).addTo(map);
      const pts = pins.map((p) => {
        L.circleMarker([p.lat, p.lng], { radius: 9, color: "#fff", weight: 2, fillOpacity: 1, fillColor: p.kind === "pickup" ? "#16a34a" : "#2563eb" })
          .bindTooltip(p.label).addTo(map!);
        return L.latLng(p.lat, p.lng);
      });
      if (pts.length > 1) { L.polyline(pts, { color: "#64748b", dashArray: "6 6" }).addTo(map); map.fitBounds(L.latLngBounds(pts), { padding: [30, 30] }); }
      else map.setView(pts[0]!, 15);
    });
    return () => { cancelled = true; map?.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (pins.length === 0) return null;
  return <div ref={ref} className={`z-0 w-full overflow-hidden rounded-2xl border ${className}`} />;
}
