/**
 * Regression tests for "Just One More" and for special cards drawn as the last card of a
 * forced-draw sequence (Flip Three / Flip Four / Just One More).
 *
 * Bugs covered:
 *  1. The extra card's value was not counted in the score when the player was auto-stopped,
 *     because the score was computed before the card was added to the hand.
 *  2. When the extra card was a special card, the player was stopped and the turn passed
 *     before they could play it.
 */

import { describe, it, expect } from "vitest";
import {
  completeJustOneMoreAfterPlay,
  handlePlaySpecialCard,
  resolveDrawnCard,
} from "./game-logic";
import { Card, GameState, Player } from "@/lib/types";

const num = (value: string): Card => ({ value, type: "number" });
const mod = (value: string): Card => ({ value, type: "modifier" });
const special = (value: string): Card => ({ value, type: "special" });

function makePlayer(id: string, overrides: Partial<Player> = {}): Player {
  return {
    id,
    name: id,
    cards: [],
    lastDrawnCard: null,
    status: "dealing",
    secondChance: false,
    score: 0,
    ...overrides,
  };
}

function makeGame(players: Player[], currentPlayer = 0): GameState {
  return {
    id: "g",
    mode: "vengeance",
    round: 1,
    players,
    currentPlayer,
    deck: [],
    discardPile: [],
    direction: 1,
    flipCount: 1,
    status: "playing",
    lastEvent: null,
  };
}

/** A (current) plays Just One More on `victimId`, as the socket handler would. */
function playJustOneMore(game: GameState, victimId: string) {
  handlePlaySpecialCard(game, victimId, special("just one more"));
}

/** Mirrors the socket "playCard" handler for the player in turn. */
function playCard(game: GameState, victimId: string, card: Card, targetCard?: Card, sourceCard?: Card) {
  const player = game.players[game.currentPlayer];
  const pendingBefore = !!player.pendingJustOneMore;
  const flipCountBefore = game.flipCount;
  player.cards.pop();
  handlePlaySpecialCard(game, victimId, card, targetCard, sourceCard);
  player.lastDrawnCard = null;
  completeJustOneMoreAfterPlay(game, player, victimId, pendingBefore, flipCountBefore);
}

describe("Just One More: score includes the extra card", () => {
  function setup() {
    const a = makePlayer("A");
    const b = makePlayer("B", { cards: [num("5"), num("3")], score: 10 });
    const c = makePlayer("C");
    const game = makeGame([a, b, c], 0);
    playJustOneMore(game, "B");
    return { game, a, b, c };
  }

  it("targets the victim, who must draw one more card", () => {
    const { game, b } = setup();
    expect(game.flipCount).toBe(2);
    expect(game.currentPlayer).toBe(1);
    expect(b.pendingJustOneMore).toBe(true);
  });

  it("counts the value of a number card (5 + 3 + 7 on top of 10)", () => {
    const { game, b } = setup();
    resolveDrawnCard(game, b, num("7"));
    expect(b.cards.map((c) => c.value)).toEqual(["5", "3", "7"]);
    expect(b.score).toBe(10 + 5 + 3 + 7);
    expect(b.status).toBe("stop");
    expect(b.pendingJustOneMore).toBe(false);
    expect(game.flipCount).toBe(1);
  });

  it("moves the turn to the next active player", () => {
    const { game, b } = setup();
    resolveDrawnCard(game, b, num("7"));
    expect(game.currentPlayer).toBe(2);
  });

  it("applies a +10 modifier drawn as the extra card", () => {
    const { game, b } = setup();
    resolveDrawnCard(game, b, mod("+10"));
    expect(b.score).toBe(10 + 5 + 3 + 10);
  });

  it("applies an x2 modifier drawn as the extra card", () => {
    const { game, b } = setup();
    resolveDrawnCard(game, b, mod("x2"));
    expect(b.score).toBe(10 + (5 + 3) * 2);
  });

  it("scores an Unlucky 7 drawn as the extra card (hand is cleared, the 7 counts)", () => {
    const { game, b } = setup();
    resolveDrawnCard(game, b, num("unlucky 7"));
    expect(b.cards.map((c) => c.value)).toEqual(["unlucky 7"]);
    expect(b.score).toBe(10 + 7);
    expect(b.status).toBe("stop");
  });

  it("does not score when the extra card is a duplicate (bust)", () => {
    const { game, b } = setup();
    const status = resolveDrawnCard(game, b, num("5"));
    expect(status).toBe("duplicates");
    expect(b.score).toBe(10);
    expect(b.status).toBe("stop");
    expect(b.pendingJustOneMore).toBe(false);
  });

  it("a duplicate extra card protected by Second Chance still scores the hand", () => {
    const { game, b } = setup();
    b.secondChance = true;
    b.cards.push(special("second chance"));
    const status = resolveDrawnCard(game, b, num("5"));
    expect(status).toBe("useSecondChance");
    // 5 (duplicate) and the second chance are discarded, then the new 5 is added back
    expect(b.score).toBe(10 + 5 + 3);
    expect(b.status).toBe("stop");
  });

  it("finishes the game when the extra card reaches 200", () => {
    const { game, b } = setup();
    b.score = 190;
    resolveDrawnCard(game, b, num("7"));
    expect(b.score).toBe(205);
    expect(game.status).toBe("finished");
  });
});

describe("Just One More: the extra card is a special card", () => {
  function setup() {
    const a = makePlayer("A", { cards: [num("2")] });
    const b = makePlayer("B", { cards: [num("5"), num("3")], score: 10 });
    const c = makePlayer("C", { cards: [num("9")] });
    const game = makeGame([a, b, c], 0);
    playJustOneMore(game, "B");
    return { game, a, b, c };
  }

  it("keeps the turn with the player so they can play the card", () => {
    const { game, b } = setup();
    const status = resolveDrawnCard(game, b, special("freeze"));
    expect(status).toBe("special");
    expect(b.status).toBe("dealing");
    expect(game.currentPlayer).toBe(1);
    expect(game.flipCount).toBe(1);
    expect(b.cards[b.cards.length - 1].value).toBe("freeze");
  });

  it("after playing Freeze on someone else: player is scored and stopped, victim frozen, turn moves on", () => {
    const { game, b, c } = setup();
    resolveDrawnCard(game, b, special("freeze"));
    playCard(game, "C", special("freeze"));
    expect(b.score).toBe(10 + 5 + 3);
    expect(b.status).toBe("stop");
    expect(b.pendingJustOneMore).toBe(false);
    expect(c.status).toBe("stop");
    expect(c.score).toBe(9);
    expect(game.players[game.currentPlayer].id).toBe("A");
  });

  it("after playing Freeze on themselves the score is counted once", () => {
    const { game, b } = setup();
    resolveDrawnCard(game, b, special("freeze"));
    playCard(game, "B", special("freeze"));
    expect(b.score).toBe(10 + 5 + 3);
    expect(b.status).toBe("stop");
    expect(b.pendingJustOneMore).toBe(false);
  });

  it("Second Chance played on another player still stops and scores the player", () => {
    const { game, b, c } = setup();
    resolveDrawnCard(game, b, special("second chance"));
    playCard(game, "C", special("second chance"));
    expect(c.secondChance).toBe(true);
    expect(b.status).toBe("stop");
    expect(b.score).toBe(10 + 5 + 3);
    expect(game.players[game.currentPlayer].id).not.toBe("B");
  });

  it("Steal as the extra card: stolen card counts in the final score", () => {
    const { game, b, c } = setup();
    resolveDrawnCard(game, b, special("steal"));
    playCard(game, "C", special("steal"), num("9"));
    expect(b.cards.map((x) => x.value)).toContain("9");
    expect(b.status).toBe("stop");
    expect(b.score).toBe(10 + 5 + 3 + 9);
    expect(c.cards).toHaveLength(0);
  });

  it("Flip Three played on another player: the player is scored and stopped, the victim must draw 3", () => {
    const { game, b, c } = setup();
    resolveDrawnCard(game, b, special("flip three"));
    playCard(game, "C", special("flip three"));
    expect(b.status).toBe("stop");
    expect(b.score).toBe(10 + 5 + 3);
    expect(game.flipCount).toBe(4);
    expect(game.players[game.currentPlayer].id).toBe("C");
    expect(c.status).toBe("dealing");
  });

  it("Flip Three played on themselves: they keep drawing and are only stopped when it ends", () => {
    const { game, b } = setup();
    resolveDrawnCard(game, b, special("flip three"));
    playCard(game, "B", special("flip three"));
    expect(b.status).toBe("dealing");
    expect(b.pendingJustOneMore).toBe(true);
    expect(game.flipCount).toBe(4);
    expect(game.players[game.currentPlayer].id).toBe("B");

    resolveDrawnCard(game, b, num("1"));
    resolveDrawnCard(game, b, num("4"));
    expect(b.status).toBe("dealing");
    resolveDrawnCard(game, b, num("6"));
    expect(b.status).toBe("stop");
    expect(b.score).toBe(10 + 5 + 3 + 1 + 4 + 6);
    expect(game.flipCount).toBe(1);
  });

  it("starts a new round (no stuck game) when the Just One More player was the last one in play", () => {
    const a = makePlayer("A", { status: "stop", cards: [num("2")], score: 2 });
    const b = makePlayer("B", { cards: [num("5")], score: 0 });
    const game = makeGame([a, b], 1);
    game.flipCount = 2;
    b.pendingJustOneMore = true;

    resolveDrawnCard(game, b, special("second chance"));
    expect(game.players[game.currentPlayer].id).toBe("B");
    playCard(game, "B", special("second chance"));

    expect(b.score).toBe(5);
    expect(game.round).toBe(2);
    expect(game.players.every((p) => p.status === "start")).toBe(true);
    expect(game.players.every((p) => p.cards.length === 0)).toBe(true);
    expect(game.players[game.currentPlayer].status).toBe("start");
  });
});

describe("Special card drawn as the last card of Flip Three", () => {
  it("keeps the turn so the card can be played, then passes it", () => {
    const a = makePlayer("A");
    const b = makePlayer("B", { cards: [num("5")] });
    const c = makePlayer("C");
    const game = makeGame([a, b, c], 0);
    handlePlaySpecialCard(game, "B", special("flip three")); // flipCount 4, B to draw
    resolveDrawnCard(game, b, num("1"));
    resolveDrawnCard(game, b, num("2"));
    expect(game.flipCount).toBe(2);

    resolveDrawnCard(game, b, special("second chance"));
    expect(game.flipCount).toBe(1);
    expect(game.players[game.currentPlayer].id).toBe("B");

    playCard(game, "B", special("second chance"));
    expect(b.secondChance).toBe(true);
    expect(game.players[game.currentPlayer].id).toBe("C");
  });
});

describe("Freeze on a player with a pending Just One More", () => {
  it("clears the pending flag so it cannot stop them in a later round", () => {
    const a = makePlayer("A");
    const b = makePlayer("B", { cards: [num("5")] });
    const game = makeGame([a, b], 0);
    playJustOneMore(game, "B");
    expect(b.pendingJustOneMore).toBe(true);
    game.currentPlayer = 0;
    handlePlaySpecialCard(game, "B", special("freeze"));
    expect(b.status).toBe("stop");
    expect(b.pendingJustOneMore).toBe(false);
  });
});
