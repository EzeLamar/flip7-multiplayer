"use client";

import { BuyMeACoffeeButton } from "@/components/BuyMeACoffeeButton";
import { GameLobby } from "@/components/game-lobby";
import { LanguageToggle, useLanguage } from "@/components/language-provider";

export default function Home() {
  const { t } = useLanguage();
  return (
    <div className="min-h-screen bg-background relative overflow-hidden">
      {/* Single soft light from above; no animated blobs */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{ background: "radial-gradient(120% 55% at 50% 0%, hsl(252 60% 16%) 0%, transparent 65%)" }}
      />

      <div className="relative z-10 container mx-auto px-4 py-8">
        <GameLobby
          hero={
            <header className="mb-8 flex flex-col items-center gap-3">
              <div className="mb-2 flex w-full justify-end">
                <LanguageToggle />
              </div>
              <h1 className="flex items-center justify-center gap-3 font-display text-6xl font-extrabold uppercase tracking-wide text-white md:text-8xl">
                FLIP
                <span
                  aria-label="7"
                  className="inline-grid h-[1.05em] w-[0.72em] rotate-6 place-items-center rounded-[0.12em] border-t-[0.16em] border-primary bg-paper text-[0.8em] leading-none text-primary shadow-[0_10px_24px_rgba(0,0,0,0.45)]"
                  style={{ color: "hsl(258 55% 38%)" }}
                >
                  7
                </span>
              </h1>
              <p className="text-center text-sm font-semibold uppercase tracking-[0.3em] text-muted-foreground md:text-base">
                {t.subtitle}
              </p>
              <div className="mt-1">
                <BuyMeACoffeeButton />
              </div>
            </header>
          }
        />
      </div>
    </div>
  );
}
