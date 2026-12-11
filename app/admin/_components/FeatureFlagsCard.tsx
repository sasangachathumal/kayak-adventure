'use client';

import * as React from 'react';
import { Lock, ToggleRight } from 'lucide-react';
import { OWNER_FLAGS, OWNER_FLAG_KEYS, type OwnerFlagKey, type OwnerFlags, type PlatformFeatures } from '@/lib/flags';

// The owner's feature switches (docs/feature-flags.md). A switch is locked while its feature
// isn't enabled on the site (the developer's platform switch, a Worker variable).

type ShowFeedback = (type: 'success' | 'error', message: string) => void;

interface FeatureFlagsCardProps {
  platform: PlatformFeatures;
  owner: OwnerFlags;
  setOwner: React.Dispatch<React.SetStateAction<OwnerFlags>>;
  showFeedback: ShowFeedback;
}

export default function FeatureFlagsCard({ platform, owner, setOwner, showFeedback }: FeatureFlagsCardProps) {
  const [savingKey, setSavingKey] = React.useState<OwnerFlagKey | null>(null);

  async function toggle(key: OwnerFlagKey) {
    if (savingKey) return;
    const next = !owner[key];
    setSavingKey(key);
    setOwner((prev) => ({ ...prev, [key]: next })); // optimistic
    try {
      const res = await fetch('/api/admin/feature-flags', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, on: next }),
      });
      const data = (await res.json().catch(() => ({}))) as { owner?: OwnerFlags; error?: string };
      if (!res.ok || !data.owner) throw new Error(data.error || 'Could not save the switch');
      setOwner(data.owner);
      showFeedback('success', `${OWNER_FLAGS[key].label}: ${next ? 'on' : 'off'}.`);
    } catch (err: unknown) {
      setOwner((prev) => ({ ...prev, [key]: !next })); // revert
      showFeedback('error', err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSavingKey(null);
    }
  }

  return (
    <section className="bg-white rounded-2xl sm:rounded-3xl border border-zinc-200 shadow-sm p-4 sm:p-6 md:p-8">
      <div className="flex items-center gap-3 mb-5 sm:mb-6">
        <div className="w-10 h-10 rounded-2xl bg-violet-50 text-violet-600 border border-violet-200/60 flex items-center justify-center shrink-0">
          <ToggleRight className="w-5 h-5" />
        </div>
        <div>
          <h2 className="font-serif text-lg sm:text-2xl text-zinc-900 font-medium leading-snug">
            Website <span className="italic">Features</span>
          </h2>
          <p className="text-xs sm:text-sm text-zinc-500">Switch features on or off. Changes apply on the website within a minute.</p>
        </div>
      </div>

      <ul className="divide-y divide-zinc-100">
        {OWNER_FLAG_KEYS.map((key) => {
          const def = OWNER_FLAGS[key];
          const available = platform[def.feature];
          const on = available && owner[key];
          return (
            <li key={key} className="flex items-start justify-between gap-4 py-4 first:pt-0 last:pb-0">
              <div className="min-w-0">
                <p className={`text-sm font-semibold ${available ? 'text-zinc-900' : 'text-zinc-400'}`}>{def.label}</p>
                {available ? (
                  <p className="text-xs sm:text-sm text-zinc-500 mt-0.5">{on ? def.onText : def.offText}</p>
                ) : (
                  <p className="flex items-center gap-1.5 text-xs sm:text-sm text-zinc-400 mt-0.5">
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    Not available on your site. Contact your developer to enable it.
                  </p>
                )}
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-label={def.label}
                disabled={!available || savingKey !== null}
                onClick={() => toggle(key)}
                className={`relative inline-flex h-7 w-12 shrink-0 rounded-full p-1 transition-colors duration-200 ease-in-out focus:outline-none disabled:cursor-not-allowed ${
                  on ? 'bg-brand' : 'bg-zinc-200'
                } ${available ? 'cursor-pointer' : 'opacity-50'}`}
              >
                <span
                  style={{ transform: on ? 'translateX(20px)' : 'translateX(0px)' }}
                  className="pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-md transition-transform duration-200 ease-in-out"
                />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
