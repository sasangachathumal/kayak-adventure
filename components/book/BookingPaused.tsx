import Link from "next/link";
import { PauseCircle } from "lucide-react";
import Section from "../shared/Section";
import Reveal from "../shared/Reveal";
import { WhatsAppIcon } from "../shared/NavbarIcons";
import { getContactLinks } from "@/lib/content";
import type { SiteSettings } from "@/lib/types";

// Shown on /book instead of the form while the owner has paused online booking
// (owner switch "onlineBooking", docs/feature-flags.md). The Book Now buttons stay and lead here.

export default function BookingPaused({ settings }: { settings?: SiteSettings }) {
  const contact = getContactLinks(settings);
  const waUrl = `https://wa.me/${contact.waDigits}?text=${encodeURIComponent("Hi! I'd like to book a kayak tour.")}`;

  return (
    <Section className="bg-[#f0efeb] py-20 sm:py-28" containerClassName="flex justify-center">
      <Reveal variant="fade-up" duration={700} className="w-full max-w-xl">
        <div className="bg-white rounded-[28px] border border-zinc-200/60 shadow-sm p-6 sm:p-10 flex flex-col items-center text-center gap-5">
          <PauseCircle className="size-12 text-brand" />
          <h2 className="font-serif text-[28px] sm:text-[34px] text-zinc-900 font-medium leading-tight">
            Online booking is <span className="italic">paused.</span>
          </h2>
          <p className="font-sans text-[15px] text-zinc-600 leading-[1.7] max-w-md">
            We&apos;re not taking booking requests on the website right now. Message us on WhatsApp and we&apos;ll
            help you plan your tour.
          </p>
          <Link
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 h-12 px-6 rounded-full bg-zinc-950 text-white font-sans text-[14px] font-medium hover:bg-brand transition-colors"
          >
            <WhatsAppIcon className="size-4" />
            Message us on WhatsApp
          </Link>
        </div>
      </Reveal>
    </Section>
  );
}
