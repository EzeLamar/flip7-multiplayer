"use client";

import { useState } from "react";
import { Socket } from "socket.io-client";
import { GameState } from "@/lib/types";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PlayerAvatar } from "@/components/ui/gamerInfo";
import { useLanguage } from "@/components/language-provider";

interface ManagePlayersDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  gameState: GameState;
  socket: Socket;
}

/** Host-only list to remove players mid-game, with an inline confirmation step. */
export function ManagePlayersDialog({ open, onOpenChange, gameState, socket }: ManagePlayersDialogProps) {
  const { t } = useLanguage();
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const canRemove = gameState.players.length > 2;

  const close = (next: boolean) => {
    if (!next) setConfirmId(null);
    onOpenChange(next);
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="border-border bg-popover text-foreground sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="font-display text-xl font-extrabold">{t.managePlayers}</DialogTitle>
          <DialogDescription className="text-muted-foreground">{t.managePlayersHint}</DialogDescription>
        </DialogHeader>
        <ul className="flex flex-col gap-2">
          {gameState.players.map((player, index) => (
            <li key={player.id} className="rounded-xl bg-secondary/60 px-3 py-2">
              <div className="flex items-center gap-2.5">
                <PlayerAvatar name={player.name} />
                <span className="min-w-0 flex-1 break-words text-sm font-semibold">{player.name}</span>
                {index === 0 ? (
                  <span className="flex-none text-[11px] text-muted-foreground">{t.hostLabel}</span>
                ) : (
                  confirmId !== player.id && (
                    <button
                      type="button"
                      disabled={!canRemove}
                      onClick={() => setConfirmId(player.id)}
                      aria-label={t.removePlayer(player.name)}
                      className="flex-none rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-danger transition-colors hover:bg-danger/15 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {t.removeBtn}
                    </button>
                  )
                )}
              </div>
              {confirmId === player.id && (
                <div className="mt-2 flex flex-col gap-2 border-t border-border pt-2">
                  <p className="text-sm">{t.removeConfirm(player.name)}</p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmId(null)}
                      className="h-9 flex-1 rounded-lg border border-border text-sm font-medium transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {t.cancel}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        socket.emit("kickPlayer", { gameId: gameState.id, playerId: player.id });
                        setConfirmId(null);
                        if (gameState.players.length <= 3) onOpenChange(false);
                      }}
                      className="h-9 flex-1 rounded-lg bg-danger text-sm font-bold text-white transition-colors hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {t.removeBtn}
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
