// The waiting room (scaling spec, step 3): what the queue socket (/galaxy/api/admission/ws) sends and what claiming a
// turn (POST /galaxy/api/admission/claim) answers. While the game is full, every other API call answers 503
// { error: 'queue' } to a signed-in player without a pass.

/** The VIP lane (anyone with a paid real-money shop purchase) is served before the normal one. */
export type AdmissionLane = 'vip' | 'normal';

/** A position on connecting and every few seconds; `admit` when it is the player's turn (claim it within 60 s). */
export type AdmissionEvent =
  | { type: 'position'; position: number; lane: AdmissionLane; etaMinutes: number | null }
  | { type: 'admit' };

/** The turn was claimed: the pass cookie is set and the game is open. */
export interface AdmissionClaim {
  admitted: true;
}
