import { describe, it, expect } from "vitest";
import { removePlayerFromGame } from "./game-logic";
import { Card, GameState, Player } from "@/lib/types";

const num = (value: string): Card => ({ value, type: "number" });

function makePlayer(id: string, overrides: Partial<Player> = {}): Player {
  return { id, name: id, cards: [], lastDrawnCard: null, status: "dealing", secondChance: false, score: 0, ...overrides };
}

function makeGame(players: Player[], currentPlayer: number, overrides: Partial<GameState> = {}): GameState {
  return {
    id: "g", mode: "classic", round: 1, players, currentPlayer, deck: [], discardPile: [],
    direction: 1, flipCount: 1, status: "playing", lastEvent: null, ...overrides,
  };
}

const ids = (g: GameState) => g.players.map((p) => p.id).join(",");
const inTurn = (g: GameState) => g.players[g.currentPlayer].id;

describe("removePlayerFromGame", () => {
  it("returns the removed player and moves their cards to the discard pile", () => {
    const game = makeGame([makePlayer("A"), makePlayer("B", { cards: [num("4"), num("9")] }), makePlayer("C")], 0);
    const removed = removePlayerFromGame(game, 1);
    expect(removed.id).toBe("B");
    expect(ids(game)).toBe("A,C");
    expect(game.discardPile.map((c) => c.value)).toEqual(["4", "9"]);
  });

  it("removing the player in turn passes the turn to the next one", () => {
    const game = makeGame([makePlayer("A"), makePlayer("B"), makePlayer("C"), makePlayer("D")], 1);
    removePlayerFromGame(game, 1);
    expect(inTurn(game)).toBe("C");
  });

  it("removing the player in turn when they are last wraps to the first", () => {
    const game = makeGame([makePlayer("A"), makePlayer("B"), makePlayer("C")], 2);
    removePlayerFromGame(game, 2);
    expect(inTurn(game)).toBe("A");
  });

  it("removing someone before the player in turn keeps the same player on turn", () => {
    const game = makeGame([makePlayer("A"), makePlayer("B"), makePlayer("C"), makePlayer("D")], 2);
    removePlayerFromGame(game, 1);
    expect(inTurn(game)).toBe("C");
  });

  it("removing someone after the player in turn keeps the same player on turn", () => {
    const game = makeGame([makePlayer("A"), makePlayer("B"), makePlayer("C"), makePlayer("D")], 1);
    removePlayerFromGame(game, 3);
    expect(inTurn(game)).toBe("B");
  });

  it("removing the host (first seat) in turn hands the turn to the next player", () => {
    const game = makeGame([makePlayer("A"), makePlayer("B"), makePlayer("C")], 0);
    removePlayerFromGame(game, 0);
    expect(ids(game)).toBe("B,C");
    expect(inTurn(game)).toBe("B");
  });

  it("skips players who already stopped when passing the turn", () => {
    const game = makeGame([makePlayer("A"), makePlayer("B"), makePlayer("C", { status: "stop" }), makePlayer("D")], 1);
    removePlayerFromGame(game, 1);
    expect(inTurn(game)).toBe("D");
  });

  it("cancels a pending forced draw when the player in turn leaves", () => {
    const game = makeGame([makePlayer("A"), makePlayer("B"), makePlayer("C")], 1, { flipCount: 3 });
    removePlayerFromGame(game, 1);
    expect(game.flipCount).toBe(1);
    expect(inTurn(game)).toBe("C");
  });

  it("starts the next round if everyone left in the game had already stopped", () => {
    const game = makeGame([makePlayer("A", { status: "stop", cards: [num("2")] }), makePlayer("B")], 1);
    removePlayerFromGame(game, 1);
    expect(game.round).toBe(2);
    expect(game.players[0].status).toBe("start");
    expect(inTurn(game)).toBe("A");
  });

  it("only removes the player in the waiting room (turn untouched)", () => {
    const game = makeGame([makePlayer("A", { status: "start" }), makePlayer("B", { status: "start" })], 0, { status: "waiting" });
    removePlayerFromGame(game, 0);
    expect(ids(game)).toBe("B");
    expect(game.currentPlayer).toBe(0);
  });

  it("works in reverse direction", () => {
    const game = makeGame([makePlayer("A"), makePlayer("B"), makePlayer("C"), makePlayer("D")], 2, { direction: -1 });
    removePlayerFromGame(game, 2);
    expect(inTurn(game)).toBe("B");
  });
});
