"use client";

import { Socket } from "socket.io-client";
import { GameState } from "@/lib/types";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useLanguage } from "@/components/language-provider";

interface LeaveGameDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  gameState: GameState;
  socket: Socket;
  onConfirm: () => void;
}

/** Confirmation before giving up the seat; explains what will happen in each case. */
export function LeaveGameDialog({ open, onOpenChange, gameState, socket, onConfirm }: LeaveGameDialogProps) {
  const { t } = useLanguage();
  const waiting = gameState.status === "waiting";
  const isHost = gameState.players[0]?.id === socket.id;
  const nextHost = gameState.players[1];
  const endsGame = !waiting && gameState.players.length <= 2;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="border-border bg-popover text-foreground sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="font-display text-xl font-extrabold">{t.leaveDialogTitle}</DialogTitle>
          <DialogDescription asChild>
            <div className="flex flex-col gap-1.5 text-left text-muted-foreground">
              <p>{waiting ? t.leaveDialogWaiting : t.leaveDialogPlaying}</p>
              {endsGame && <p className="text-foreground">{t.leaveDialogTwoPlayers}</p>}
              {isHost && nextHost && <p>{t.leaveDialogHost(nextHost.name)}</p>}
            </div>
          </DialogDescription>
        </DialogHeader>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="h-11 flex-1 rounded-xl border border-border text-sm font-medium transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {t.cancel}
          </button>
          <button
            type="button"
            onClick={() => {
              onOpenChange(false);
              onConfirm();
            }}
            className="h-11 flex-1 rounded-xl bg-danger text-sm font-bold text-white transition-colors hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {t.leaveConfirmBtn}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
