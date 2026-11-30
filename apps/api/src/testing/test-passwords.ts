import { createPasswordHasher } from "../password.ts";

/**
 * The real hasher at a cost low enough for tests (about 1 ms a hash). The
 * passwords are fake, so the strength does not matter here; production
 * uses `productionSettings` (specs/modules/password.md, Safeguards).
 */
export const testPasswords = createPasswordHasher({ N: 2 ** 10, r: 8, p: 1 });
