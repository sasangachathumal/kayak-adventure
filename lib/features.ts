// Server-only: never import this from client components (use useFeatures() there).
import { getEnv } from './cf';
import { getOwnerFlags } from './content';
import {
  PLATFORM_FEATURES,
  PLATFORM_FEATURE_KEYS,
  isOwnerFlagOn,
  parseSwitch,
  type OwnerFlagKey,
  type OwnerFlags,
  type PlatformFeatures,
} from './flags';

/**
 * Platform features from the Worker's variables (set in the Cloudflare dashboard).
 * A missing or unrecognised value uses the feature's default (off). Never throws:
 * if the environment can't be read, every feature is off.
 */
export async function getPlatformFeatures(): Promise<PlatformFeatures> {
  let env: Record<string, unknown> = {};
  try {
    env = (await getEnv()) as unknown as Record<string, unknown>;
  } catch (err) {
    console.error('Feature flags: environment unavailable', err);
  }
  const features = {} as PlatformFeatures;
  for (const key of PLATFORM_FEATURE_KEYS) {
    const def = PLATFORM_FEATURES[key];
    features[key] = parseSwitch(env[def.envVar]) ?? def.default;
  }
  return features;
}

export interface FeatureState {
  platform: PlatformFeatures;
  owner: OwnerFlags;
}

/** Both layers, read in parallel. Never throws. */
export async function getFeatureState(): Promise<FeatureState> {
  const [platform, owner] = await Promise.all([getPlatformFeatures(), getOwnerFlags()]);
  return { platform, owner };
}

/** Is an owner switch in effect (its platform feature is on, and the owner hasn't turned it off)? */
export function ownerFlagOn(state: FeatureState, key: OwnerFlagKey): boolean {
  return isOwnerFlagOn(state.platform, state.owner, key);
}

/** True when online booking isn't enabled on the site: booking routes then answer 404. */
export async function bookingNotEnabled(): Promise<boolean> {
  return !(await getPlatformFeatures()).onlineBooking;
}
