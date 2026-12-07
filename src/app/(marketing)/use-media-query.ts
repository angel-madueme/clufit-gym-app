"use client";

import { useSyncExternalStore } from "react";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
const TOUCH_POINTER_QUERY = "(hover: none), (pointer: coarse)";
const MEDIUM_UP_QUERY = "(min-width: 768px)";

function subscribeMediaQuery(query: string) {
  return (onStoreChange: () => void): (() => void) => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return () => {};
    }
    const mediaQuery = window.matchMedia(query);
    mediaQuery.addEventListener("change", onStoreChange);
    return () => mediaQuery.removeEventListener("change", onStoreChange);
  };
}

function getMediaSnapshot(query: string): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia(query).matches;
}

function getServerSnapshot(): boolean {
  return false;
}

function emptySubscribe(): () => void {
  return () => {};
}

export function useHasMounted(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

const subscribeReducedMotion = subscribeMediaQuery(REDUCED_MOTION_QUERY);
const subscribeTouchPointer = subscribeMediaQuery(TOUCH_POINTER_QUERY);
const subscribeMediumUp = subscribeMediaQuery(MEDIUM_UP_QUERY);

export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => getMediaSnapshot(REDUCED_MOTION_QUERY),
    getServerSnapshot
  );
}

export function useTouchPrimary(): boolean {
  return useSyncExternalStore(
    subscribeTouchPointer,
    () => getMediaSnapshot(TOUCH_POINTER_QUERY),
    getServerSnapshot
  );
}

export function useIsMediumUp(): boolean {
  return useSyncExternalStore(
    subscribeMediumUp,
    () => getMediaSnapshot(MEDIUM_UP_QUERY),
    getServerSnapshot
  );
}
