// Owner: P2 — stub from skeleton. Bot policies for the balance tests (§12), using only perform/advance.
// Policy: (state) => { actionId, ctx } | null — the next thing the bot wants to do now (null: let time pass).

export function frugal(state) {
  return null;
}

export function careless(state) {
  return null;
}

export function clerkPath(state) {
  return null;
}

export const POLICIES = { frugal, careless, clerkPath };
