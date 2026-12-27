import { useCallback, useEffect, useRef, useState } from "react";
import { LocateFixed, LoaderCircle, MapPin } from "lucide-react";
import { NAIROBI, isValidPin, roundForDisplay } from "@/lib/geo";
import { Button } from "@/components/ui/button";
import { composePlaceLine, type ResolvedPlace } from "@/lib/reverse-geocode";
import { useReverseGeocode } from "@/hooks/use-reverse-geocode";
import "leaflet/dist/leaflet.css";

export interface PickedPin {
  lat: number;
  lng: number;
  accuracy: number | null;
  source: "gps" | "manual";
}

interface Props {
  value: PickedPin | null;
  onChange: (pin: PickedPin | null) => void;
  /** Warn (but still allow) when a GPS fix is worse than this. Shops: 50, buyers: 100. */
  requireAccuracyM?: number;
  className?: string;
  /** Hide the "Use my location" button (e.g. when GPS is already handled elsewhere). */
  hideGpsButton?: boolean;
  /** Debounced reverse geocoding of the pin (default true). */
  resolveAddress?: boolean;
  /** Called with the resolved place whenever the pin's address resolves.
   *  Parents typically auto-fill area/street (checkout) or the one-line
   *  location (seller forms) from this — see composePlaceLine/placeStreet. */
  onPlaceResolved?: (place: ResolvedPlace | null) => void;
}

/**
 * Editable map pin — the missing piece in the old flow.
 * Checkout and seller settings captured GPS silently and never showed the
 * user where the pin actually landed, so a 300m-off fix became the rider's
 * delivery point. Here GPS proposes, the user confirms by dragging.
 *
 * Leaflet is dynamically imported in the effect (same SSR-safe pattern as
 * DeliveryMap) and the marker is a divIcon so no image assets are needed.
 */
export function LocationPicker({ value, onChange, requireAccuracyM = 100, className = "h-56", hideGpsButton = false, resolveAddress = true, onPlaceResolved }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import("leaflet").Map | null>(null);
  const markerRef = useRef<import("leaflet").Marker | null>(null);
  const circleRef = useRef<import("leaflet").Circle | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const [locating, setLocating] = useState(false);
  const [gpsNote, setGpsNote] = useState<string | null>(null);
  const onPlaceResolvedRef = useRef(onPlaceResolved);
  onPlaceResolvedRef.current = onPlaceResolved;
  const { place: resolvedPlace, status: geoStatus } = useReverseGeocode(
    value ? { lat: value.lat, lng: value.lng } : null,
    { enabled: resolveAddress },
  );
  useEffect(() => {
    onPlaceResolvedRef.current?.(resolvedPlace);
  }, [resolvedPlace]);

  const placePin = useCallback(
    (L: typeof import("leaflet"), lat: number, lng: number, accuracy: number | null, source: "gps" | "manual") => {
      const map = mapRef.current;
      if (!map || !isValidPin(lat, lng)) return;
      if (markerRef.current) markerRef.current.remove();
      if (circleRef.current) circleRef.current.remove();

      const icon = L.divIcon({
        className: "soko-pin",
        html: `<span style="display:block;width:18px;height:18px;border-radius:9999px;background:var(--primary,#16a34a);border:3px solid #fff;box-shadow:0 1px 6px rgba(0,0,0,.4)"></span>`,
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      });
      markerRef.current = L.marker([lat, lng], { icon, draggable: true }).addTo(map);
      markerRef.current.on("dragend", () => {
        const ll = markerRef.current!.getLatLng();
        onChangeRef.current({ lat: ll.lat, lng: ll.lng, accuracy: null, source: "manual" });
        setGpsNote(null);
      });
      if (accuracy && accuracy > 0) {
        circleRef.current = L.circle([lat, lng], { radius: accuracy, color: "#2563eb", weight: 1, fillOpacity: 0.12 }).addTo(map);
      }
      map.setView([lat, lng], Math.max(map.getZoom(), 16));
    },
    [],
  );

  // Init map once (browser only).
  useEffect(() => {
    if (!ref.current || mapRef.current) return;
    let cancelled = false;
    let map: import("leaflet").Map | undefined;
    void import("leaflet").then((L) => {
      if (cancelled || !ref.current) return;
      const centre: [number, number] = value ? [value.lat, value.lng] : [NAIROBI.lat, NAIROBI.lng];
      map = L.map(ref.current, { scrollWheelZoom: false }).setView(centre, value ? 16 : 11);
      mapRef.current = map;
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "© OpenStreetMap contributors",
      }).addTo(map);
      map.on("click", (e: import("leaflet").LeafletMouseEvent) => {
        onChangeRef.current({ lat: e.latlng.lat, lng: e.latlng.lng, accuracy: null, source: "manual" });
        setGpsNote(null);
      });
      if (value) placePin(L, value.lat, value.lng, value.accuracy, value.source);
      map.invalidateSize();
    });
    return () => {
      cancelled = true;
      map?.remove();
      mapRef.current = null;
      markerRef.current = null;
      circleRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the pin in sync when `value` changes externally (e.g. GPS button).
  useEffect(() => {
    if (!value) {
      markerRef.current?.remove();
      circleRef.current?.remove();
      markerRef.current = null;
      circleRef.current = null;
      return;
    }
    void import("leaflet").then((L) => {
      if (mapRef.current) placePin(L, value.lat, value.lng, value.accuracy, value.source);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value?.lat, value?.lng, value?.accuracy]);

  /** High-accuracy GPS: collect a few fixes and average them (see use-precise-location). */
  const useMyLocation = () => {
    if (!("geolocation" in navigator)) {
      setGpsNote("Location isn't available on this device — tap the map to set your pin.");
      return;
    }
    setLocating(true);
    setGpsNote(null);
    const fixes: { lat: number; lng: number; accuracy: number }[] = [];
    let watchId: number | null = null;
    const finish = () => {
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
      setLocating(false);
    };
    watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude: lat, longitude: lng, accuracy } = pos.coords;
        if (!isValidPin(lat, lng)) return;
        fixes.push({ lat, lng, accuracy });
        if (fixes.length > 4) fixes.shift();
        // Weighted average by 1/accuracy²
        let w = 0, la = 0, ln = 0, ac = 0;
        for (const f of fixes) {
          const weight = 1 / Math.max(f.accuracy, 1) ** 2;
          w += weight; la += f.lat * weight; ln += f.lng * weight; ac += f.accuracy * weight;
        }
        const avg = { lat: la / w, lng: ln / w, accuracy: ac / w };
        onChangeRef.current({ ...avg, source: "gps" });
        if (avg.accuracy > requireAccuracyM) {
          setGpsNote(`GPS accuracy is ±${Math.round(avg.accuracy)}m — drag the pin to confirm your exact spot.`);
        } else {
          setGpsNote(null);
        }
        if (fixes.length >= 4 && avg.accuracy <= requireAccuracyM) finish();
      },
      () => {
        finish();
        setGpsNote("Couldn't get your location — tap the map to set your pin instead.");
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 12_000 },
    );
    // Safety stop after 12s even if fixes keep arriving.
    window.setTimeout(finish, 12_000);
  };

  return (
    <div>
      <div ref={ref} role="region" aria-label="Map — tap or drag the pin to set your exact location" className={`z-0 w-full overflow-hidden rounded-2xl border ${className}`} />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {!hideGpsButton && (
          <Button type="button" variant="outline" size="sm" className="rounded-full" disabled={locating} onClick={useMyLocation}>
            {locating ? <LoaderCircle className="size-4 animate-spin" /> : <LocateFixed className="size-4" />}
            {locating ? "Finding you…" : value ? "Update with my location" : "Use my current location"}
          </Button>
        )}
        <span className="text-xs text-muted-foreground">
          {value
            ? `${roundForDisplay(value.lat)}, ${roundForDisplay(value.lng)}${value.accuracy ? ` · ±${Math.round(value.accuracy)}m` : " · pin set on map"}`
            : "Tap the map or drag the pin to set your exact location"}
        </span>
      </div>
      {gpsNote && <p role="status" className="mt-1 text-xs font-medium text-amber-600">{gpsNote}</p>}
      {value && resolveAddress && geoStatus === "loading" && (
        <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground"><LoaderCircle className="size-3.5 animate-spin" /> Finding the address for this pin…</p>
      )}
      {value && resolvedPlace && (
        <p className="mt-1 flex items-start gap-1.5 text-xs font-medium"><MapPin className="mt-0.5 size-3.5 shrink-0 text-primary" /> {composePlaceLine(resolvedPlace) || resolvedPlace.displayName}</p>
      )}
      {value && resolveAddress && geoStatus === "error" && (
        <p className="mt-1 text-xs text-muted-foreground">Address lookup isn't available for this pin — type it manually.</p>
      )}
    </div>
  );
}
