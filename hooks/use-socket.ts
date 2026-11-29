"use client";

import { useEffect, useRef, useState } from "react";
import { io, Socket } from "socket.io-client";
import { GameState, GameCustomConfig } from "@/lib/types";
import { toast } from "sonner";
import { useLanguage } from "@/components/language-provider";

export function useSocket() {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [isCreatingRoom, setIsCreatingRoom] = useState(false);
  const [kicked, setKicked] = useState(false);
  const { t } = useLanguage();
  const tRef = useRef(t);
  tRef.current = t;
  // Stable identity for this player. If the socket drops and reconnects (new socket.id),
  // it is used to take the same seat back in the room.
  const tokenRef = useRef<string>("");
  const gameIdRef = useRef<string | null>(null);
  if (!tokenRef.current) {
    tokenRef.current =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : Math.random().toString(36).slice(2) + Date.now().toString(36);
  }

  const SOCKET_URL =
    process.env.NEXT_PUBLIC_SOCKET_URL || "http://localhost:3001";

  useEffect(() => {
    const newSocket = io(SOCKET_URL);
    setSocket(newSocket);

    // Fires on the first connection and on every automatic reconnection.
    newSocket.on("connect", () => {
      if (gameIdRef.current) {
        newSocket.emit("rejoinGame", { gameId: gameIdRef.current, token: tokenRef.current });
      }
    });

    newSocket.on("gameCreated", ({ gameState }) => {
      gameIdRef.current = gameState.id;
      setGameState(gameState);
      setIsCreatingRoom(false);
      toast.success(`Game created! Share code: ${gameState.id}`);
    });

    newSocket.on("playerJoined", ({ gameState }) => {
      setGameState(gameState);
      toast.success("New player joined!");
    });

    newSocket.on("gameStarted", ({ gameState }) => {
      setGameState(gameState);
      toast.success("Game started!");
    });

    newSocket.on("gameStateUpdated", ({ gameState }) => {
      gameIdRef.current = gameState.id;
      setGameState(gameState);
    });

    newSocket.on("playerRemoved", ({ name }: { name: string }) => {
      toast(tRef.current.playerRemoved(name));
    });

    // The host removed this player: leave the game and go back to the start screen.
    newSocket.on("kicked", () => {
      gameIdRef.current = null;
      setGameState(null);
      setKicked(true);
      toast.error(tRef.current.youWereRemoved);
    });

    newSocket.on("gameOver", ({ winner }) => {
      toast.success(`Game Over! ${winner.name} wins!`);
    });

    newSocket.on("error", (message) => {
      toast.error(message);
    });

    return () => {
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

  return {
    socket,
    gameState,
    isCreatingRoom,
    kicked,
    clearKicked: () => setKicked(false),
    createGame,
    joinGame,
    startGame,
  };
}
