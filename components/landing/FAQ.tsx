"use client";

import Section from "../shared/Section";
import Reveal from "../shared/Reveal";
import { cn } from "@/lib/utils";
import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from "@/components/ui/accordion";

import type { FAQItem } from "@/lib/types";

interface FAQProps {
  /** FAQs to show. Defaults (DEFAULT_FAQS) are applied by getFAQs(); the page
   *  doesn't render this section when no FAQ is visible. */
  items: FAQItem[];
}

export default function FAQ({ items }: FAQProps) {
  const activeFaqs = items.filter((f) => !f.hidden);
  return (
    <Section id="faq" className="pt-2 md:pt-6 pb-24 bg-[#f0efeb]">
      <div className="lg:grid lg:grid-cols-12 lg:gap-16 items-start">
        
        {/* Left Column: Heading and Info */}
        <div className="lg:col-span-5 mb-12 lg:mb-0">
          {/* Section Tag */}
          <Reveal variant="fade-left" duration={600}>
            <span className="font-sans text-[10px] sm:text-[11px] font-bold tracking-[0.35em] text-brand uppercase">
              FAQ
            </span>
          </Reveal>

          {/* Decorative Tapered Brand Line */}
          <Reveal variant="fade-left" delay={100} duration={600}>
            <svg
              width="72"
              height="4"
              viewBox="0 0 72 4"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="mt-4 mb-8"
            >
              <defs>
                <linearGradient id="faq-brand-gradient" x1="0" y1="0" x2="72" y2="0" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#00b2d6" />
                  <stop offset="60%" stopColor="#00b2d6" stopOpacity="0.6" />
                  <stop offset="100%" stopColor="#00b2d6" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path
                d="M 0 0.5 C 20 0.5, 50 1.2, 72 2 C 50 2.8, 20 3.5, 0 3.5 Z"
                fill="url(#faq-brand-gradient)"
              />
            </svg>
          </Reveal>

          {/* Headline */}
          <Reveal variant="clip-up" delay={150} duration={900}>
            <h2 className="font-serif text-[40px] sm:text-5xl md:text-[54px] text-zinc-900 font-medium leading-[1.1] tracking-wide mb-6">
              Frequently <br />
              asked <span className="italic font-medium">questions.</span>
            </h2>
          </Reveal>

          {/* Subtitle Description */}
          <Reveal variant="blur-in" delay={300} duration={800}>
            <p className="font-sans text-[15px] sm:text-[16px] text-zinc-600 leading-[1.75] font-medium tracking-wide max-w-sm">
              Have questions about our Rathgama mangrove tours? We have compiled a list of answers to help you prepare for your journey.
            </p>
          </Reveal>
        </div>

        {/* Right Column: Accordions */}
        <div className="lg:col-span-7 lg:pt-[68px]">
          <Accordion className="border-0 rounded-none shadow-none bg-transparent overflow-visible gap-4 flex flex-col">
            {activeFaqs.map((item, idx) => (
              <Reveal 
                key={item.id || idx}
                variant="fade-up" 
                delay={idx * 80} 
                duration={700}
                className={cn(idx >= 3 && "hidden md:block")}
              >
                <AccordionItem value={`item-${idx}`} className="border-b border-zinc-200/80 pb-2 data-open:bg-transparent">
                  <AccordionTrigger className="w-full flex items-center justify-between text-left py-4 hover:no-underline select-none font-sans text-[16px] sm:text-[18px] font-medium tracking-normal text-zinc-800 transition-colors duration-300 hover:text-zinc-900 group data-open:text-[#00b2d6] cursor-pointer p-0 border-none after:hidden **:data-[slot=accordion-trigger-icon]:ml-auto **:data-[slot=accordion-trigger-icon]:size-7 **:data-[slot=accordion-trigger-icon]:text-zinc-500 **:data-[slot=accordion-trigger-icon]:bg-zinc-100 **:data-[slot=accordion-trigger-icon]:rounded-full **:data-[slot=accordion-trigger-icon]:p-1.5 data-open:**:data-[slot=accordion-trigger-icon]:bg-[#00b2d6]/10 data-open:**:data-[slot=accordion-trigger-icon]:text-[#00b2d6]">
                    {item.question}
                  </AccordionTrigger>
                  <AccordionContent className="font-sans text-[14px] sm:text-[15px] text-zinc-600 leading-[1.7] max-w-xl pb-4 p-0 mt-2">
                    {item.answer}
                  </AccordionContent>
                </AccordionItem>
              </Reveal>
            ))}
          </Accordion>
        </div>

      </div>
    </Section>
  );
}
