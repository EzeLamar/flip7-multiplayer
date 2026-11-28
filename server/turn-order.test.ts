import { it, expect } from "vitest";
import { getNextPlayerIndex } from "./game-logic";
const mk = (s: string[], cur: number, dir = 1): any => ({ players: s.map((status, i) => ({ id: "p" + i, status, cards: [], score: 0 })), currentPlayer: cur, direction: dir, status: "playing", round: 1, discardPile: [] });
it("3p: P1 stops -> P2", () => expect(getNextPlayerIndex(mk(["dealing", "stop", "dealing"], 1))).toBe(2));
it("4p: P1 stops -> P2", () => expect(getNextPlayerIndex(mk(["dealing", "stop", "dealing", "dealing"], 1))).toBe(2));
it("3p reverse: P1 stops -> P0", () => expect(getNextPlayerIndex(mk(["dealing", "stop", "dealing"], 1, -1))).toBe(0));
