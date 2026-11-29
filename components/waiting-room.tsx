"use client";

import { Socket } from "socket.io-client";
import { Copy, LogOut, X } from "lucide-react";
import { toast } from "sonner";
import { GameState } from "@/lib/types";
import { cn } from "@/lib/utils";
import { PlayerAvatar } from "@/components/ui/gamerInfo";
import { useLanguage } from "@/components/language-provider";

interface WaitingRoomProps {
  gameState: GameState;
  socket: Socket;
  onLeave: () => void;
}

export function WaitingRoom({ gameState, socket, onLeave }: WaitingRoomProps) {
  const { t } = useLanguage();
  const host = gameState.players[0];
  const isHost = host?.id === socket.id;
  const canStart = isHost && gameState.players.length >= 2;

  const copyInvite = () => {
    const url = `${window.location.origin}${window.location.pathname}?room=${gameState.id}`;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(url).then(
        () => toast.success(t.inviteCopied),
        () => toast.error(t.copyError + gameState.id)
      );
    } else {
      toast.error(t.copyError + gameState.id);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-sm flex-col gap-4 animate-float-in">
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4">
        <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          {t.roomCodeLabel}
        </span>
        <div className="flex gap-1.5" aria-label={gameState.id.toUpperCase()}>
          {gameState.id
            .toUpperCase()
            .split("")
            .map((char, i) => (
              <span
                key={i}
                aria-hidden="true"
                className="grid h-[50px] flex-1 place-items-center rounded-[10px] border border-border bg-secondary font-display text-2xl font-extrabold text-ok"
              >
                {char}
              </span>
            ))}
        </div>
        <button
          type="button"
          onClick={copyInvite}
          className="flex h-10 items-center justify-center gap-2 rounded-xl border border-border bg-secondary/60 text-sm font-medium text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Copy className="h-4 w-4" />
          {t.copyInviteBtn}
        </button>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          {t.playersTitle(gameState.players.length)}
        </span>
        <ul className="flex flex-col gap-1.5" aria-live="polite">
          {gameState.players.map((player, index) => (
            <li key={player.id} className="flex items-center gap-2.5 rounded-xl bg-secondary/60 px-2.5 py-2">
              <PlayerAvatar name={player.name} />
              <span className="min-w-0 flex-1 break-words text-sm font-semibold">
                {player.name}
                {player.id === socket.id && <span className="ml-1.5 text-xs font-normal text-muted-foreground">({t.playerYou})</span>}
              </span>
              {index === 0 && <span className="flex-none text-[11px] text-muted-foreground">{t.hostLabel}</span>}
              {isHost && index > 0 && (
                <button
                  type="button"
                  onClick={() => socket.emit("kickPlayer", { gameId: gameState.id, playerId: player.id })}
                  aria-label={t.removePlayer(player.name)}
                  title={t.removePlayer(player.name)}
                  className="grid h-9 w-9 flex-none place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-danger/20 hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </li>
          ))}
          <li className="rounded-xl border-[1.5px] border-dashed border-border px-2.5 py-2.5 text-center text-[13px] text-muted-foreground">
            {t.waitingMorePlayers}
          </li>
        </ul>
      </div>

      {isHost ? (
        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={() => socket.emit("startGame", gameState.id)}
            disabled={!canStart}
            className={cn(
              "flex h-[52px] w-full items-center justify-center rounded-[14px] bg-primary text-primary-foreground",
              "font-display text-base font-extrabold shadow-[0_8px_22px_rgba(139,92,246,0.4)] transition-all",
              "hover:brightness-110 active:scale-[0.98]",
              "disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none disabled:hover:brightness-100",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            )}
          >
            {t.startGameBtn}
          </button>
          <span className="text-xs text-muted-foreground">
            {canStart ? t.startReady(gameState.players.length) : t.startNeedTwo}
          </span>
        </div>
      ) : (
        <p className="text-center text-sm text-muted-foreground">{t.waitingForHost(host?.name ?? "")}</p>
      )}

      <button
        type="button"
        onClick={onLeave}
        className="mx-auto flex h-10 items-center gap-2 rounded-lg px-3 text-sm text-muted-foreground transition-colors hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <LogOut className="h-4 w-4" />
        {t.leaveRoomBtn}
      </button>
    </div>
  );
}
