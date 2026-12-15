# User Flows and Help Content

This document describes the behavior implemented by the current application. It is the editorial source for the local FAQ data in `server/src/assistant/faqData.ts`.

## Voter flows

### Registration and login

Registration asks for full name, a 6-20 character Voter ID containing letters, numbers, or hyphens, email, and a password of at least eight characters with uppercase, lowercase, digit, and special character. Successful registration shows “Registration successful!” and redirects to login. It does not enroll a face or make the voter eligible for an election.

Voters sign in with email or Voter ID and password. Invalid credentials produce “Invalid credentials”; suspended accounts produce “Account is suspended”. The current interface has no self-service password-reset flow.

### Face enrollment, verification, OTP, and blocks

Face enrollment is a separate, signed-in voter action. The voter gives explicit consent, starts an enrollment challenge, and captures camera frames. The service processes frames in memory, stores an encrypted mathematical template, and does not retain the captured photos. Re-enrollment requires password confirmation when a profile already exists and is blocked while the voter is eligible for an ACTIVE election.

Face verification is also separate. A successful match creates a temporary verification, not voting authorization. Verification is match-only: there is no active liveness or movement challenge, so a photo of a face shown on a screen may pass. Enrollment and verification can report “No usable face was detected”, “Only one person should be visible during capture”, or “Too few clear face frames were usable”. A mismatch reports “The face did not match the enrolled profile.” A duplicate enrollment reports “This face appears to belong to another account. Stop and contact an administrator.”

After verification, the voter requests a one-time code by email and enters it before it expires. The interface displays a masked email, expiry countdown, remaining attempts, and resend countdown. Resends have a 60-second cooldown and are limited according to risk. Relevant errors include “A new OTP was sent recently”, “OTP resend limit reached”, “The OTP challenge is invalid or cannot be verified”, and “OTP delivery failed”. A high-risk result can prevent grant issuance even after the code is correct.

Risk controls can temporarily block an account. The voter sees “Account temporarily blocked” and a “Retry after” time. Wait until that time before trying again; an administrator can also unblock the account. Face verification and OTP produce a short-lived authentication grant, but that grant alone does not permit a ballot: the voter must also be eligible for an ACTIVE election.

### Voting and receipts

An eligible voter may vote only while the election is ACTIVE. The browser creates a random token and blinds it before requesting authorization. The signed-in authorization step checks eligibility and consumes the authentication grant; the server signs the blinded message without seeing the final token. The browser unblinds and verifies the signature, waits the configured randomized delay, then submits the token, signature, election, and candidate to the anonymous cast route without a session cookie.

The cast route validates the credential, encrypts the choice, and stores the ciphertext, its SHA-256 hash, a nullifier, election ID, and coarse cast hour. It does not store a voter-to-ballot-reference mapping. A voter can submit one ballot per credential. A duplicate attempt reports “This voting credential was already cast”; if available, the response can show the existing ballot reference. A submitted choice cannot be changed or canceled.

After a successful cast, the browser offers a device-held receipt with election title, full 64-character ciphertext-hash reference, device submission time, and live status. It can be copied, downloaded as JSON, or printed. Receipts are kept in this browser's local storage; the server cannot recover a lost or cleared receipt. The receipt contains no choice, token, signature, nullifier, or voter data.

The public “Verify a receipt” page does not require login. It checks whether the reference exists, whether the database batch and on-chain event match the stored ciphertext and hash, and whether the election is finalized. Status is `PENDING_ANCHOR`, `ANCHORED`, `FINALIZED`, or `MISMATCH`. If the chain is unavailable, the page reports the database-derived status and marks the chain check unavailable. An unknown reference returns a generic not-found response. A receipt proves an encrypted ballot was recorded and, when indicated, anchored; it does not prove what the ballot contains or how it was counted.

### Results

After an election is closed, an administrator can tally it. The tally decrypts ballots after closure and stores aggregate candidate counts, invalid-ballot count, ballot-set hash, and total. If chain anchoring is enabled, tallying also finalizes the ballot set and performs integrity verification.

An administrator can publish results only when the election is closed, the chain is finalized with no unresolved ballots, the tally exists and reconciles with the ballot count, fresh integrity verification passes, and the tally ballot-set hash matches the finalized chain. The publication action is audited and idempotent. Eligible voters can view results only after publication; other voters and unpublished elections receive “Election results not found”. Published results include candidate counts and percentages, valid-ballot total, turnout, winner or `TIE`, ballot-set hash, and finalization transaction.

## Administrator election flow

Administrators create and edit elections while they are `DRAFT`, add candidates, and assign eligible voters. Publishing requires 2-20 candidates, at least one eligible voter, a future start time, and a duration between 10 minutes and 30 days. Publishing locks draft-only details and generates election keys. A published election becomes `SCHEDULED` until its start, `ACTIVE` during its voting window, then `CLOSED` at its end. An administrator may unpublish a scheduled election, open a scheduled election now (subject to the 30-day maximum), or close a scheduled/active election early; closing is irreversible.

## Chain processing

Blockchain anchoring is optional. When enabled and configured, the server starts an AnchorWorker pass at startup and repeats it every 15 seconds. The worker anchors queued ballots in shuffled bounded batches, including while the election is ACTIVE. If the chain is disabled or unavailable, ballots can remain pending. The admin election view exposes chain status and batch/integrity information; tallying a closed election completes chain finalization when configured.

## User-facing errors and limitations

Common messages include:

- Registration: “Full name must be at least 2 characters”; “Full name must not exceed 100 characters”; “Voter ID must be 6-20 characters and contain only letters, numbers, and hyphens”; “Invalid email address”; “Password must be at least 8 characters”; “Password must contain at least one uppercase letter”; “Password must contain at least one lowercase letter”; “Password must contain at least one digit”; “Password must contain at least one special character”; duplicate details produce “An account with these credentials already exists”.
- Authentication: “Invalid credentials”; “Account is suspended”; “A valid face verification is required”; “A face match completed within the last two minutes is required”; “The OTP challenge is invalid or cannot be verified”.
- Face: “Could not start face enrollment”; “Could not start verification”; “Face analysis service is unavailable”; the capture and match guidance listed above.
- Voting: “This election is not currently active.”; “Complete verification first.”; “This ballot was already recorded.”; “This voting credential was already cast”; “Candidate is not in this election”.
- Tally/results: “Election must be closed before tallying”; “Election results are not ready to publish” with unmet conditions; “Published results are unavailable for this election.”

The system deliberately cannot recover a receipt, change or cancel a submitted vote, prove a receipt's choice, or guarantee that a face match represents a live person. A photo displayed on a screen may pass face verification.
