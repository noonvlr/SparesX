"use client";

import {
  createContext,
  Suspense,
  useContext,
  useEffect,
  useMemo,
  type ReactNode,
} from "react";
import { flushFpEvents, initFpTracker, trackFpEvent } from "./fpTracker";
import PageViewTracker from "./PageViewTracker";

type FpAnalyticsContextValue = {
  track: typeof trackFpEvent;
  flush: typeof flushFpEvents;
};

const FpAnalyticsContext = createContext<FpAnalyticsContextValue>({
  track: trackFpEvent,
  flush: flushFpEvents,
});

export function useFpAnalytics(): FpAnalyticsContextValue {
  return useContext(FpAnalyticsContext);
}

/** Starts the analytics session and page-view tracking. Mount on marketplace surfaces only. */
export default function FpAnalyticsProvider({ children }: { children?: ReactNode }) {
  useEffect(() => initFpTracker(), []);
  const value = useMemo(() => ({ track: trackFpEvent, flush: flushFpEvents }), []);

  return (
    <FpAnalyticsContext.Provider value={value}>
      {children}
      <Suspense fallback={null}>
        <PageViewTracker />
      </Suspense>
    </FpAnalyticsContext.Provider>
  );
}
