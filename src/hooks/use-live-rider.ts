"use client";

import { useEffect, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { isValidPin, shouldSendPosition, type GeoFix } from "@/lib/geo";
import { getRiderLivePosition, reportRiderPosition, riderChannelName } from "@/lib/rider-tracking";

export type RiderPublisherStatus =
  | "idle"
  | "requesting"
  | "watching"
  | "poor-accuracy"
  | "denied"
  | "unavailable"
  | "timeout";

/** Fixes worse than this are shown to the rider but NOT sent to the customer. */
const MAX_SEND_ACCURACY_M = 250;

/**
 * Rider side: watch GPS and publish the rider's position for ONE order.
 * Explicitly started/stopped by the rider's toggle (consent) — nothing is
 * tracked in the background, and cleanup stops the watch + leaves the
 * broadcast channel on unmount/toggle-off/order completion unmount.
 */
export function useLiveRiderPublisher(orderId: string | null, enabled: boolean) {
  const [position, setPosition] = useState<GeoFix | null>(null);
  const [status, setStatus] = useState<RiderPublisherStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const lastSentRef = useRef<GeoFix | null>(null);

  useEffect(() => {
    if (!enabled || !orderId) {
      setPosition(null);
      setStatus("idle");
      lastSentRef.current = null;
      return;
    }
    if (!("geolocation" in navigator)) {
      setStatus("unavailable");
      setError("Location isn't available on this device.");
      return;
    }
    setStatus("requesting");
    setError(null);
    lastSentRef.current = null;

    const channel: RealtimeChannel = supabase.channel(riderChannelName(orderId));
    let subscribed = false;
    channel.subscribe((s) => {
      subscribed = s === "SUBSCRIBED";
    });

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const fix: GeoFix = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          timestamp: pos.timestamp || Date.now(),
        };
        if (!isValidPin(fix.lat, fix.lng)) return;
        setPosition(fix);
        if (fix.accuracy > MAX_SEND_ACCURACY_M) {
          setStatus("poor-accuracy");
          return; // keep watching — accuracy usually improves outdoors
        }
        setStatus("watching");
        if (!shouldSendPosition(lastSentRef.current, fix)) return;
        lastSentRef.current = fix;
        if (subscribed) {
          void channel.send({
            type: "broadcast",
            event: "position",
            payload: { lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy, timestamp: fix.timestamp },
          });
        }
        void reportRiderPosition(orderId, fix);
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setStatus("denied");
          setError("Location permission denied — the customer can't see you live. Allow location in your browser settings and try again.");
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setStatus("unavailable");
          setError("Position unavailable right now. Move outdoors and try again.");
        } else {
          setStatus("timeout");
          setError("Location timed out. Move outdoors and try again.");
        }
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15_000 },
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
      void supabase.removeChannel(channel);
    };
  }, [enabled, orderId]);

  return { position, status, error };
}

/**
 * Customer side: the rider's live position for an order.
 * Combines instant broadcast updates with 10s polling of the persisted
 * last-known position (so opening the page mid-delivery shows a position
 * immediately, and a momentary broadcast drop self-heals).
 * Only ever moves forward in time — stale echoes are ignored.
 */
export function useLiveRiderPosition(orderId: string | null, enabled: boolean) {
  const [position, setPosition] = useState<GeoFix | null>(null);

  useEffect(() => {
    if (!enabled || !orderId) {
      setPosition(null);
      return;
    }
    let cancelled = false;
    const apply = (next: GeoFix | null) => {
      if (cancelled || !next || !isValidPin(next.lat, next.lng)) return;
      setPosition((prev) => (!prev || next.timestamp >= prev.timestamp ? next : prev));
    };
    const poll = () => void getRiderLivePosition(orderId).then(apply);
    poll();
    const interval = window.setInterval(poll, 10_000);

    const channel = supabase.channel(riderChannelName(orderId));
    channel
      .on("broadcast", { event: "position" }, ({ payload }) => {
        const p = payload as { lat?: unknown; lng?: unknown; accuracy?: unknown; timestamp?: unknown };
        apply({
          lat: Number(p?.lat),
          lng: Number(p?.lng),
          accuracy: Number(p?.accuracy ?? 0) || 0,
          timestamp: Number(p?.timestamp ?? Date.now()) || Date.now(),
        });
      })
      .subscribe();

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      void supabase.removeChannel(channel);
    };
  }, [enabled, orderId]);

  return position;
}
