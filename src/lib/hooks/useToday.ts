"use client";

import { useEffect, useRef, useState } from "react";
import { addDays, fromISODate, today, type ISODate } from "@/lib/dates";

/**
 * Today's date, kept right while the app stays open. It changes at midnight,
 * and when the app comes back on screen, because a phone stops its timers in
 * the background.
 *
 * `onReturn` runs when the user comes back to the app on a later day than they
 * last saw it. It does not run at midnight itself: the day on screen must not
 * change under a finger.
 */
export function useToday(onReturn: (now: ISODate, before: ISODate) => void): ISODate {
  const [day, setDay] = useState<ISODate>(() => today());
  const seen = useRef(day);
  const returned = useRef(onReturn);
  returned.current = onReturn;

  useEffect(() => {
    let timer = 0;
    const update = () => {
      const now = today();
      setDay(now);
      window.clearTimeout(timer);
      // One second late, so a timer that fires early still finds the new day.
      timer = window.setTimeout(update, fromISODate(addDays(now, 1)).getTime() - Date.now() + 1000);
    };
    const back = () => {
      if (document.visibilityState !== "visible") return;
      update();
      const now = today();
      if (now === seen.current) return;
      const before = seen.current;
      seen.current = now;
      returned.current(now, before);
    };
    update();
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    window.addEventListener("pageshow", back);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
      window.removeEventListener("pageshow", back);
    };
  }, []);

  return day;
}
