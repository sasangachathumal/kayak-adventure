"use client";

import Image from "next/image";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import Section from "./Section";
import Reveal from "./Reveal";
import { WhatsAppIcon } from "./NavbarIcons";
import type { SiteSettings } from "@/lib/types";
import { getContactLinks } from "@/lib/content";
import { useFeatures } from "./FeaturesProvider";

interface CTAProps {
  settings?: SiteSettings;
}

export default function CTA({ settings }: CTAProps = {}) {
  const contact = getContactLinks(settings);
  const features = useFeatures();

  return (
    <Section
      id="contact"
      className="relative min-h-120 lg:min-h-140 flex flex-col justify-center items-center py-20 text-center text-white"
      containerClassName="flex flex-col justify-center items-center flex-1"
      background={
        <div className="absolute inset-0 z-0 w-full h-full select-none pointer-events-none">
          <Image
            src="/cta-bg.png"
            alt="Calm Sri Lankan lagoon water surface"
            fill
            sizes="100vw"
            priority
            className="object-cover"
          />
          {/* Subtle dark overlay to ensure readability */}
          <div className="absolute inset-0 bg-black/10" />
        </div>
      }
    >
      <div className="relative z-10 flex flex-col items-center">
        {/* Section Tag */}
        <Reveal variant="fade-up" duration={600}>
          <span className="font-sans text-[10px] sm:text-[11px] font-bold tracking-[0.35em] text-brand uppercase">
            Let&apos;s Connect
          </span>
        </Reveal>

        {/* Decorative Tapered Brand Line */}
        <Reveal variant="fade-up" delay={100} duration={600}>
          <svg
            width="72"
            height="4"
            viewBox="0 0 72 4"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="mt-4 mb-8"
          >
            <defs>
              <linearGradient id="cta-brand-fade-gradient" x1="0" y1="0" x2="72" y2="0" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#00b2d6" />
                <stop offset="60%" stopColor="#00b2d6" stopOpacity="0.6" />
                <stop offset="100%" stopColor="#00b2d6" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path
              d="M 0 0.5 C 20 0.5, 50 1.2, 72 2 C 50 2.8, 20 3.5, 0 3.5 Z"
              fill="url(#cta-brand-fade-gradient)"
            />
          </svg>
        </Reveal>

        {/* Headline */}
        <Reveal variant="clip-up" delay={200} duration={900}>
          <h2 className="font-serif text-[42px] sm:text-5xl md:text-[64px] text-white font-medium leading-[1.1] tracking-wide mb-10 max-w-162.5">
            Ready for your <br />
            next <span className="italic font-medium">adventure?</span>
          </h2>
        </Reveal>

        {/* CTAs: book online (primary, only when online booking is enabled) + WhatsApp */}
        <Reveal variant="scale-up" delay={400} duration={700}>
          <div className="flex flex-wrap items-center justify-center gap-3 select-none">
            {features.onlineBooking && (
              <Link href="/book">
                <Button variant="cta" size="cta">
                  Book Now
                </Button>
              </Link>
            )}
            <Link
              href={contact.waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 h-11.5 px-5 rounded-full border border-white/50 bg-white/10 backdrop-blur-sm font-sans font-medium tracking-wide text-[14px] sm:text-[15px] text-white shadow-sm transition-all duration-500 ease-in-out hover:bg-white hover:text-zinc-950 hover:border-white active:scale-95"
            >
              <WhatsAppIcon className="size-4" />
              Contact Us
            </Link>
          </div>
        </Reveal>
      </div>
    </Section>
  );
}
