"use client";

import type { CSSProperties } from "react";
import {
  ArrowLeftRight,
  Clover,
  Hand,
  Heart,
  LayoutGrid,
  Layers,
  PlusCircle,
  Skull,
  Snowflake,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { Card as CardType } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/components/language-provider";

interface PlayingCardProps {
  card: CardType;
  onClick?: () => void;
  disabled?: boolean;
  isRepeated?: boolean;
  className?: string;
}

interface SpecialStyle {
  hue: number;
  icon: LucideIcon;
  label: string;
}

// Action cards keep their English names in both languages, like the board game.
const SPECIALS: Record<string, SpecialStyle> = {
  freeze: { hue: 190, icon: Snowflake, label: "Freeze" },
  "flip three": { hue: 30, icon: Layers, label: "Flip 3" },
  "second chance": { hue: 340, icon: Heart, label: "2nd chance" },
  "flip four": { hue: 8, icon: LayoutGrid, label: "Flip 4" },
  "just one more": { hue: 150, icon: PlusCircle, label: "One more" },
  steal: { hue: 268, icon: Hand, label: "Steal" },
  discard: { hue: 215, icon: Trash2, label: "Discard" },
  swap: { hue: 172, icon: ArrowLeftRight, label: "Swap" },
};

const SPECIAL_NUMBERS: Record<string, { icon: LucideIcon; label: string; text: string; hue: number }> = {
  "lucky 13": { icon: Clover, label: "Lucky", text: "13", hue: 48 },
  "unlucky 7": { icon: Skull, label: "Unlucky", text: "7", hue: 0 },
};

/** Each number gets its own hue, like the physical game. */
export function numberHue(value: string): number {
  const n = parseInt(value, 10);
  return Number.isNaN(n) ? 260 : (n * 29 + 10) % 360;
}

export function PlayingCard({
  card,
  onClick,
  disabled,
  isRepeated,
  className,
}: PlayingCardProps) {
  const { t } = useLanguage();
  const value = card.value;

  const special = card.type === "special" ? SPECIALS[value] : undefined;
  const specialNumber = SPECIAL_NUMBERS[value];
  const isModifier = card.type === "modifier";

  let hue = numberHue(value);
  let face = "bg-paper text-paper-ink";
  let ring = "shadow-[0_6px_14px_rgba(0,0,0,0.4),0_0_0_1px_rgba(0,0,0,0.25)]";
  let body: React.ReactNode;

  if (special) {
    hue = special.hue;
    face = "bg-[#1a1633] text-white";
    ring = "shadow-[0_6px_14px_rgba(0,0,0,0.4),0_0_0_2px_hsl(var(--h)_80%_62%)]";
    const Icon = special.icon;
    body = (
      <div className="absolute inset-0 top-[10%] flex flex-col items-center justify-center gap-[6cqw]">
        <Icon className="w-[42cqw] h-[42cqw]" strokeWidth={2.2} style={{ color: `hsl(${hue} 90% 72%)` }} />
        <span
          className="hidden [@container(min-width:40px)]:block text-[15cqw] font-semibold uppercase tracking-wide leading-none text-center px-1"
          style={{ color: `hsl(${hue} 90% 85%)` }}
        >
          {special.label}
        </span>
      </div>
    );
  } else if (specialNumber) {
    hue = specialNumber.hue;
    face = value === "unlucky 7" ? "bg-[#2a0f14] text-white" : "bg-[#2b2108] text-white";
    ring = "shadow-[0_6px_14px_rgba(0,0,0,0.4),0_0_0_2px_hsl(var(--h)_85%_55%)]";
    const Icon = specialNumber.icon;
    body = (
      <div className="absolute inset-0 top-[10%] flex flex-col items-center justify-center gap-[2cqw]">
        <Icon className="w-[26cqw] h-[26cqw]" strokeWidth={2.4} style={{ color: `hsl(${hue} 90% 65%)` }} />
        <span
          className="font-display font-extrabold text-[40cqw] leading-none tabular-nums"
          style={{ color: `hsl(${hue} 90% 80%)` }}
        >
          {specialNumber.text}
        </span>
      </div>
    );
  } else if (isModifier) {
    hue = 45;
    face = "bg-[#2b2108] text-gold";
    ring = "shadow-[0_6px_14px_rgba(0,0,0,0.4),0_0_0_2px_#c79212]";
    body = (
      <div className="absolute inset-0 top-[10%] flex items-center justify-center">
        <span className="font-display font-extrabold text-[36cqw] leading-none tabular-nums text-gold">
          {value}
        </span>
      </div>
    );
  } else {
    body = (
      <>
        <div className="absolute inset-0 top-[10%] flex items-center justify-center">
          <span
            className="font-display font-extrabold text-[46cqw] leading-none tabular-nums"
            style={{ color: `hsl(${hue} 60% 30%)` }}
          >
            {value}
          </span>
        </div>
        <span
          className="absolute left-[9cqw] bottom-[6cqw] hidden [@container(min-width:40px)]:block font-display font-extrabold text-[15cqw] leading-none tabular-nums"
          style={{ color: `hsl(${hue} 60% 30%)` }}
        >
          {value}
        </span>
      </>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={isRepeated ? `${value} (${t.cardRepeated})` : value}
      style={{ "--h": hue, containerType: "size" } as CSSProperties}
      className={cn(
        "relative flex-none overflow-hidden rounded-[10px] transition-transform duration-150",
        face,
        ring,
        !disabled && "hover:-translate-y-1 active:translate-y-0",
        disabled && "cursor-default",
        isRepeated &&
          "animate-shake -rotate-3 shadow-[0_6px_14px_rgba(0,0,0,0.4),0_0_0_3px_hsl(var(--danger))]",
        className
      )}
    >
      {/* Colour band */}
      <span
        className="absolute inset-x-0 top-0 h-[10%] min-h-[4px]"
        style={{ background: `hsl(${hue} ${special || specialNumber ? 80 : 72}% ${special || specialNumber ? 62 : 52}%)` }}
      />
      {isModifier && <span className="absolute inset-x-0 top-0 h-[10%] min-h-[4px] bg-[#c79212]" />}
      {body}
      {isRepeated && (
        <span className="absolute inset-x-0 bottom-0 hidden [@container(min-width:40px)]:block bg-danger py-[1.5cqw] text-center text-[11cqw] font-bold uppercase leading-none tracking-wide text-white">
          {t.cardRepeated}
        </span>
      )}
    </button>
  );
}
