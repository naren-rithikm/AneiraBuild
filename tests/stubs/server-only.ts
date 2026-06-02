// Vitest stub for the `server-only` marker package.
// Real package throws on import to prevent client bundling; in Node test
// runs we want it to be a noop so server-side modules can be exercised.
export {};
