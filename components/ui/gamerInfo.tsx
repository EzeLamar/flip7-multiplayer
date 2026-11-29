"use client";

import { PlayingCard } from "@/components/playing-card";
import { Card, Player } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Heart } from "lucide-react";
import { useLanguage } from "@/components/language-provider";

const AVATAR_HUES = [262, 330, 200, 160, 28, 350, 120, 45];

export function avatarHue(name: string): number {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return AVATAR_HUES[hash % AVATAR_HUES.length];
}

export function PlayerAvatar({
  name,
  size = "md",
  ring = false,
}: {
  name: string;
  size?: "sm" | "md";
  ring?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid flex-none place-items-center rounded-full font-display font-extrabold text-white",
        size === "sm" ? "h-6 w-6 text-[11px]" : "h-9 w-9 text-base",
        ring && "ring-2 ring-primary ring-offset-2 ring-offset-background"
      )}
      style={{ background: `hsl(${avatarHue(name)} 45% 42%)` }}
    >
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}

/** A number card is a repeat when the same value appears again (13-family allows two). */
export function isRepeatedCard(card: Card, cards: Card[]): boolean {
  if (card.type !== "number") return false;
  const is13 = card.value === "13" || card.value === "lucky 13";
  const count = cards.filter((c) =>
    is13
      ? c.type === "number" && (c.value === "13" || c.value === "lucky 13")
      : c.type === "number" && c.value === card.value
  ).length;
  return count > (is13 ? 2 : 1);
}

interface PlayerInfoProps {
  player?: Player;
  currentPlayer?: Player;
  /** "me" is the large panel for the local player; "seat" is the compact rival tile. */
  variant?: "me" | "seat";
  maxScore?: number;
  /** Points the player would lock in by stopping now (shown on the "me" panel). */
  stopPoints?: number;
  className?: string;
  isDisableCardsSelection?: boolean;
  handleClickCard?: (cardIndex: number) => void;
}

export function PlayerInfo({
  player,
  currentPlayer,
  variant = "seat",
  maxScore = 200,
  stopPoints,
  className,
  isDisableCardsSelection = false,
  handleClickCard = (_cardIndex: number) => {},
}: PlayerInfoProps) {
  const { t } = useLanguage();
  if (!player) return null;

  const isCurrentTurn = player.id === currentPlayer?.id;
  const isStopped = player.status === "stop";
  const hasRepeat = player.cards.some((c) => isRepeatedCard(c, player.cards));
  const isBust = isStopped && hasRepeat;
  const progress = Math.min(100, Math.max(0, (player.score / maxScore) * 100));
  const active = isCurrentTurn && !isStopped;

  const statusBadge = isBust ? (
    <span className="rounded-full bg-danger px-1.5 py-px text-[10px] font-bold uppercase tracking-wide text-white">
      {t.playerBusted}
    </span>
  ) : isStopped ? (
    <span className="rounded-full bg-red-500/20 px-1.5 py-px text-[10px] font-bold uppercase tracking-wide text-red-300">
      {t.playerStopped}
    </span>
  ) : null;

  const secondChance = player.secondChance && (
    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-pink-300">
      <Heart fill="currentColor" className="h-3 w-3" />
      {t.playerSecondChance}
    </span>
  );

  const scoreBar = (
    <div className="h-1 overflow-hidden rounded-full bg-secondary" aria-hidden="true">
      <div className="h-full rounded-full bg-gold transition-all duration-500" style={{ width: `${progress}%` }} />
    </div>
  );

  if (variant === "me") {
    return (
      <div
        className={cn(
          "flex flex-col gap-3 rounded-[18px] border bg-card p-3 transition-colors",
          active ? "border-primary" : "border-border",
          className
        )}
      >
        <div className="flex items-center gap-3">
          <PlayerAvatar name={player.name} ring={active} />
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="break-words font-semibold leading-tight">{player.name}</span>
            <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
              {t.playerYou}
              {statusBadge}
              {secondChance}
            </span>
          </div>
          <span className="flex-none whitespace-nowrap font-display text-[26px] font-extrabold leading-none tabular-nums text-gold">
            {player.score}
            <small className="ml-0.5 text-[11px] font-medium text-muted-foreground">{t.pts}</small>
          </span>
        </div>
        {scoreBar}
        <div className="flex flex-wrap gap-2">
          {player.cards.map((card, index) => (
            <PlayingCard
              key={index}
              card={card}
              onClick={() => handleClickCard(index)}
              isRepeated={isRepeatedCard(card, player.cards)}
              disabled={isDisableCardsSelection || !isCurrentTurn}
              className="h-[84px] w-[58px]"
            />
          ))}
          {player.cards.length === 0 && (
            <span className="py-2 text-xs italic text-muted-foreground">{t.playerNoCards}</span>
          )}
        </div>
        {stopPoints !== undefined && player.cards.length > 0 && !isStopped && (
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>
              {t.cardsCount(player.cards.length)}
              {" · "}
              <b className={cn("font-semibold", hasRepeat ? "text-red-300" : "text-foreground")}>
                {hasRepeat ? t.hasRepeated : t.noRepeated}
              </b>
            </span>
            <span>
              {t.ifYouStop} <b className="font-semibold text-gold">+{stopPoints}</b>
            </span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex min-w-0 flex-col gap-1.5 rounded-[14px] border bg-card px-2.5 py-2 transition-all",
        active ? "border-primary shadow-[inset_0_0_0_1px_hsl(var(--primary))]" : "border-border",
        isStopped && "opacity-65",
        className
      )}
    >
      <div className="flex items-center gap-2">
        <PlayerAvatar name={player.name} size="sm" />
        <span className="min-w-0 flex-1 truncate text-[13px] font-semibold" title={player.name}>
          {player.name}
        </span>
        <span className="font-display text-base font-extrabold tabular-nums text-gold">{player.score}</span>
      </div>
      {scoreBar}
      <div className="flex min-h-[26px] flex-wrap items-center gap-[3px]">
        {statusBadge}
        {secondChance}
        {player.cards.map((card, index) => (
          <PlayingCard
            key={index}
            card={card}
            isRepeated={isRepeatedCard(card, player.cards)}
            disabled
            className={cn(
              "h-[26px] w-[18px] !rounded-[4px] !rotate-0 !animate-none",
              isRepeatedCard(card, player.cards) && "!shadow-[0_0_0_2px_hsl(var(--danger))]"
            )}
          />
        ))}
        {player.cards.length === 0 && !isStopped && (
          <span className="text-[11px] italic text-muted-foreground">{t.playerNoCards}</span>
        )}
      </div>
    </div>
  );
}
