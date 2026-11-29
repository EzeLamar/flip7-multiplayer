"use client";

import { useEffect, useRef, useState } from "react";
import { Socket } from "socket.io-client";
import {
  Card,
  Card as CardType,
  GameState,
  LastEvent,
  Player,
  PlayerHandStatus,
} from "@/lib/types";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { PlayerInfo, PlayerAvatar } from "@/components/ui/gamerInfo";
import { WaitingRoom } from "@/components/waiting-room";
import { ManagePlayersDialog } from "@/components/manage-players-dialog";
import { LeaveGameDialog } from "@/components/leave-game-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { handleScoreCards } from "@/server/game-logic";
import { PlayingCard } from "@/components/playing-card";
import { cn } from "@/lib/utils";
import { soundMappings, SoundKey } from "@/utils/soundMappings";
import { BookOpen, Copy, LogOut, MoreHorizontal, Users, Volume1, Volume2, VolumeX } from "lucide-react";
import { useLanguage } from "@/components/language-provider";

interface GameBoardProps {
  gameState: GameState;
  socket: Socket;
  handleRestartGame: () => void;
  handleLeaveGame: () => void;
}

export function GameBoard({
  gameState,
  socket,
  handleRestartGame,
  handleLeaveGame,
}: GameBoardProps) {
  const { t, language, toggleLanguage } = useLanguage();

  const EVENT_CONFIG: Record<
    LastEvent["type"],
    { emoji: string; label: (e: LastEvent) => string; bg: string; border: string; glow: string }
  > = {
    freeze: {
      emoji: "❄️",
      label: (e) => t.eventFreeze(e.targetName!, e.sourceName!),
      bg: "bg-blue-900/80",
      border: "border-cyan-400/60",
      glow: "shadow-[0_0_40px_rgba(6,182,212,0.5)]",
    },
    "flip-three": {
      emoji: "🎴",
      label: (e) => t.eventFlipThree(e.targetName!),
      bg: "bg-orange-900/80",
      border: "border-orange-400/60",
      glow: "shadow-[0_0_40px_rgba(249,115,22,0.5)]",
    },
    "second-chance": {
      emoji: "💖",
      label: (e) => t.eventSecondChance(e.targetName!),
      bg: "bg-pink-900/80",
      border: "border-pink-400/60",
      glow: "shadow-[0_0_40px_rgba(236,72,153,0.5)]",
    },
    bust: {
      emoji: "💥",
      label: (e) => t.eventBust(e.targetName!),
      bg: "bg-red-900/80",
      border: "border-red-400/60",
      glow: "shadow-[0_0_40px_rgba(239,68,68,0.6)]",
    },
    flip7: {
      emoji: "🌈",
      label: (e) => t.eventFlip7(e.targetName!),
      bg: "bg-purple-900/80",
      border: "border-purple-400/60",
      glow: "shadow-[0_0_50px_rgba(168,85,247,0.7)]",
    },
    stop: {
      emoji: "🛑",
      label: (e) => t.eventStop(e.targetName!),
      bg: "bg-gray-900/80",
      border: "border-teal-400/60",
      glow: "shadow-[0_0_30px_rgba(20,184,166,0.4)]",
    },
    "flip-four": {
      emoji: "🃏",
      label: (e) => t.eventFlipFour(e.targetName!),
      bg: "bg-red-900/80",
      border: "border-red-400/60",
      glow: "shadow-[0_0_40px_rgba(239,68,68,0.5)]",
    },
    "just-one-more": {
      emoji: "➕",
      label: (e) => t.eventJustOneMore(e.targetName!),
      bg: "bg-green-900/80",
      border: "border-emerald-400/60",
      glow: "shadow-[0_0_40px_rgba(16,185,129,0.5)]",
    },
    steal: {
      emoji: "🫴",
      label: (e) => t.eventSteal(e.sourceName!, e.targetName!, e.stolenCard ?? ""),
      bg: "bg-violet-900/80",
      border: "border-violet-400/60",
      glow: "shadow-[0_0_40px_rgba(139,92,246,0.5)]",
    },
    discard: {
      emoji: "🗑️",
      label: (e) => t.eventDiscard(e.sourceName!, e.targetName!, e.stolenCard ?? ""),
      bg: "bg-slate-900/80",
      border: "border-slate-400/60",
      glow: "shadow-[0_0_40px_rgba(100,116,139,0.5)]",
    },
    swap: {
      emoji: "🔄",
      label: (e) => t.eventSwap(e.sourceName!, e.targetName!),
      bg: "bg-teal-900/80",
      border: "border-teal-400/60",
      glow: "shadow-[0_0_40px_rgba(20,184,166,0.5)]",
    },
    "unlucky-seven": {
      emoji: "💀",
      label: (e) => t.eventUnluckySeven(e.targetName!),
      bg: "bg-red-950/80",
      border: "border-red-900/60",
      glow: "shadow-[0_0_40px_rgba(127,29,29,0.6)]",
    },
  };

  const [selectedCard, setSelectedCard] = useState<Card | null>(null);
  const [selectedVictim, setSelectedVictim] = useState<Player | null>(null);
  const [selectedVictimCard, setSelectedVictimCard] = useState<Card | null>(null);
  const [showRules, setShowRules] = useState(false);
  const [showManagePlayers, setShowManagePlayers] = useState(false);
  const [showLeave, setShowLeave] = useState(false);
  const [showCopiedModal, setShowCopiedModal] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isPlaying, setIsPlaying] = useState<SoundKey | null>(null);
  const [volumeState, setVolumeState] = useState<"full" | "low" | "muted">("full");
  const [broadcastEvent, setBroadcastEvent] = useState<LastEvent | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const prevLastEventRef = useRef<LastEvent | null>(null);
  const broadcastTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevLastDrawnCardRef = useRef<Card | null | undefined>(undefined);

  const isGameFinished =
    gameState.status === "finished" &&
    gameState.players.every((p) => p.status === "stop");
  const currentPlayer = gameState.players[gameState.currentPlayer];
  const thisPlayer = gameState.players.find(
    (player) => player.id === socket.id
  );
  const isCurrentPlayer = currentPlayer?.id === socket.id;
  const isHost = gameState.players[0]?.id === socket.id;
  const rivals = gameState.players.filter((player) => player.id !== thisPlayer?.id);
  const stopPoints = thisPlayer ? handleScoreCards(thisPlayer.cards) : 0;
  const nextPlayer = (() => {
    const total = gameState.players.length;
    for (let step = 1; step < total; step++) {
      const idx = (((gameState.currentPlayer + step * gameState.direction) % total) + total) % total;
      const candidate = gameState.players[idx];
      if (candidate.status !== "stop") return candidate;
    }
    return undefined;
  })();

  // Detect lastEvent changes and trigger broadcast overlay
  useEffect(() => {
    const newEvent = gameState.lastEvent;
    const prevEvent = prevLastEventRef.current;

    if (
      newEvent &&
      (prevEvent === null ||
        prevEvent.type !== newEvent.type ||
        prevEvent.targetName !== newEvent.targetName ||
        prevEvent.sourceName !== newEvent.sourceName)
    ) {
      if (broadcastTimeoutRef.current) {
        clearTimeout(broadcastTimeoutRef.current);
      }
      setBroadcastEvent(newEvent);
      broadcastTimeoutRef.current = setTimeout(() => {
        setBroadcastEvent(null);
      }, 2500);
    }

    prevLastEventRef.current = newEvent;
  }, [gameState.lastEvent]);

  // Auto-open special card modal when the current player draws a special card
  useEffect(() => {
    if (!isCurrentPlayer || !thisPlayer) return;

    const lastDrawn = thisPlayer.lastDrawnCard;
    const prevLastDrawn = prevLastDrawnCardRef.current;

    // Only trigger when lastDrawnCard changes to a new special card
    if (
      lastDrawn &&
      lastDrawn.type === "special" &&
      lastDrawn !== prevLastDrawn
    ) {
      setSelectedCard(lastDrawn);
    }

    prevLastDrawnCardRef.current = lastDrawn;
  }, [thisPlayer?.lastDrawnCard, isCurrentPlayer, thisPlayer]);

  const handlePlayCard = (cardIndex: number) => {
    if (!isCurrentPlayer) return;

    const card = currentPlayer.cards[cardIndex];
    if (card.type === "special") {
      setSelectedCard(card);
    }
  };

  const handleDrawCard = () => {
    if (!isCurrentPlayer) {
      return;
    }

    if (gameState.flipCount > 1) {
      playSound("useFlip3");
    } else {
      playSound("draw");
    }
    setIsLoading(true);
    socket.emit(
      "drawCard",
      gameState.id,
      (response: { status: PlayerHandStatus }) => {
        setIsLoading(false);
        if (response.status === "useSecondChance") {
          playSound("useSecondChance");
        }
        if (response.status === "duplicates") {
          playSound("duplicates");
        }
        if (response.status === "flip7") {
          playSound("flip7");
        }
        if (response.status === "special") {
          playSound("special");
        }
        if (response.status === "unlucky7") {
          playSound("unlucky7");
        }
      }
    );
  };

  useEffect(() => {
    const handleGameStateUpdated = ({ gameState: updatedGameState }: { gameState: GameState }) => {
      if (updatedGameState.id === gameState.id) {
        setIsLoading(false);
      }
    };

    socket.on("gameStateUpdated", handleGameStateUpdated);

    return () => {
      socket.off("gameStateUpdated", handleGameStateUpdated);
    };
  }, [socket, gameState.id]);

  const handleStopDrawCard = () => {
    if (!isCurrentPlayer) return;

    playSound("stop");
    socket.emit("stopDrawCard", gameState.id);
  };

  const handleCopyInviteLink = () => {
    const url =
      window.location.origin +
      window.location.pathname +
      "?room=" +
      gameState.id;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(url).then(() => {
        setShowCopiedModal(true);
      });
    } else {
      toast.error(t.copyError + gameState.id);
    }
  };

  const emitPlayCard = (player: Player, playedCard: Card, targetCard?: Card, sourceCard?: Card) => {
    socket.emit("playCard", {
      gameId: gameState.id,
      victimId: player.id,
      playedCard,
      targetCard,
      sourceCard,
    });
    switch (playedCard.value) {
      case "freeze": playSound("useFreeze"); break;
      case "flip three": playSound("useFlip3"); break;
      case "second chance": playSound("getSecondChance"); break;
      case "flip four": playSound("useFlip4"); break;
      case "just one more": playSound("useJustOneMore"); break;
      case "steal": playSound("useSteal"); break;
      case "discard": playSound("useDiscard"); break;
      case "swap": playSound("useSwap"); break;
    }
    setSelectedCard(null);
    setSelectedVictim(null);
    setSelectedVictimCard(null);
  };

  const selectSpecialCardVictim = (player: Player, playedCard: Card) => {
    const needsCardSelection = ["steal", "discard", "swap"].includes(playedCard.value);
    if (needsCardSelection) {
      setSelectedVictim(player);
      return;
    }
    emitPlayCard(player, playedCard);
  };

  const blockStopButton = () => {
    if (gameState.flipCount > 1) {
      return true;
    }

    if (!isCurrentPlayer || currentPlayer.lastDrawnCard?.type === "special") {
      return true;
    }

    if (currentPlayer.status === "start") {
      return true;
    }

    const cardValues = currentPlayer.cards.map((card) => card.value);
    const hasDuplicates = cardValues.some(
      (value, index) => cardValues.indexOf(value) !== index
    );
    if (hasDuplicates) {
      return true;
    }

    return false;
  };

  const isDisablePlayerButtonSelection = (player: Player, card: Card) => {
    if (player.status === "stop") {
      return true;
    }

    if (card.value === "second chance" && player.secondChance) {
      if (gameState.players.every((p) => p.secondChance)) {
        return false;
      }
      return true;
    }

    if (["steal", "discard", "swap"].includes(card.value) && player.cards.length === 0) {
      return true;
    }
  };

  const playSound = (soundKey: SoundKey) => {
    if (volumeState === "muted") return;
    if (audioRef.current) {
      audioRef.current.src = soundMappings[soundKey];
      audioRef.current.currentTime = 0;
      audioRef.current.volume = volumeState === "low" ? 0.2 : 1;
      audioRef.current.play();
      setIsPlaying(soundKey);
    }
  };

  const handleAudioEnd = () => {
    setIsPlaying(null);
  };

  useEffect(() => {
    if (isGameFinished) {
      const winner = gameState.players.find((p) => p.cards.length === 0);
      if (winner) {
        toast.success(`${winner.name} ${t.winsGame}`);
      }
      playSound("win");
    }
  }, [gameState.players, isGameFinished]);

  if (!thisPlayer) {
    return;
  }

  const sortedScoreboard = gameState.players
    .slice()
    .sort((a, b) => b.score - a.score);

  const rankColors = ["text-yellow-300", "text-gray-300", "text-amber-600"];
  const rankEmojis = ["🥇", "🥈", "🥉"];

  return (
    <div className="container max-w-4xl mx-auto px-3 pb-6">
      {/* Power-up Broadcast Overlay */}
      {broadcastEvent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center pointer-events-none">
          {/* Background tint */}
          <div className={cn(
            "absolute inset-0 opacity-20",
            broadcastEvent.type === "bust" ? "bg-red-900" :
            broadcastEvent.type === "flip7" ? "bg-purple-900" :
            broadcastEvent.type === "freeze" ? "bg-blue-900" :
            broadcastEvent.type === "flip-three" ? "bg-orange-900" :
            broadcastEvent.type === "second-chance" ? "bg-pink-900" :
            broadcastEvent.type === "flip-four" ? "bg-red-800" :
            broadcastEvent.type === "just-one-more" ? "bg-green-900" :
            broadcastEvent.type === "steal" ? "bg-violet-900" :
            broadcastEvent.type === "discard" ? "bg-slate-800" :
            broadcastEvent.type === "swap" ? "bg-teal-900" :
            broadcastEvent.type === "unlucky-seven" ? "bg-red-950" :
            "bg-gray-900"
          )} />
          {/* Event card */}
          <div
            className={cn(
              "relative rounded-3xl px-6 sm:px-8 py-6 text-center animate-event-popup max-w-[calc(100vw-2rem)] break-words",
              "backdrop-blur-xl border-2",
              EVENT_CONFIG[broadcastEvent.type].bg,
              EVENT_CONFIG[broadcastEvent.type].border,
              EVENT_CONFIG[broadcastEvent.type].glow
            )}
          >
            <div className="text-5xl mb-2">{EVENT_CONFIG[broadcastEvent.type].emoji}</div>
            <div className="text-2xl font-black text-white leading-tight">
              {EVENT_CONFIG[broadcastEvent.type].label(broadcastEvent)}
            </div>
            {broadcastEvent.pointsAdded !== undefined && (
              <div className="mt-2 text-3xl font-black text-green-400">
                +{broadcastEvent.pointsAdded} {t.pts}
              </div>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3">
        {/* Top bar: room, round, mode and the overflow menu */}
        <div className="flex h-10 items-center gap-2">
          <span className="inline-flex h-[30px] items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-card px-2.5 text-xs text-muted-foreground">
            {t.room}
            <b className="font-display text-[13px] font-bold tracking-widest text-foreground">
              {gameState.id.toUpperCase()}
            </b>
          </span>
          <span className="inline-flex h-[30px] min-w-0 items-center gap-1.5 overflow-hidden whitespace-nowrap rounded-full border border-border bg-card px-2.5 text-xs text-muted-foreground">
            {t.round}
            <b className="font-display text-[13px] font-bold text-foreground">{gameState.round}</b>
            <span className="text-border">·</span>
            <span aria-hidden="true">
              {gameState.mode === "vengeance" ? "⚔️" : gameState.mode === "custom" ? "⚙️" : "🃏"}
            </span>
            <span className="hidden truncate sm:inline">
              {gameState.mode === "vengeance"
                ? t.modeVengeanceBadge
                : gameState.mode === "custom"
                ? t.modeCustomBadge
                : t.modeClassicBadge}
            </span>
            <span className="sr-only sm:hidden">
              {gameState.mode === "vengeance"
                ? t.modeVengeanceBadge
                : gameState.mode === "custom"
                ? t.modeCustomBadge
                : t.modeClassicBadge}
            </span>
          </span>
          <span className="flex-1" />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={t.moreMenu}
                className="grid h-[34px] w-[34px] place-items-center rounded-[10px] border border-border bg-card text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem onSelect={handleCopyInviteLink} className="gap-2">
                <Copy className="h-4 w-4" />
                {t.invite}
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={(e) => {
                  e.preventDefault();
                  setVolumeState((prev) => (prev === "full" ? "low" : prev === "low" ? "muted" : "full"));
                }}
                className="gap-2"
              >
                {volumeState === "full" ? (
                  <Volume2 className="h-4 w-4" />
                ) : volumeState === "low" ? (
                  <Volume1 className="h-4 w-4" />
                ) : (
                  <VolumeX className="h-4 w-4" />
                )}
                {volumeState === "full" ? t.sound : volumeState === "low" ? t.volumeLow : t.muted}
              </DropdownMenuItem>
              {isHost && gameState.status === "playing" && gameState.players.length > 2 && (
                <DropdownMenuItem onSelect={() => setShowManagePlayers(true)} className="gap-2">
                  <Users className="h-4 w-4" />
                  {t.managePlayers}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onSelect={() => setShowRules(true)} className="gap-2">
                <BookOpen className="h-4 w-4" />
                {t.rules}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={toggleLanguage} className="gap-2">
                <span className="w-4 text-center text-base leading-none">{language === "en" ? "🇦🇷" : "🇺🇸"}</span>
                {language === "en" ? "Español" : "English"}
              </DropdownMenuItem>
              {gameState.status !== "finished" && (
                <DropdownMenuItem onSelect={() => setShowLeave(true)} className="gap-2 text-danger focus:text-danger">
                  <LogOut className="h-4 w-4" />
                  {t.leaveGameMenu}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {gameState.status === "waiting" ? (
          <WaitingRoom gameState={gameState} socket={socket} onLeave={() => setShowLeave(true)} />
        ) : (
          <>
        {/* Whose turn is it */}
        {currentPlayer && (
          <div
            className={cn(
              "flex items-center gap-3 rounded-[14px] border px-3 py-2.5",
              isCurrentPlayer
                ? "border-primary/60 bg-gradient-to-r from-primary/25 to-primary/5"
                : "border-border bg-card"
            )}
            role="status"
            aria-live="polite"
          >
            <PlayerAvatar name={currentPlayer.name} ring />
            <div className="min-w-0">
              <div className="break-words font-display text-[17px] font-extrabold leading-tight">
                {isCurrentPlayer ? t.turnYours : t.turnOf(currentPlayer.name)}
              </div>
              <div className="truncate text-xs text-muted-foreground">
                {nextPlayer && nextPlayer.id !== currentPlayer.id
                  ? t.turnNext(nextPlayer.id === thisPlayer?.id ? t.playerYou : nextPlayer.name)
                  : t.deckLeft(gameState.deck.length)}
              </div>
            </div>
          </div>
        )}

        {/* Rivals */}
        {rivals.length > 0 && (
          <div className={cn("grid gap-2", rivals.length === 1 ? "grid-cols-1" : "grid-cols-2 sm:grid-cols-3")}>
            {rivals.map((player) => (
              <PlayerInfo
                key={player.id}
                player={player}
                currentPlayer={currentPlayer}
                variant="seat"
                isDisableCardsSelection
              />
            ))}
          </div>
        )}

        {/* My hand */}
        <PlayerInfo
          key={thisPlayer?.id}
          player={thisPlayer}
          currentPlayer={currentPlayer}
          variant="me"
          stopPoints={stopPoints}
          handleClickCard={handlePlayCard}
        />

        {gameState.flipCount > 1 && (
          <div className="flex justify-center">
            <span className="animate-pulse rounded-full border border-orange-500/50 bg-orange-500/15 px-4 py-1.5 text-sm font-bold text-orange-300">
              🎴 {t.forceDraw}: {gameState.flipCount - 1} {t.remaining}
            </span>
          </div>
        )}

        {/* Actions: fixed to the bottom, within thumb reach */}
        <div
          className="sticky bottom-0 z-20 -mx-3 flex gap-2.5 sm:mx-auto sm:w-full sm:max-w-md sm:px-0 bg-gradient-to-b from-transparent to-background to-30% px-3 pb-3 pt-3"
          style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom, 0px))" }}
        >
          <button
            type="button"
            onClick={handleStopDrawCard}
            disabled={blockStopButton()}
            className={cn(
              "flex h-[52px] flex-1 flex-col items-center justify-center rounded-[14px] border-[1.5px] border-border bg-transparent",
              "font-display text-base font-extrabold leading-none text-foreground transition-colors",
              "hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            )}
          >
            {t.stop}
            {stopPoints > 0 && (
              <small className="mt-1 font-sans text-[11px] font-medium text-gold">{t.stopLockIn(stopPoints)}</small>
            )}
          </button>
          <button
            type="button"
            onClick={handleDrawCard}
            disabled={!isCurrentPlayer || currentPlayer?.lastDrawnCard?.type === "special" || isLoading}
            className={cn(
              "flex h-[52px] flex-[1.5] flex-col items-center justify-center rounded-[14px] bg-primary text-primary-foreground",
              "font-display text-base font-extrabold leading-none shadow-[0_8px_22px_rgba(139,92,246,0.4)] transition-all",
              "hover:brightness-110 active:scale-[0.98]",
              "disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none disabled:hover:brightness-100",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            )}
          >
            {t.draw}
            <small className="mt-1 font-sans text-[11px] font-medium opacity-80">
              {isCurrentPlayer ? t.deckLeft(gameState.deck.length) : t.waitingTurn}
            </small>
          </button>
        </div>

          </>
        )}

        <LeaveGameDialog
          open={showLeave}
          onOpenChange={setShowLeave}
          gameState={gameState}
          socket={socket}
          onConfirm={handleLeaveGame}
        />

        {isHost && (
          <ManagePlayersDialog
            open={showManagePlayers}
            onOpenChange={setShowManagePlayers}
            gameState={gameState}
            socket={socket}
          />
        )}

        <audio
          ref={audioRef}
          onEnded={handleAudioEnd}
          src="/draw-card.mp3"
          crossOrigin="anonymous"
        />

        {/* Rules Modal */}
        {showRules && (
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-40 p-4"
            onClick={() => setShowRules(false)}
          >
            <div
              className="relative rounded-2xl p-6 max-w-sm w-full mx-4 animate-float-in max-h-[85vh] overflow-y-auto"
              style={{
                background: "hsl(var(--popover))",
                border: "1px solid hsl(var(--border))",
                boxShadow: "0 24px 60px rgba(0,0,0,0.55)",
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <button
                onClick={() => setShowRules(false)}
                className="sticky top-0 float-right ml-2 -mt-1 -mr-1 text-gray-500 hover:text-white transition-colors rounded-lg p-1 hover:bg-white/10"
                aria-label="Close"
              >
                ✕
              </button>
              <div className="text-center mb-5">
                <div className="text-3xl mb-2">📖</div>
                <h3 className="text-lg font-bold text-white">{t.rulesTitle}</h3>
              </div>

              <div className="space-y-4 text-xs text-gray-400">
                {/* Objective */}
                <div>
                  <p className="text-purple-300 font-semibold mb-1">{t.objective}</p>
                  <p>{t.objectiveText}</p>
                </div>

                {/* Turn structure */}
                <div>
                  <p className="text-purple-300 font-semibold mb-1">{t.yourTurn}</p>
                  <ul className="space-y-1 list-disc list-inside">
                    <li>{t.yourTurnItems[0] as string}</li>
                    <li>
                      {(t.yourTurnItems[1] as string[])[0]}
                      <span className="text-white font-medium">{(t.yourTurnItems[1] as string[])[1]}</span>
                      {(t.yourTurnItems[1] as string[])[2]}
                    </li>
                    <li>
                      {(t.yourTurnItems[2] as string[])[0]}
                      <span className="text-red-400 font-medium">{(t.yourTurnItems[2] as string[])[1]}</span>
                      {(t.yourTurnItems[2] as string[])[2]}
                    </li>
                  </ul>
                </div>

                {/* FLIP 7 */}
                <div>
                  <p className="text-purple-300 font-semibold mb-1">{t.flip7Title}</p>
                  <p>
                    {t.flip7Text[0]}
                    <span className="text-white font-medium">{t.flip7Text[1]}</span>
                    {t.flip7Text[2]}
                    <span className="text-yellow-300 font-medium">{t.flip7Text[3]}</span>
                    {t.flip7Text[4]}
                  </p>
                </div>

                {/* Card types */}
                <div>
                  <p className="text-purple-300 font-semibold mb-1">{t.cardTypes}</p>
                  <ul className="space-y-1">
                    {(t.cardTypeItems as string[][]).map((item, i) => (
                      <li key={i}>
                        <span className={i === 0 ? "text-white font-medium" : i === 1 ? "text-green-400 font-medium" : "text-yellow-300 font-medium"}>
                          {item[0]}
                        </span>
                        {item[1]}
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Special cards */}
                <div>
                  <p className="text-purple-300 font-semibold mb-1">{t.specialCards}</p>
                  <ul className="space-y-1">
                    {(t.specialCardItems as string[][]).map((item, i) => {
                      const colors = [
                        "text-cyan-400", "text-orange-400", "text-pink-400",
                        "text-red-400", "text-emerald-400", "text-violet-400",
                        "text-slate-400", "text-teal-400",
                      ];
                      return (
                        <li key={i}>
                          <span className={`${colors[i] ?? "text-purple-300"} font-medium`}>
                            {item[0]}
                          </span>
                          {item[1]}
                        </li>
                      );
                    })}
                  </ul>
                </div>

                {/* Vengeance cards */}
                <div>
                  <p className="text-amber-400 font-semibold mb-1">{t.vengeanceCards}</p>
                  <ul className="space-y-1">
                    {(t.vengeanceCardItems as string[][]).map((item, i) => (
                      <li key={i}>
                        <span className={i === 0 ? "text-yellow-300 font-medium" : "text-red-400 font-medium"}>
                          {item[0]}
                        </span>
                        {item[1]}
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Scoring */}
                <div>
                  <p className="text-purple-300 font-semibold mb-1">{t.scoringOrder}</p>
                  <ol className="space-y-0.5 list-decimal list-inside">
                    {(t.scoringItems as string[]).map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ol>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Special Card Victim Modal */}
        {selectedCard && (() => {
          const activePlayers = gameState.players.filter((p) => p.status !== "stop");
          const allActiveHaveSecondChance =
            selectedCard.value === "second chance" &&
            activePlayers.length > 0 &&
            activePlayers.every((p) => p.secondChance);

          const noValidSwapTargets =
            selectedCard.value === "swap" &&
            (activePlayers.filter((p) => p.id !== currentPlayer?.id && p.cards.length > 0).length === 0 ||
              (currentPlayer?.cards.filter((c) => c.value !== "swap").length ?? 0) === 0);

          const cardIcon: Record<string, string> = {
            freeze: "❄️", "flip three": "🎴", "second chance": "💖",
            "flip four": "🃏", "just one more": "➕", steal: "🫴", discard: "🗑️", swap: "🔄",
          };

          const closeModal = () => {
            setSelectedCard(null);
            setSelectedVictim(null);
            setSelectedVictimCard(null);
          };

          // Step 3 (Swap only): pick your own card to give up
          if (selectedCard.value === "swap" && selectedVictim && selectedVictimCard) {
            const ownCards = currentPlayer?.cards.filter((c) => c.value !== selectedCard.value) ?? [];
            return (
              <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-40">
                <div className="rounded-2xl p-6 max-w-sm w-full mx-4 animate-float-in"
                  style={{ background: "hsl(var(--popover))", border: "1px solid rgba(20,184,166,0.5)", boxShadow: "0 0 40px rgba(20,184,166,0.3)" }}>
                  <div className="text-center mb-4">
                    <div className="text-3xl mb-1">🔄</div>
                    <h3 className="text-lg font-bold text-white">{t.selectYourCard}</h3>
                    <p className="text-xs text-gray-400 mt-1">giving to {selectedVictim.name}</p>
                  </div>
                  {ownCards.length === 0 ? (
                    <div className="text-center space-y-3">
                      <p className="text-sm text-gray-400">{t.noCardsAvailable}</p>
                      <Button
                        onClick={() => emitPlayCard(selectedVictim, selectedCard)}
                        className="w-full font-semibold rounded-xl bg-teal-700/50 hover:bg-teal-600/60 border border-teal-500/60"
                      >
                        {t.skipCard}
                      </Button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap justify-center gap-2 mt-2">
                      {ownCards.map((c, i) => (
                        <PlayingCard
                          key={i}
                          card={c}
                          className="w-12 h-20"
                          onClick={() => emitPlayCard(selectedVictim, selectedCard, selectedVictimCard, c)}
                        />
                      ))}
                    </div>
                  )}
                  <button onClick={closeModal} className="mt-4 w-full text-sm text-gray-500 hover:text-gray-300 transition-colors">{t.cancel}</button>
                </div>
              </div>
            );
          }

          // Step 2 (Steal/Discard/Swap): pick a card from victim's hand
          if (selectedVictim && ["steal", "discard", "swap"].includes(selectedCard.value)) {
            const victimCards = selectedVictim.cards;
            const label = selectedCard.value === "steal"
              ? t.selectCardToTake
              : selectedCard.value === "discard"
              ? t.selectCardToDiscard
              : t.selectVictimCard;
            return (
              <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-40">
                <div className="rounded-2xl p-6 max-w-sm w-full mx-4 animate-float-in"
                  style={{ background: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", boxShadow: "0 24px 60px rgba(0,0,0,0.55)" }}>
                  <div className="text-center mb-4">
                    <div className="text-3xl mb-1">{cardIcon[selectedCard.value]}</div>
                    <h3 className="text-lg font-bold text-white">{label} <span className="text-purple-300">{selectedVictim.name}</span></h3>
                  </div>
                  {victimCards.length === 0 ? (
                    <div className="text-center space-y-3">
                      <p className="text-sm text-gray-400">{t.noCardsAvailable}</p>
                      {selectedCard.value === "swap" && (
                        <Button
                          onClick={() => emitPlayCard(selectedVictim, selectedCard)}
                          className="w-full font-semibold rounded-xl bg-teal-700/50 hover:bg-teal-600/60 border border-teal-500/60"
                        >
                          {t.skipCard}
                        </Button>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-wrap justify-center gap-2 mt-2">
                      {victimCards.map((c, i) => (
                        <PlayingCard
                          key={i}
                          card={c}
                          className="w-12 h-20"
                          onClick={() => {
                            if (selectedCard.value === "swap") {
                              setSelectedVictimCard(c);
                            } else {
                              emitPlayCard(selectedVictim, selectedCard, c);
                            }
                          }}
                        />
                      ))}
                    </div>
                  )}
                  <button onClick={closeModal} className="mt-4 w-full text-sm text-gray-500 hover:text-gray-300 transition-colors">{t.cancel}</button>
                </div>
              </div>
            );
          }

          // Step 1: select victim player
          return (
            <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-40">
              <div
                className="rounded-2xl p-6 max-w-sm w-full mx-4 animate-float-in"
                style={{
                  background: "hsl(var(--popover))",
                  border: "1px solid hsl(var(--border))",
                  boxShadow: "0 24px 60px rgba(0,0,0,0.55)",
                }}
              >
                <div className="text-center mb-5">
                  <div className="text-3xl mb-2">{cardIcon[selectedCard.value] ?? "🃏"}</div>
                  <h3 className="text-lg font-bold text-white">
                    {allActiveHaveSecondChance ? (
                      <span className="text-pink-300">{t.secondChanceTitle}</span>
                    ) : noValidSwapTargets ? (
                      <span className="text-teal-300">🔄 Swap</span>
                    ) : (
                      <>
                        {t.selectTarget}{" "}
                        <span className="text-purple-300 capitalize">{selectedCard.value}</span>
                      </>
                    )}
                  </h3>
                </div>

                {allActiveHaveSecondChance ? (
                  <div className="text-center space-y-4">
                    <p className="text-sm text-pink-200/80 bg-pink-900/30 border border-pink-500/30 rounded-xl px-4 py-3">
                      {t.allHaveSecondChance}
                    </p>
                    <Button
                      onClick={() => {
                        const anyActive = gameState.players.find((p) => p.status !== "stop")!;
                        selectSpecialCardVictim(anyActive, selectedCard);
                      }}
                      className={cn(
                        "w-full font-semibold rounded-xl transition-all duration-200",
                        "bg-pink-700/50 hover:bg-pink-600/60 border border-pink-500/60",
                        "hover:scale-105 hover:shadow-[0_0_15px_rgba(236,72,153,0.4)]"
                      )}
                    >
                      {t.discardCard}
                    </Button>
                  </div>
                ) : noValidSwapTargets ? (
                  <div className="text-center space-y-4">
                    <p className="text-sm text-teal-200/80 bg-teal-900/30 border border-teal-500/30 rounded-xl px-4 py-3">
                      {t.noValidSwapTargets}
                    </p>
                    <Button
                      onClick={() => {
                        const anyActive = gameState.players.find((p) => p.status !== "stop")!;
                        emitPlayCard(anyActive, selectedCard);
                      }}
                      className={cn(
                        "w-full font-semibold rounded-xl transition-all duration-200",
                        "bg-teal-700/50 hover:bg-teal-600/60 border border-teal-500/60",
                        "hover:scale-105 hover:shadow-[0_0_15px_rgba(20,184,166,0.4)]"
                      )}
                    >
                      {t.skipCard}
                    </Button>
                  </div>
                ) : (
                  <div className="flex flex-wrap justify-center gap-2">
                    {gameState.players.map((player) => (
                      <Button
                        disabled={!!isDisablePlayerButtonSelection(player, selectedCard)}
                        key={player.id}
                        onClick={() => selectSpecialCardVictim(player, selectedCard)}
                        className={cn(
                          "font-semibold rounded-xl transition-all duration-200",
                          "bg-purple-600/40 hover:bg-purple-500/60 border border-purple-500/50",
                          "hover:scale-105 hover:shadow-[0_0_15px_rgba(168,85,247,0.4)]",
                          "disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:scale-100"
                        )}
                      >
                        {player.name}
                      </Button>
                    ))}
                  </div>
                )}

                <button
                  onClick={closeModal}
                  className="mt-4 w-full text-sm text-gray-500 hover:text-gray-300 transition-colors"
                >
                  {t.cancel}
                </button>
              </div>
            </div>
          );
        })()}

        {/* Win / Score Screen */}
        {isGameFinished && (
          <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-40">
            {/* Confetti particles */}
            <div className="absolute inset-0 pointer-events-none overflow-hidden">
              {["bg-yellow-400", "bg-purple-400", "bg-pink-400", "bg-cyan-400", "bg-green-400"].map((color, i) =>
                Array.from({ length: 6 }).map((_, j) => (
                  <div
                    key={`${i}-${j}`}
                    className={cn(
                      "absolute w-2 h-2 rounded-sm animate-confetti-fall",
                      color
                    )}
                    style={{
                      left: `${(i * 20 + j * 3) % 100}%`,
                      top: "-10px",
                      animationDelay: `${(i * 0.2 + j * 0.15)}s`,
                      animationDuration: `${1.2 + (i + j) * 0.1}s`,
                    }}
                  />
                ))
              )}
            </div>

            <div
              className="relative rounded-3xl px-8 py-6 max-w-md w-full mx-4 animate-float-in"
              style={{
                background: "rgba(10,10,20,0.98)",
                border: "1px solid hsl(var(--border))",
                boxShadow: "0 24px 60px rgba(0,0,0,0.55)",
              }}
            >
              <div className="text-center mb-6">
                <div className="text-5xl mb-2">🏆</div>
                <h2
                  className="text-4xl font-black"
                  style={{
                    background: "linear-gradient(135deg, #c4b5fd, #8b5cf6, #fbbf24)",
                    WebkitBackgroundClip: "text",
                    WebkitTextFillColor: "transparent",
                  }}
                >
                  {t.gameOver}
                </h2>
                <p className="text-gray-400 text-sm mt-1">{t.finalStandings}</p>
              </div>

              <div className="flex flex-col gap-2 mb-6">
                {sortedScoreboard.map((player, index) => (
                  <div
                    key={player.id}
                    className={cn(
                      "flex items-center justify-between rounded-xl px-4 py-3",
                      index === 0
                        ? "bg-yellow-500/20 border border-yellow-500/40"
                        : index === 1
                        ? "bg-gray-500/20 border border-gray-500/30"
                        : index === 2
                        ? "bg-amber-700/20 border border-amber-700/30"
                        : "bg-white/5 border border-white/10"
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="text-xl">
                        {index < 3 ? rankEmojis[index] : `#${index + 1}`}
                      </span>
                      <span className={cn(
                        "min-w-0 break-words font-bold text-base",
                        index < 3 ? rankColors[index] : "text-gray-300"
                      )}>
                        {player.name}
                      </span>
                    </div>
                    <span className={cn(
                      "ml-3 flex-none whitespace-nowrap font-display font-extrabold text-xl tabular-nums",
                      index === 0 ? "text-yellow-300" : "text-gray-400"
                    )}>
                      {player.score}
                      <span className="text-xs font-medium text-gray-600 ml-1">{t.pts}</span>
                    </span>
                  </div>
                ))}
              </div>

              <Button
                onClick={handleRestartGame}
                className={cn(
                  "w-full h-12 text-base font-bold rounded-xl transition-all duration-200",
                  "bg-primary text-primary-foreground hover:brightness-110",
                  "shadow-[0_8px_22px_rgba(139,92,246,0.35)]"
                )}
              >
                {t.playAgain}
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Invite Link Copied Modal */}
      <Dialog open={showCopiedModal} onOpenChange={setShowCopiedModal}>
        <DialogContent className="sm:max-w-sm bg-gray-900 border border-purple-500/40 text-white">
          <DialogHeader className="items-center text-center">
            <div className="text-4xl mb-2">🔗</div>
            <DialogTitle className="text-white text-xl font-bold">
              {t.inviteCopiedTitle}
            </DialogTitle>
            <DialogDescription className="text-gray-300 text-sm text-center">
              {t.inviteCopied}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="sm:justify-center">
            <Button
              onClick={() => setShowCopiedModal(false)}
              className="bg-purple-600 hover:bg-purple-500 text-white font-semibold px-8"
            >
              {t.close}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
