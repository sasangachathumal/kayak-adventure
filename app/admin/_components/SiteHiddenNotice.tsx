import { EyeOff } from 'lucide-react';

/** Banner telling the owner that a home-page section is currently hidden on the website. */
export default function SiteHiddenNotice({ children }: { children: React.ReactNode }) {
  return (
    <div
      role="status"
      className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs sm:text-sm text-amber-900"
    >
      <EyeOff className="w-4 h-4 mt-0.5 shrink-0 text-amber-600" />
      <p>{children}</p>
    </div>
  );
}
