"use client";

import { createContext, useContext, type ReactNode } from "react";
import { PLATFORM_FEATURE_KEYS, type PlatformFeatures } from "@/lib/flags";

// Platform features (lib/flags.ts) for client components, e.g. to hide Book Now buttons when
// online booking isn't enabled on this site. Set once in the root layout from the Worker's
// variables. Owner switches aren't here: pages read those on the server where needed.

const ALL_OFF = Object.fromEntries(PLATFORM_FEATURE_KEYS.map((key) => [key, false])) as PlatformFeatures;

const FeaturesContext = createContext<PlatformFeatures>(ALL_OFF);

export function FeaturesProvider({ value, children }: { value: PlatformFeatures; children: ReactNode }) {
  return <FeaturesContext.Provider value={value}>{children}</FeaturesContext.Provider>;
}

export function useFeatures(): PlatformFeatures {
  return useContext(FeaturesContext);
}
