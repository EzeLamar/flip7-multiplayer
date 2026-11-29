import dotenv from "dotenv";
dotenv.config();
import { Server } from "socket.io";
import { createServer } from "http";
import { GameState, Card, Player, GameCustomConfig } from "@/lib/types";
import {
  generateDeck,
  handleDrawNumberCard,
  handleDrawSpecialCard,
  handlePlaySpecialCard,
  handleScoreCards,
  getNextPlayerIndex,
  reshuffleDeck,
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
      socket.emit("error", "Game not found");
      return;
    }
    player.id = socket.id;
    socket.join(gameId);
    io.to(gameId).emit("gameStateUpdated", { gameState: game });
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

    const removed = game.players[index];
    const wasCurrent = index === game.currentPlayer;

    // Drop the player's token so they cannot rejoin, and take them out of the room.
    const byToken = playerTokens.get(gameId);
    byToken?.forEach((player, token) => {
      if (player === removed) byToken.delete(token);
    });
    const removedSocket = io.sockets.sockets.get(removed.id);
    removedSocket?.emit("kicked");
    removedSocket?.leave(gameId);

    // Their cards go to the discard pile so the deck stays consistent.
    game.discardPile.push(...removed.cards);
    game.players.splice(index, 1);

    if (game.status !== "waiting") {
      if (index < game.currentPlayer) {
        game.currentPlayer -= 1;
      } else if (wasCurrent) {
        // Hand the turn to whoever would have been next after the removed player.
        game.flipCount = 1;
        // Position so that stepping once in the play direction lands on that player.
        const total = game.players.length;
        game.currentPlayer = game.direction === 1 ? (index - 1 + total) % total : index % total;
        game.currentPlayer = getNextPlayerIndex(game);
      }
    }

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

    currentPlayer.cards.pop();

    const specialResult: SpecialCardCheckResult = handlePlaySpecialCard(game, victimId, playedCard, targetCard, sourceCard);
    currentPlayer.lastDrawnCard = null;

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

    const scoreBeforeDraw = currentPlayer.score;
    switch (newCard.type) {
      case "number":
        callbackResponse.status = handleDrawNumberCard(
          game,
          currentPlayer,
          newCard
        );
        if (callbackResponse.status === "flip7") {
          game.lastEvent = { type: "flip7", targetName: currentPlayer.name, pointsAdded: currentPlayer.score - scoreBeforeDraw };
          // End the round immediately for all still-active players
          game.players.forEach((player) => {
            if (player.status === "dealing") {
              player.score += handleScoreCards(player.cards);
              player.status = "stop";
              player.secondChance = false;
              player.pendingJustOneMore = false;
            }
          });
          if (game.players.some((p) => p.score >= MAX_SCORE)) {
            game.status = "finished";
          }
          game.currentPlayer = getNextPlayerIndex(game);
        } else if (callbackResponse.status === "unlucky7") {
          game.lastEvent = { type: "unlucky-seven", targetName: currentPlayer.name };
          // Unlucky 7 clears number cards; card itself was already added in handleDrawNumberCard
          // Pass turn normally
          if (game.flipCount > 1) {
            game.flipCount -= 1;
            if (game.flipCount === 1) {
              // Check pendingJustOneMore after forced draw completes
              if (currentPlayer.pendingJustOneMore) {
                currentPlayer.pendingJustOneMore = false;
                currentPlayer.score += handleScoreCards(currentPlayer.cards);
                currentPlayer.status = "stop";
                if (currentPlayer.score >= MAX_SCORE) game.status = "finished";
              }
              game.currentPlayer = getNextPlayerIndex(game);
            }
          } else {
            game.currentPlayer = getNextPlayerIndex(game);
          }
        } else if (callbackResponse.status === "duplicates") {
          currentPlayer.pendingJustOneMore = false;
          game.lastEvent = { type: "bust", targetName: currentPlayer.name };
          // Player busted: pass turn
          game.currentPlayer = getNextPlayerIndex(game);
        } else if (game.flipCount > 1) {
          // Inside a Flip Three/Four/JustOneMore sequence: decrement counter
          game.flipCount -= 1;
          if (game.flipCount === 1) {
            // Forced draw sequence complete — check if Just One More auto-stop applies
            if (currentPlayer.pendingJustOneMore) {
              currentPlayer.pendingJustOneMore = false;
              currentPlayer.score += handleScoreCards(currentPlayer.cards);
              currentPlayer.status = "stop";
              if (currentPlayer.score >= MAX_SCORE) game.status = "finished";
            }
            game.currentPlayer = getNextPlayerIndex(game);
          }
        } else {
          // Normal draw (including useSecondChance): one card per turn, pass turn
          game.currentPlayer = getNextPlayerIndex(game);
        }
        break;
      case "modifier":
        if (game.flipCount > 1) {
          game.flipCount -= 1;
          if (game.flipCount === 1) {
            if (currentPlayer.pendingJustOneMore) {
              currentPlayer.pendingJustOneMore = false;
              currentPlayer.score += handleScoreCards(currentPlayer.cards);
              currentPlayer.status = "stop";
              if (currentPlayer.score >= MAX_SCORE) game.status = "finished";
            }
            game.currentPlayer = getNextPlayerIndex(game);
          }
        } else {
          // Normal draw: one card per turn, pass turn
          game.currentPlayer = getNextPlayerIndex(game);
        }
        break;
      case "special":
        handleDrawSpecialCard(currentPlayer, newCard);
        if (game.flipCount > 1) {
          game.flipCount -= 1;
          if (game.flipCount === 1) {
            if (currentPlayer.pendingJustOneMore) {
              currentPlayer.pendingJustOneMore = false;
              currentPlayer.score += handleScoreCards(currentPlayer.cards);
              currentPlayer.status = "stop";
              if (currentPlayer.score >= MAX_SCORE) game.status = "finished";
            }
            game.currentPlayer = getNextPlayerIndex(game);
          }
        }
        callbackResponse.status = "special";
        break;
      default:
        break;
    }

    currentPlayer.cards.push(newCard);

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
