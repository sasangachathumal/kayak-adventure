// Feature flags: two layers (docs/feature-flags.md). Pure module, safe on the client.
//
// 1. Platform features (developer): Worker variables set in the Cloudflare dashboard.
//    They decide whether a feature exists on the site at all. Off = as if it wasn't built.
// 2. Owner flags (business owner): switches in the admin Features card, stored in KV.
//    They can only pause something the platform has enabled.
//
// A feature is in effect only when both are on.

export interface PlatformFeatureDef {
  /** Worker variable that turns it on ("on" / "off"), set in the Cloudflare dashboard. */
  envVar: string;
  /** Used when the variable is missing or invalid. Off: the safe direction. */
  default: boolean;
  label: string;
}

export const PLATFORM_FEATURES = {
  onlineBooking: {
    envVar: 'FEATURE_ONLINE_BOOKING',
    default: false,
    label: 'Online booking',
  },
} as const satisfies Record<string, PlatformFeatureDef>;

export type PlatformFeatureKey = keyof typeof PLATFORM_FEATURES;
export type PlatformFeatures = Record<PlatformFeatureKey, boolean>;

export interface OwnerFlagDef {
  /** The platform feature this switch belongs to; locked while that feature is off. */
  feature: PlatformFeatureKey;
  /** Used when the owner has never saved it, or KV can't be read. */
  default: boolean;
  label: string;
  /** What visitors see when the switch is on / off (shown in the admin card). */
  onText: string;
  offText: string;
}

export const OWNER_FLAGS = {
  onlineBooking: {
    feature: 'onlineBooking',
    default: true,
    label: 'Accept online booking requests',
    onText: 'Visitors can send booking requests on the Book a Tour page.',
    offText: 'The Book a Tour page says online booking is paused and offers WhatsApp instead. Existing bookings and their links keep working.',
  },
  customerCancel: {
    feature: 'onlineBooking',
    default: true,
    label: 'Customers can cancel online',
    onText: 'Customers can cancel from their booking link (confirmed tours until 24 hours before the start).',
    offText: 'Booking links still show the status and details, but customers are asked to message you on WhatsApp to cancel.',
  },
} as const satisfies Record<string, OwnerFlagDef>;

export type OwnerFlagKey = keyof typeof OWNER_FLAGS;
export type OwnerFlags = Record<OwnerFlagKey, boolean>;

/** What the owner has saved in KV: one entry per switch they have changed. */
export type StoredOwnerFlags = Partial<Record<OwnerFlagKey, { on: boolean; updatedAt: number }>>;

export const OWNER_FLAG_KEYS = Object.keys(OWNER_FLAGS) as OwnerFlagKey[];
export const PLATFORM_FEATURE_KEYS = Object.keys(PLATFORM_FEATURES) as PlatformFeatureKey[];

export const isOwnerFlagKey = (value: unknown): value is OwnerFlagKey =>
  typeof value === 'string' && Object.hasOwn(OWNER_FLAGS, value);

/** Owner flags with defaults filled in for anything never saved. */
export function resolveOwnerFlags(stored: StoredOwnerFlags | null | undefined): OwnerFlags {
  const flags = {} as OwnerFlags;
  for (const key of OWNER_FLAG_KEYS) {
    const entry = stored?.[key];
    flags[key] = typeof entry?.on === 'boolean' ? entry.on : OWNER_FLAGS[key].default;
  }
  return flags;
}

/** True only when the owner's switch is on AND its platform feature is on. */
export function isOwnerFlagOn(platform: PlatformFeatures, owner: OwnerFlags, key: OwnerFlagKey): boolean {
  return platform[OWNER_FLAGS[key].feature] && owner[key];
}

/** "on" / "true" / "1" → true, "off" / "false" / "0" → false (any case), else null. */
export function parseSwitch(value: unknown): boolean | null {
  if (typeof value !== 'string') return null;
  const v = value.trim().toLowerCase();
  if (v === 'on' || v === 'true' || v === '1') return true;
  if (v === 'off' || v === 'false' || v === '0') return false;
  return null;
}
