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
            <>{/* Header */}
          <div className="mb-8 flex flex-col items-center gap-3">
            <div className="w-full flex justify-end mb-2">
              <LanguageToggle />
            </div>
            <div className="flex items-center justify-center gap-4">
              <h1
                className="font-display text-6xl md:text-8xl font-extrabold tracking-wide text-white uppercase"
                style={{
                  textShadow: "0 0 40px rgba(139,92,246,0.35)",
                }}
              >
                FLIP<span className="text-purple-400">7</span>
              </h1>
            </div>
            <p className="text-center text-purple-300 text-sm md:text-base tracking-[0.3em] uppercase font-semibold opacity-80">
              {t.subtitle}
            </p>
            <div className="mt-1">
              <BuyMeACoffeeButton />
            </div>
          </div></>
          }
        />
      </div>
    </div>
  );
}
