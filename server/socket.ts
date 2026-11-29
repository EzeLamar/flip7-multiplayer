import dotenv from "dotenv";
dotenv.config();
import { Server } from "socket.io";
import { createServer } from "http";
import { GameState, Card, Player, GameCustomConfig } from "@/lib/types";
import {
  generateDeck,
  handlePlaySpecialCard,
  handleScoreCards,
  getNextPlayerIndex,
  reshuffleDeck,
  resolveDrawnCard,
  removePlayerFromGame,
  completeJustOneMoreAfterPlay,
  SpecialCardCheckResult,
} from "./game-logic";

const NEXT_URL = process.env.NEXT_PUBLIC_SOCKET_URL || "http://localhost:3000";
const PORT = process.env.BACKEND_PORT ?? "3001";
const MAX_SCORE = 200;

const httpServer = createServer((req, res) => {
  res.writeHead(200, { "Content-Type": "text/html" });
  res.end("<h1>Socket.IO server for Flip7</h1>");
});
const io = new Server(httpServer, {
  cors: {
    origin: "*", //Enable CORS for Testing
    methods: ["GET", "POST"],
  },
});

const games = new Map<string, GameState>();

// Secret per-player tokens, kept server-side only (never sent in gameState).
// They let a player whose socket dropped (e.g. a phone app suspended while sharing
// the invite link) come back with a new socket.id and keep their seat.
const playerTokens = new Map<string, Map<string, Player>>();

function registerToken(gameId: string, token: unknown, player: Player) {
  if (typeof token !== "string" || token.length === 0 || token.length > 100) return;
  let byToken = playerTokens.get(gameId);
  if (!byToken) {
    byToken = new Map();
    playerTokens.set(gameId, byToken);
  }
  byToken.set(token, player);
}

function checkGameOver(io: Server, gameId: string, game: GameState) {
  if (
    game.status === "finished" &&
    game.players.every((p) => p.status === "stop")
  ) {
    const winner = game.players.reduce((best, p) =>
      p.score > best.score ? p : best
    );
    io.to(gameId).emit("gameOver", { winner });
  }
}

function deleteGame(gameId: string) {
  games.delete(gameId);
  playerTokens.delete(gameId);
}

/** A finished game nobody is looking at any more can be dropped. */
function deleteIfAbandoned(gameId: string) {
  const game = games.get(gameId);
  if (game && game.status === "finished" && !io.sockets.adapter.rooms.get(gameId)?.size) {
    deleteGame(gameId);
  }
}

/**
 * Takes a player out of a game and fixes the turn: their cards go to the discard pile, their
 * token is dropped so they cannot rejoin, and the turn moves on if it was theirs. Works for any
 * seat, including the host (the next player in the list becomes host). The caller emits events.
 */
function detachPlayer(gameId: string, game: GameState, index: number): Player {
  const removed = removePlayerFromGame(game, index);

  // Drop the player's token so they cannot rejoin.
  const byToken = playerTokens.get(gameId);
  byToken?.forEach((player, token) => {
    if (player === removed) byToken.delete(token);
  });
  return removed;
}

io.on("connection", (socket) => {
  console.log("Client connected:", socket.id);

  socket.on("createGame", ({ playerName, mode, customConfig, token }: {
    playerName: string;
    mode: "classic" | "vengeance" | "custom";
    customConfig?: GameCustomConfig;
    token?: string;
  }) => {
    const gameId = Math.random().toString(36).substring(2, 8);
    const player: Player = {
      id: socket.id,
      name: playerName,
      cards: [],
      lastDrawnCard: null,
      status: "start",
      secondChance: false,
      score: 0,
    };

    const resolvedMode = mode ?? "classic";
    const gameState: GameState = {
      id: gameId,
      mode: resolvedMode,
      customConfig: resolvedMode === "custom" ? customConfig : undefined,
      players: [player],
      currentPlayer: 0,
      deck: generateDeck(resolvedMode, customConfig),
      discardPile: [],
      direction: 1,
      status: "waiting",
      flipCount: 1,
      round: 1,
      lastEvent: null,
    };

    games.set(gameId, gameState);
    registerToken(gameId, token, player);
    socket.join(gameId);
    socket.emit("gameCreated", { gameId, gameState });
  });

  socket.on("joinGame", ({ gameId, playerName, token }) => {
    const game = games.get(gameId);
    if (!game) {
      socket.emit("error", "Game not found");
      return;
    }

    if (game.status !== "waiting") {
      socket.emit("error", "Game already started");
      return;
    }

    const player: Player = {
      id: socket.id,
      name: playerName,
      cards: [],
      lastDrawnCard: null,
      status: "start",
      secondChance: false,
      score: 0,
    };

    game.players.push(player);
    registerToken(gameId, token, player);
    socket.join(gameId);
    // io.to(gameId).emit("playerJoined", { gameState: game });

    // if (game.players.length >= 2) {
    //   game.status = "ready";
    //   io.to(gameId).emit("gameReady", { gameState: game });
    // }

    // Update the gameState object to include the new player's information
    const updatedGameState = {
      ...game,
      players: game.players,
    };

    io.to(gameId).emit("gameStateUpdated", { gameState: updatedGameState });
  });

  // A player whose socket dropped and reconnected re-binds its seat to the new socket id.
  socket.on("rejoinGame", ({ gameId, token }: { gameId: string; token: string }) => {
    const game = games.get(gameId);
    const player = playerTokens.get(gameId)?.get(token);
    if (!game || !player || !game.players.includes(player)) {
      // The room is gone (server restarted, cleaned up) or the player was removed.
      socket.emit("rejoinFailed");
      return;
    }
    player.id = socket.id;
    socket.join(gameId);
    io.to(gameId).emit("gameStateUpdated", { gameState: game });
  });

  // A player deliberately leaves the room's channel (e.g. "play again" after the game ended).
  socket.on("leaveGame", (gameId: string) => {
    socket.leave(gameId);
    deleteIfAbandoned(gameId);
  });

  // A player gives up their seat (waiting room or mid-game). The host can leave too: the next
  // player in the list becomes host. With fewer than 2 players left the running game ends.
  socket.on("quitGame", (gameId: string) => {
    const game = games.get(gameId);
    const index = game ? game.players.findIndex((p) => p.id === socket.id) : -1;
    if (!game || index === -1) {
      socket.leave(gameId);
      return;
    }
    // Nothing to give up once the game is over: just stop watching it.
    if (game.status === "finished") {
      socket.leave(gameId);
      deleteIfAbandoned(gameId);
      return;
    }

    const removed = detachPlayer(gameId, game, index);
    socket.leave(gameId);

    if (game.players.length === 0) {
      deleteGame(gameId);
      return;
    }

    let gameEnded = false;
    if (game.status === "playing" && game.players.length < 2) {
      // Not enough players to keep going: end the game and show the final standings.
      gameEnded = true;
      game.status = "finished";
      game.flipCount = 1;
      game.players.forEach((p) => {
        p.status = "stop";
        p.pendingJustOneMore = false;
      });
    }

    io.to(gameId).emit("playerLeft", { name: removed.name, gameEnded });
    io.to(gameId).emit("gameStateUpdated", { gameState: game });
    checkGameOver(io, gameId, game);
  });

  // Host-only: remove a player from the room (waiting room or mid-game).
  socket.on("kickPlayer", ({ gameId, playerId }: { gameId: string; playerId: string }) => {
    const game = games.get(gameId);
    if (!game) return;

    if (game.players[0]?.id !== socket.id) {
      socket.emit("error", "Only the host can remove players");
      return;
    }
    if (game.status === "finished") return;

    const index = game.players.findIndex((p) => p.id === playerId);
    if (index === -1) return;
    if (index === 0) {
      socket.emit("error", "The host cannot be removed");
      return;
    }
    if (game.status !== "waiting" && game.players.length <= 2) {
      socket.emit("error", "At least 2 players must remain in the game");
      return;
    }

    const removed = detachPlayer(gameId, game, index);
    const removedSocket = io.sockets.sockets.get(removed.id);
    removedSocket?.emit("kicked");
    removedSocket?.leave(gameId);

    io.to(gameId).emit("playerRemoved", { name: removed.name });
    io.to(gameId).emit("gameStateUpdated", { gameState: game });
    checkGameOver(io, gameId, game);
  });

  socket.on("startGame", (gameId: string) => {
    const game = games.get(gameId);
    if (!game) return;

    // Only the host (first player) can start, once, and needs at least 2 players.
    if (game.status !== "waiting") return;
    if (game.players[0]?.id !== socket.id) {
      socket.emit("error", "Only the host can start the game");
      return;
    }
    if (game.players.length < 2) {
      socket.emit("error", "At least 2 players are needed to start");
      return;
    }

    game.status = "playing";
    game.discardPile = [game.deck.pop()!];
    io.to(gameId).emit("gameStarted", { gameState: game });
  });

  socket.on("playCard", ({ gameId, victimId, playedCard, targetCard, sourceCard }) => {
    const game = games.get(gameId);
    if (!game) return;

    if (game.status === "waiting") return;

    const currentPlayer = game.players[game.currentPlayer];
    if (currentPlayer.id !== socket.id) return;

    const victim = game.players.find((p) => p.id === victimId);
    const freezePointsAdded =
      playedCard.value === "freeze" && victim
        ? handleScoreCards(victim.cards)
        : undefined;

    const pendingJustOneMoreBefore = !!currentPlayer.pendingJustOneMore;
    const flipCountBefore = game.flipCount;

    currentPlayer.cards.pop();

    const specialResult: SpecialCardCheckResult = handlePlaySpecialCard(game, victimId, playedCard, targetCard, sourceCard);
    currentPlayer.lastDrawnCard = null;
    completeJustOneMoreAfterPlay(game, currentPlayer, victimId, pendingJustOneMoreBefore, flipCountBefore);

    if (playedCard.value === "freeze") {
      game.lastEvent = { type: "freeze", targetName: victim?.name, sourceName: currentPlayer.name, pointsAdded: freezePointsAdded };
    } else if (playedCard.value === "flip three") {
      game.lastEvent = { type: "flip-three", targetName: victim?.name, sourceName: currentPlayer.name };
    } else if (playedCard.value === "second chance") {
      game.lastEvent = { type: "second-chance", targetName: victim?.name, sourceName: currentPlayer.name };
    } else if (playedCard.value === "flip four") {
      game.lastEvent = { type: "flip-four", targetName: victim?.name, sourceName: currentPlayer.name };
    } else if (playedCard.value === "just one more") {
      game.lastEvent = { type: "just-one-more", targetName: victim?.name, sourceName: currentPlayer.name };
    } else if (playedCard.value === "steal") {
      if (specialResult.stealCheck === "flip7") {
        game.lastEvent = { type: "flip7", targetName: currentPlayer.name, sourceName: currentPlayer.name };
      } else if (specialResult.stealCheck === "duplicates") {
        game.lastEvent = { type: "bust", targetName: currentPlayer.name };
      } else {
        game.lastEvent = { type: "steal", targetName: victim?.name, sourceName: currentPlayer.name, stolenCard: targetCard?.value };
      }
    } else if (playedCard.value === "discard") {
      game.lastEvent = { type: "discard", targetName: victim?.name, sourceName: currentPlayer.name, stolenCard: targetCard?.value };
    } else if (playedCard.value === "swap") {
      const swapFlip7Player =
        specialResult.swapCurrentPlayerCheck === "flip7" ? currentPlayer
        : specialResult.swapVictimCheck === "flip7" ? victim
        : null;
      const swapBustPlayer =
        specialResult.swapCurrentPlayerCheck === "duplicates" ? currentPlayer
        : specialResult.swapVictimCheck === "duplicates" ? victim
        : null;
      if (swapFlip7Player) {
        game.lastEvent = { type: "flip7", targetName: swapFlip7Player.name, sourceName: currentPlayer.name };
      } else if (swapBustPlayer) {
        game.lastEvent = { type: "bust", targetName: swapBustPlayer.name };
      } else {
        game.lastEvent = { type: "swap", targetName: victim?.name, sourceName: currentPlayer.name };
      }
    }

    io.to(gameId).emit("gameStateUpdated", { gameState: game });
    checkGameOver(io, gameId, game);
  });

  socket.on("drawCard", (gameId: string, callback) => {
    const callbackResponse = { status: "dealing" };
    const game = games.get(gameId);
    if (!game || game.status === "waiting") {
      return;
    }

    const currentPlayer = game.players[game.currentPlayer];
    if (currentPlayer.id !== socket.id) {
      return;
    }

    if (currentPlayer.status === "stop") {
      return;
    }

    if (
      game.status === "finished" &&
      game.players.every((player) => player.status === "stop")
    ) {
      return;
    }

    if (currentPlayer.status === "start") {
      currentPlayer.status = "dealing";
      currentPlayer.cards = [];
    }

    if (game.deck.length === 0) {
      reshuffleDeck(game);
    }

    const newCard = game.deck.pop()!;
    currentPlayer.lastDrawnCard = newCard;

    callbackResponse.status = resolveDrawnCard(game, currentPlayer, newCard);

    io.to(gameId).emit("gameStateUpdated", { gameState: game });
    checkGameOver(io, gameId, game);

    callback(callbackResponse);
  });

  socket.on("stopDrawCard", (gameId: string) => {
    const game = games.get(gameId);
    if (!game || game.status === "waiting") return;

    const currentPlayer = game.players[game.currentPlayer];
    if (currentPlayer.id !== socket.id) return;

    const stopPointsAdded = handleScoreCards(currentPlayer.cards);
    currentPlayer.score = currentPlayer.score + stopPointsAdded;
    currentPlayer.status = "stop";

    if (currentPlayer.score >= MAX_SCORE) {
      game.status = "finished";
    }

    game.lastEvent = { type: "stop", targetName: currentPlayer.name, pointsAdded: stopPointsAdded };
    game.currentPlayer = getNextPlayerIndex(game);
    io.to(gameId).emit("gameStateUpdated", { gameState: game });
    checkGameOver(io, gameId, game);
  });

  socket.on("disconnect", () => {
    console.log("Client disconnected:", socket.id);
    // Handle player disconnection
  });
});

httpServer.listen(PORT, () => {
  console.log(`Socket.IO server running on port ${PORT}`);
});
