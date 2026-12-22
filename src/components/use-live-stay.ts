"use client";

import { useEffect, useRef, useState } from "react";
import { localStart, MINUTE, BOOKING_HORIZON } from "@/modules/booking/time";
import { availableTimes, stayQuery, urlStay } from "@/modules/booking/stay-selection";
import { bookingOption, type StayConfig, type StayRequest } from "@/modules/catalog/settings";
import type { Availability, InitialSearch } from "@/modules/booking/search";

export function useLiveStay(initial: InitialSearch, configs: StayConfig[]) {
  const original = useRef(initial.stay);
  const [now, setNow] = useState(() => new Date(initial.serverNow));
  const [stay, setStay] = useState(initial.stay);
  const [revision, setRevision] = useState(0);
  const [snapshot, setSnapshot] = useState({ key: stayQuery(initial.stay), result: initial.result, revision: 0 });
  const [failure, setFailure] = useState({ key: stayQuery(initial.stay), code: initial.issue });
  const key = stayQuery(stay);
  const delay = useRef(0);
  const keyRef = useRef(key);
  const config = configs.find((item) => item.code === stay.package);
  const valid = availableTimes(stay.date, config, now).includes(stay.time) && Boolean(stay.date);
  let endAt: string | undefined;
  if (valid && config) {
    try {
      const startAt = localStart(stay.date, stay.time);
      const slot = bookingOption(config.code);
      if (slot && +startAt <= +now + BOOKING_HORIZON) endAt = new Date(+startAt + slot.durationMinutes * MINUTE).toISOString();
    } catch {
      // The date control can be temporarily incomplete.
    }
  }
  const canQuery = Boolean(endAt);

  function choose(value: StayRequest, wait = 0) {
    const normalized = stayQuery(value);
    if (keyRef.current === normalized) return;
    keyRef.current = normalized;
    delay.current = wait;
    setStay(value);
    if (!value.date || !value.time) return;
    const url = new URL(window.location.href);
    for (const [name, entry] of new URLSearchParams(normalized)) url.searchParams.set(name, entry);
    window.history.replaceState(null, "", url);
  }

  useEffect(() => {
    const restore = () => {
      const value = urlStay(new URLSearchParams(window.location.search), original.current);
      keyRef.current = stayQuery(value);
      delay.current = 0;
      setStay(value);
    };
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);

  useEffect(() => {
    if (!canQuery) return;
    let disposed = false;
    let timer = 0;
    let misses = 0;
    let controller: AbortController | undefined;
    const interval = 5000;
    const schedule = (wait: number) => {
      window.clearTimeout(timer);
      if (!disposed && document.visibilityState !== "hidden") timer = window.setTimeout(refresh, wait);
    };
    async function refresh() {
      if (controller || disposed || keyRef.current !== key || document.visibilityState === "hidden") return;
      const request = new AbortController();
      controller = request;
      try {
        const response = await fetch("/api/availability?" + key, { cache: "no-store", signal: request.signal });
        const data = await response.json() as Availability & { code?: string; serverNow?: string };
        if (disposed || request.signal.aborted || keyRef.current !== key) return;
        if (data.serverNow) setNow(new Date(data.serverNow));
        if (!response.ok) {
          misses++;
          setFailure({ key, code: data.code || "SERVER_ERROR" });
        } else {
          misses = 0;
          setSnapshot({ key, result: data, revision });
          setFailure({ key, code: "" });
        }
      } catch {
        if (!request.signal.aborted && !disposed && keyRef.current === key) {
          misses++;
          setFailure({ key, code: "NETWORK" });
        }
      } finally {
        controller = undefined;
        schedule(Math.min(30000, interval * (misses ? 2 ** (misses - 1) : 1)));
      }
    }
    const wake = () => {
      if (document.visibilityState === "hidden") {
        window.clearTimeout(timer);
        controller?.abort();
      } else {
        schedule(0);
      }
    };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    schedule(key === stayQuery(original.current) && revision === 0 ? interval : delay.current);
    return () => {
      disposed = true;
      controller?.abort();
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
    };
  }, [canQuery, key, revision]);

  const issue = failure.key === key ? failure.code : "";
  const settled = snapshot.key === key && snapshot.revision === revision && Boolean(snapshot.result);
  const ready = canQuery && settled && !issue;
  return {
    stay, choose, key, endAt, now,
    ready, pending: canQuery && !settled && !issue, result: snapshot.result, issue,
    retry: () => { delay.current = 0; setFailure({ key, code: "" }); setRevision((value) => value + 1); },
  };
}
