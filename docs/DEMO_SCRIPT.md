# Six-minute demonstration script

## Before the presentation

- Use the disposable `evoting_demo_db`, not the verified `evoting_db`.
- Start PostgreSQL, Mailpit, the local Hardhat chain, and the application as described in
  the README Quick Start. Confirm `npm run chain:deploy` completed and the server is using
  that ACTIVE deployment.
- Sign in as the seeded admin in one browser profile. Prepare a DRAFT election with at
  least two candidates. Keep the election detail page handy.
- Use a second browser profile for the voter. Have a webcam ready. The voter will register
  during the presentation; Mailpit's inbox should be open at `http://localhost:8025`.
- Keep a PowerShell terminal at the repository root for the tamper commands.

The timings total about 5 minutes 50 seconds, leaving a small buffer. Text in quotes is a
suggested narration, not a claim of certification.

## Run of show

### 1. Architecture in 30 seconds — 0:30

**Click:** On the public landing page, point to the registration, identity verification,
anonymous voting, receipt, and blockchain sections.

**Say:** “The browser authenticates separately from ballot casting. A blind-signed
credential lets the voter submit an encrypted ballot without sending a login cookie to the
cast route. The chain anchors ballot ciphertext and linked hashes; it does not record a
candidate choice.”

**Expected:** The landing page includes **Verify a receipt** and describes the implemented
flows. Do not describe this academic demo as a certified election system.

### 2. Register and enroll a face — 0:55

**Click:** On the public landing page, choose **Register as Voter**. Enter a name, Voter ID, email,
and password, then **Create Account**. Sign in, open **Face Security**, choose **Enroll
face**, give consent, select **Continue to camera**, and capture the requested frames.

**Say:** “Enrollment stores an encrypted face template, not the camera photos. Enrollment
does not make the account eligible or authorize a vote.”

**Expected:** Registration succeeds and the face page says **Face profile enrolled
successfully.** The face status changes to registered.

### 3. Verify face and OTP — 0:45

**Click:** Open **Authentication**, select **Start face verification**, capture frames, then
select **Send one-time code**. Read the message in Mailpit, enter the six-digit code, and
select **Verify code**. In the admin profile, open the prepared election's **Eligible
Voters** tab, choose **Add all active**, return to **Overview**, select **Publish**, confirm,
then select **Open now** and confirm.

**Say:** “A face match is one step, not voting permission. The email code completes the
short-lived authentication grant, and election eligibility is checked separately.”

**Expected:** Authentication completes, the new account is eligible, and the election
status is **ACTIVE**. A successful face match is not proof of liveness.

### 4. Vote — 0:45

**Click:** In the voter profile, choose **Elections**, open the active election, select
**Vote**, continue, choose a candidate, select **Review vote**, then
**Submit anonymous ballot**.

**Say:** “The browser blinds its credential before authorization. The cast request contains
the credential and candidate choice but no session cookie; the stored choice is encrypted.”

**Expected:** Submission succeeds and opens **Your ballot receipt**. The choice cannot be
changed.

### 5. Receipt — 0:20

**Click:** On the receipt screen, point to the full reference and status. Select **Copy
reference** or **Download receipt (JSON)**.

**Say:** “This receipt is held in this browser. The server cannot recover it if it is lost,
and it does not contain or prove the voter's choice.”

**Expected:** The status begins at `PENDING_ANCHOR` and updates from the public verify
endpoint every 10 seconds. Save the reference for the next steps.

### 6. Admin batch and linked blocks — 0:40

**Click:** In the admin profile, open **Elections**, select the election, and choose the
**Blockchain** tab. Wait for the worker pass (normally up to 15 seconds); refresh if
necessary.

**Say:** “Anchoring runs in shuffled batches while the election is active. It is not an
instant per-voter transaction receipt.”

**Expected:** The **Linked ballot blocks** list shows the ballot index, transaction, block
number, ballot hash, and linked chain heads. The device receipt changes to `ANCHORED`.

### 7. Close, finalize, tally, and publish — 1:00

**Click:** In the admin election **Overview**, choose **Close** and confirm. Open **Voting**,
choose **Tally election**, and confirm. Then open **Results**, verify the checklist, choose
**Publish results**, and confirm.

**Say:** “Closing is irreversible. Tallying is allowed after closure; publication waits for
finalization, a complete tally, and a fresh integrity check.”

**Expected:** The election closes, the chain finalizes the ballot set, and the tally shows
the candidate counts. With one new ballot, the selected candidate has one valid vote and
the other candidates have zero; turnout is one divided by the eligible-voter count. On
**Results**, **Closed**, **Finalized**, **Tallied**, **Verified**, and **Published** are
complete. The finalization transaction is displayed.

### 8. Public receipt verification — 0:20

**Click:** Sign out of the voter profile. From the public landing page choose **Verify a
receipt**, paste the saved reference, and select **Verify receipt**.

**Say:** “This public check proves an encrypted ballot with this reference was recorded
and anchored; it does not prove what the encrypted ballot contains.”

**Expected:** The timeline shows **Recorded**, **Anchored on blockchain**, and **Election
finalized** complete, with status `FINALIZED`, and no login is required.

### 9. Tamper and restore — 0:25

**Click/run:** Copy the election ID from the admin election URL. In PowerShell at the
repository root, replace the quoted text with that ID:

```powershell
$electionId = 'paste-election-id-here'
npm run chain:tamper -- --election $electionId
```

Use the printed `newReference` on the public receipt verifier. Then restore the original
database bytes and hash:

```powershell
npm run chain:tamper -- --election $electionId --restore
```

Verify the saved original receipt reference again.

**Say:** “This development-only tool changes one database ciphertext so the verifier can
compare it with the unchanged chain event. Restoring puts the original bytes back.”

**Expected:** The changed reference returns `MISMATCH`; the restore command prints
`RESTORED`; the original reference verifies as `FINALIZED` again. Run this only against the
disposable local demo database.

### 10. Help assistant — 0:10

**Click:** Select the floating **Help assistant** button and ask, “Can you recover a lost
receipt?”

**Say:** “The assistant answers from the local FAQ by default and does not receive account
or ballot data.”

**Expected:** A clear answer says the server cannot recover a receipt, and the provider
label says **Local FAQ**.

## Questions you may be asked

- **Does face verification include liveness detection?** No. It is match-only; a photo
  displayed on a screen may pass.
- **Who ultimately controls the election authority?** This demonstration uses a single
  trusted authority for account administration, key custody, and tallying. It does not
  provide independent threshold governance.
- **Can the local blockchain operator tamper with the chain?** Yes. A local Hardhat chain
  is controlled by its operator and is not tamper-proof against that operator. The demo
  shows integrity checks, not protection from a privileged operator.
- **Why are transaction IDs not shown immediately after every vote?** Ballots are queued
  and anchored in shuffled batches to reduce the direct timing link between one voter and
  one chain transaction. The receipt starts pending and updates when its batch is anchored.
- **Why use blind signatures?** They let the authority authorize an eligible voter without
  seeing the final credential later presented to the anonymous ballot-cast route. This
  reduces direct account-to-ballot linkage; it is not a guarantee against every
  timing, network, device, or operator correlation.
