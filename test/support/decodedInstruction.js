/**
 * The fields the DXBC decoder writes on every instruction, empty. A
 * hand-written instruction spreads them after `isDeclaration`, so it has the
 * decoder's shape; a later key replaces one.
 */
export const DECODED = { extensions: [], customData: null, tailTokens: [] };
