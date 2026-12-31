/* tslint:disable */
/* eslint-disable */

export class Cards {
    free(): void;
    [Symbol.dispose](): void;
    /**
     * JSON list of problems; empty when the engine can play the deck.
     */
    check(deck: string): string;
    constructor();
    upstream(): string;
}

export class Game {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    actions(player: number): string;
    apply(action: string): void;
    copy(): Game;
    /**
     * Log lines for this player from line `from` on.
     */
    log(player: number, from: number): string;
    /**
     * decks: JSON [{main:[...], resources:[...]}, {...}]; seed as a number
     */
    static start(cards: Cards, decks: string, seed: number): Game;
    view(player: number): string;
}

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_cards_free: (a: number, b: number) => void;
    readonly __wbg_game_free: (a: number, b: number) => void;
    readonly cards_check: (a: number, b: number, c: number) => [number, number, number, number];
    readonly cards_new: () => [number, number, number];
    readonly cards_upstream: (a: number) => [number, number];
    readonly game_actions: (a: number, b: number) => [number, number];
    readonly game_apply: (a: number, b: number, c: number) => [number, number];
    readonly game_copy: (a: number) => number;
    readonly game_log: (a: number, b: number, c: number) => [number, number];
    readonly game_start: (a: number, b: number, c: number, d: number) => [number, number, number];
    readonly game_view: (a: number, b: number) => [number, number];
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
