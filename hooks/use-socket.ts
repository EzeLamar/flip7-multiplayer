"use client";

import { useEffect, useRef, useState } from "react";
import { io, Socket } from "socket.io-client";
import { GameState, GameCustomConfig } from "@/lib/types";
import { toast } from "sonner";
import { useLanguage } from "@/components/language-provider";

/**
 * Identity of this player in this browser tab. It lives in sessionStorage so a page refresh
 * (or the tab being restored) can take the same seat back in the same room. It is per tab,
 * so two tabs of the same browser can still play as two different players.
 */
const SESSION_KEY = "flip7-session";

interface StoredSession {
  token: string;
  gameId: string | null;
}

function newToken(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function loadSession(): StoredSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed?.token !== "string" || parsed.token.length === 0) return null;
    return { token: parsed.token, gameId: typeof parsed.gameId === "string" ? parsed.gameId : null };
  } catch {
    return null;
  }
}

function saveSession(session: StoredSession) {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // Storage can be unavailable (private mode, blocked): the game still works without it.
  }
}

/** Why the player is no longer in a game they were in. */
export type LeftReason = "kicked" | "lost" | null;

// How long to show "reconnecting" before falling back to the start screen. The session is kept,
// so if the server answers later (e.g. it was waking up) the player is still taken back.
const RESTORE_TIMEOUT_MS = 10000;

export function useSocket() {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [isCreatingRoom, setIsCreatingRoom] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [leftReason, setLeftReason] = useState<LeftReason>(null);
  const { t } = useLanguage();
  const tRef = useRef(t);
  tRef.current = t;
  // Stable identity for this player. If the socket drops and reconnects (new socket.id), or the
  // page is refreshed, it is used to take the same seat back in the room.
  const tokenRef = useRef<string>("");
  const gameIdRef = useRef<string | null>(null);

  const SOCKET_URL =
    process.env.NEXT_PUBLIC_SOCKET_URL || "http://localhost:3001";

  const setActiveGame = (gameId: string | null) => {
    gameIdRef.current = gameId;
    saveSession({ token: tokenRef.current, gameId });
  };

  useEffect(() => {
    // Restore the identity (and the room we were in) from before a refresh.
    const saved = loadSession();
    tokenRef.current = saved?.token ?? newToken();
    gameIdRef.current = saved?.gameId ?? null;
    if (!saved) saveSession({ token: tokenRef.current, gameId: null });

    let restoreTimer: ReturnType<typeof setTimeout> | undefined;
    if (gameIdRef.current) {
      setIsRestoring(true);
      restoreTimer = setTimeout(() => setIsRestoring(false), RESTORE_TIMEOUT_MS);
    }
    const doneRestoring = () => {
      if (restoreTimer) clearTimeout(restoreTimer);
      setIsRestoring(false);
    };

    const newSocket = io(SOCKET_URL);
    setSocket(newSocket);

    // Fires on the first connection and on every automatic reconnection.
    newSocket.on("connect", () => {
      if (gameIdRef.current) {
        newSocket.emit("rejoinGame", { gameId: gameIdRef.current, token: tokenRef.current });
      }
    });

    newSocket.on("gameCreated", ({ gameState }) => {
      setActiveGame(gameState.id);
      setGameState(gameState);
      setIsCreatingRoom(false);
    });

    newSocket.on("playerJoined", ({ gameState }) => {
      setGameState(gameState);
    });

    newSocket.on("gameStarted", ({ gameState }) => {
      setGameState(gameState);
      toast.success(tRef.current.toastGameStarted);
    });

    newSocket.on("gameStateUpdated", ({ gameState }) => {
      setActiveGame(gameState.id);
      setGameState(gameState);
      doneRestoring();
    });

    // The room we tried to take our seat back in no longer exists (server restarted, or the
    // host removed us): forget it and go back to the start screen.
    newSocket.on("rejoinFailed", () => {
      setActiveGame(null);
      setGameState(null);
      doneRestoring();
      setLeftReason("lost");
      toast.error(tRef.current.sessionLost);
    });

    newSocket.on("playerLeft", ({ name, gameEnded }: { name: string; gameEnded: boolean }) => {
      toast(gameEnded ? tRef.current.playerLeftGameEnded(name) : tRef.current.playerLeft(name));
    });

    newSocket.on("playerRemoved", ({ name }: { name: string }) => {
      toast(tRef.current.playerRemoved(name));
    });

    // The host removed this player: leave the game and go back to the start screen.
    newSocket.on("kicked", () => {
      setActiveGame(null);
      setGameState(null);
      setLeftReason("kicked");
      toast.error(tRef.current.youWereRemoved);
    });

    newSocket.on("gameOver", ({ winner }) => {
      toast.success(tRef.current.toastGameOver(winner.name));
    });

    newSocket.on("error", (message: string) => {
      const tt = tRef.current;
      // Server messages are in English; show them in the player's language when we know them.
      const known: Record<string, string> = {
        "Game not found": tt.errGameNotFound,
        "Game already started": tt.errGameStarted,
        "Only the host can start the game": tt.errHostOnlyStart,
        "At least 2 players are needed to start": tt.errNeedTwoToStart,
        "Only the host can remove players": tt.errHostOnlyRemove,
        "The host cannot be removed": tt.errHostNotRemovable,
        "At least 2 players must remain in the game": tt.errMinPlayers,
      };
      toast.error(known[message] ?? message);
    });

    return () => {
      if (restoreTimer) clearTimeout(restoreTimer);
      newSocket.close();
    };
  }, []);

  const createGame = (
    playerName: string,
    mode: "classic" | "vengeance" | "custom" = "classic",
    customConfig?: GameCustomConfig
  ) => {
    setIsCreatingRoom(true);
    socket?.emit("createGame", { playerName, mode, customConfig, token: tokenRef.current });
  };

  const joinGame = (gameId: string, playerName: string) => {
    socket?.emit("joinGame", { gameId, playerName, token: tokenRef.current });
  };

  const startGame = (gameId: string) => {
    socket?.emit("startGame", gameId);
  };

  /** Leave the room on purpose (e.g. "play again"): forget it so a refresh does not bring it back. */
  const leaveGame = () => {
    if (gameIdRef.current) socket?.emit("leaveGame", gameIdRef.current);
    setActiveGame(null);
    setGameState(null);
  };

  /** Give up the seat (waiting room or mid-game) and forget the room. */
  const quitGame = () => {
    if (gameIdRef.current) socket?.emit("quitGame", gameIdRef.current);
    setActiveGame(null);
    setGameState(null);
  };

  return {
    socket,
    gameState,
    isCreatingRoom,
    isRestoring,
    leftReason,
    clearLeftReason: () => setLeftReason(null),
    createGame,
    joinGame,
    startGame,
    leaveGame,
    quitGame,
  };
}
