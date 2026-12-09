// Loaded by `npm test` (node --import). Registers the extension hook in resolve-ts.mjs.
import { register } from "node:module";

register("./resolve-ts.mjs", import.meta.url);

// rate-limit.ts has no built-in salt and throws when RATE_LIMIT_SALT is unset, so the
// route tests need one. This is a throwaway test-only value, not a real secret; tests
// that cover the missing-salt case delete it themselves.
process.env.RATE_LIMIT_SALT ??= "test-only-salt";
