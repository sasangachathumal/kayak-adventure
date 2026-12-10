"use client";

import type { ReactNode } from "react";
import Image from "next/image";
import Section from "../shared/Section";
import Reveal from "../shared/Reveal";

interface BookPageHeroProps {
  eyebrow?: string;
  title?: ReactNode;
  text?: ReactNode;
}

/** The /book hero; the customer's manage page (/booking/<token>) reuses it with its own text. */
export default function BookPageHero({
  eyebrow = "Book a Tour",
  title = (
    <>
      Request your <span className="italic font-medium">paddle.</span>
    </>
  ),
  text = (
    <>
      Tell us when you&apos;d like to come. We&apos;ll check the weather and tides, then confirm
      your start time on WhatsApp or by email.
    </>
  ),
}: BookPageHeroProps) {
  return (
    <Section
      className="relative min-h-[45vh] sm:min-h-[50vh] flex flex-col justify-end bg-zinc-900"
      containerClassName="flex flex-col justify-end pb-16 sm:pb-20"
      background={
        <div className="absolute inset-0 z-0">
          <Image
            src="/gallery-image-2.png"
            alt="Kayaks on Rathgama Lagoon"
            fill
            priority
            sizes="100vw"
            className="object-cover object-center pointer-events-none select-none"
            quality={90}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/30 to-black/10" />
        </div>
      }
    >
      <div className="relative z-10 max-w-2xl pt-36 lg:pt-44">
        <Reveal variant="fade-left" duration={600}>
          <span className="font-sans text-[10px] sm:text-[11px] font-bold tracking-[0.35em] text-white uppercase">
            {eyebrow}
          </span>
        </Reveal>

        <Reveal variant="fade-left" delay={100} duration={600}>
          <svg width="72" height="4" viewBox="0 0 72 4" fill="none" xmlns="http://www.w3.org/2000/svg" className="mt-4 mb-8">
            <defs>
              <linearGradient id="book-hero-brand-fade" x1="0" y1="0" x2="72" y2="0" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#00b2d6" />
                <stop offset="60%" stopColor="#00b2d6" stopOpacity="0.6" />
                <stop offset="100%" stopColor="#00b2d6" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d="M 0 0.5 C 20 0.5, 50 1.2, 72 2 C 50 2.8, 20 3.5, 0 3.5 Z" fill="url(#book-hero-brand-fade)" />
          </svg>
        </Reveal>

        <Reveal variant="clip-up" delay={150} duration={900}>
          <h1 className="font-serif text-[40px] sm:text-5xl md:text-[64px] text-white font-medium leading-[1.1] tracking-wide mb-6">
            {title}
          </h1>
        </Reveal>

        <Reveal variant="blur-in" delay={350} duration={800}>
          <p className="font-sans text-[15px] sm:text-[16px] md:text-[17px] text-white/80 leading-[1.75] font-medium tracking-wide max-w-md">
            {text}
          </p>
        </Reveal>
      </div>
    </Section>
  );
}
