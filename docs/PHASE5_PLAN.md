# Phase 5 Implementation Plan

## Architecture

- Authorization uses the normal voter JWT session and `AuthGrant`, eligibility, risk gate, and election status.
- The browser generates a random 32-byte token and blind-RSA credential. The Node authorization component receives only the blinded message and performs blind signing.
- The anonymous cast component verifies the unblinded signature, encrypts the ballot, and stores no voter reference.
- `Ballot` and `ElectionParticipation` are deliberately separate: participation records issuance, ballots record only election, ciphertext, key version, nullifier, cast hour, and hash.

## Work Breakdown

1. Add Prisma models and migration: keys, participation, ballots, tally, grant consumption, and anonymous/vote security events.
2. Add election key generation/sealing/custody/backfill and publish/unpublish lifecycle integration.
3. Implement authorization route and service with transaction locking, grant consumption, participation, blind signing, idempotency, and duplicate risk events.
4. Implement anonymous cast route with blind-signature verification, RSA-OAEP encryption, duplicate/nullifier prevention, strict input/rate limits, and race-safe close checks.
5. Implement tally and admin stats APIs.
6. Add voter and admin UI, local credential persistence, lazy-loaded browser blind-RSA crypto, and anonymous cast delay.
7. Add architecture, crypto, concurrency, privacy, API, client, and simulation tests.
8. Update documentation and run complete verification.

## Privacy and Security Gates

- No path in Prisma may join a voter or grant to a ballot.
- Ballot modules and routes cannot import authorization, voter, grant, participation, risk, or security modules.
- Cast is mounted outside authentication and logging stacks that add client identity/IP/body data.
- Private signing/encryption keys are sealed and guarded by effective status.
- Fine timestamps are prohibited on participation and ballots; all issued/cast times are coarsened to the hour.
