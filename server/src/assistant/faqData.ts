export interface FaqEntry {
  id: string;
  topic: string;
  exampleQuestions: string[];
  answer: string;
}

export const faqData = [
  {
    id: 'register-account',
    topic: 'Registration and login',
    exampleQuestions: ['How do I register?', 'What do I need to create a voter account?'],
    answer: 'Register with your full name, a 6-20 character Voter ID using letters, numbers, or hyphens, email, and a password with at least eight characters including uppercase, lowercase, a digit, and a special character. Registration does not enroll your face or make you eligible for an election.',
  },
  {
    id: 'duplicate-registration',
    topic: 'Registration and login',
    exampleQuestions: ['Why does registration say an account already exists?', 'I cannot register with my email or Voter ID.'],
    answer: 'An account with these credentials already exists. The server intentionally does not say whether the email or Voter ID matched.',
  },
  {
    id: 'voter-login',
    topic: 'Registration and login',
    exampleQuestions: ['How do I sign in as a voter?', 'Can I log in with my Voter ID?'],
    answer: 'Sign in with either your email address or Voter ID and password. Invalid credentials show “Invalid credentials”; a suspended account shows “Account is suspended”.',
  },
  {
    id: 'password-reset',
    topic: 'Registration and login',
    exampleQuestions: ['How do I reset my password?', 'I forgot my password.'],
    answer: 'The current application has no self-service password-reset flow. The login page accepts your email or Voter ID and current password.',
  },
  {
    id: 'face-enroll',
    topic: 'Face enrollment',
    exampleQuestions: ['How do I enroll my face?', 'Where do I add a face profile?'],
    answer: 'Sign in, open Face Security, choose Enroll face, give explicit consent, and follow the camera capture steps. Enrollment creates an encrypted mathematical template; it does not enable OTP or voting by itself.',
  },
  {
    id: 'face-data',
    topic: 'Face enrollment',
    exampleQuestions: ['Does the app save my face photos?', 'What happens to captured enrollment frames?'],
    answer: 'Captured frames are processed in memory and are not retained as photos. The application stores an encrypted mathematical face template for duplicate detection and later matching.',
  },
  {
    id: 'reenroll-face',
    topic: 'Face enrollment',
    exampleQuestions: ['Can I replace my face profile?', 'Why is face re-enrollment blocked?'],
    answer: 'When a profile already exists, re-enrollment requires password confirmation. Re-enrollment is blocked while you are eligible for an ACTIVE election.',
  },
  {
    id: 'face-enroll-errors',
    topic: 'Face enrollment',
    exampleQuestions: ['What if face enrollment cannot detect me?', 'Why did face enrollment fail?'],
    answer: 'Enrollment guidance includes “No usable face was detected”, “Only one person should be visible during capture”, and “Too few clear face frames were usable”. Improve lighting, keep one face centered, and retry. A duplicate profile reports “This face appears to belong to another account. Stop and contact an administrator.”',
  },
  {
    id: 'face-verify',
    topic: 'Face verification',
    exampleQuestions: ['How do I verify my face?', 'Does face verification let me vote?'],
    answer: 'Start a verification from Face Security or the authentication flow and follow the camera capture steps. A successful match is temporary; it is not voting authorization. OTP and election eligibility are still required.',
  },
  {
    id: 'face-match-only',
    topic: 'Face verification',
    exampleQuestions: ['Does face matching check liveness?', 'Can a photo on a screen pass face verification?'],
    answer: 'Face verification is match-only; the application has no active liveness or movement challenge. A photo of a face shown on a screen may pass.',
  },
  {
    id: 'face-verify-errors',
    topic: 'Face verification',
    exampleQuestions: ['What do face verification errors mean?', 'Why was my face not matched?'],
    answer: 'The interface can report “No face was detected. Improve lighting and keep one face visible.”, “Only one person may appear in the frame.”, “Too few clear face frames were usable. Improve lighting and keep your face centered and still.”, or “The face did not match the enrolled profile.”',
  },
  {
    id: 'otp-request',
    topic: 'OTP',
    exampleQuestions: ['How do I get my one-time code?', 'Where is my OTP sent?'],
    answer: 'After face verification, choose Send one-time code. The code is sent to your registered email; the screen shows a masked address, expiry countdown, and attempts remaining.',
  },
  {
    id: 'otp-invalid',
    topic: 'OTP',
    exampleQuestions: ['Why was my OTP rejected?', 'What happens if I enter the wrong code?'],
    answer: 'An expired, incorrect, already used, or locked code reports “The OTP challenge is invalid or cannot be verified”. Attempts are limited; after the maximum, the challenge is locked.',
  },
  {
    id: 'otp-resend',
    topic: 'OTP',
    exampleQuestions: ['When can I resend an OTP?', 'Why can I not resend my code yet?'],
    answer: 'Resend is unavailable during the 60-second cooldown. The server may show “A new OTP was sent recently” or “OTP resend limit reached”; resend limits depend on the risk level.',
  },
  {
    id: 'otp-delivery',
    topic: 'OTP',
    exampleQuestions: ['What if the OTP email does not arrive?', 'Why did OTP delivery fail?'],
    answer: 'The interface reports “OTP delivery failed” if delivery fails. The application removes the failed challenge and releases the consumed face verification so you can retry.',
  },
  {
    id: 'temporary-block',
    topic: 'Temporary account blocks',
    exampleQuestions: ['Why is my account temporarily blocked?', 'What should I do when blocked?'],
    answer: 'Risk controls can temporarily block an account. The screen says “Account temporarily blocked” and shows “Retry after” with a time. Wait until then and retry; an administrator can also unblock the account.',
  },
  {
    id: 'auth-grant',
    topic: 'Authentication and eligibility',
    exampleQuestions: ['I passed face and OTP; why can I not vote?', 'What does the authentication grant allow?'],
    answer: 'Face verification and OTP create a short-lived authentication grant. The grant alone does not enable voting: you must also be an eligible voter for an election that is ACTIVE.',
  },
  {
    id: 'election-eligibility',
    topic: 'Authentication and eligibility',
    exampleQuestions: ['How do I become eligible for an election?', 'Why is an election missing from my list?'],
    answer: 'An administrator assigns eligible voters while the election is a draft. Voter election lists and results are limited to voters assigned to that election.',
  },
  {
    id: 'blind-signature',
    topic: 'Voting and anonymity',
    exampleQuestions: ['How is my voting credential anonymous?', 'What is a blind signature?'],
    answer: 'The browser creates and blinds a random token. The signed-in authorization step checks eligibility and signs the blinded message without seeing the final token. The browser unblinds it and submits the credential separately through the anonymous cast route.',
  },
  {
    id: 'cast-requirements',
    topic: 'Voting and anonymity',
    exampleQuestions: ['When can I cast a ballot?', 'Why is the vote button disabled?'],
    answer: 'You must be eligible, have a valid grant or resumable issued credential, and the election must be ACTIVE. The screen may say “This election is not currently active.” or “Complete verification first.”',
  },
  {
    id: 'vote-change',
    topic: 'Voting and anonymity',
    exampleQuestions: ['Can I change my vote after submitting?', 'Can I cancel a submitted ballot?'],
    answer: 'No. The application allows one anonymous ballot per credential. A submitted vote cannot be changed or canceled.',
  },
  {
    id: 'duplicate-cast',
    topic: 'Voting and anonymity',
    exampleQuestions: ['What does already recorded mean?', 'Why does it say my credential was already cast?'],
    answer: 'The same voting credential cannot cast twice. The message is “This voting credential was already cast”; a successful prior cast may provide its existing ballot reference.',
  },
  {
    id: 'stored-ballot',
    topic: 'Voting and anonymity',
    exampleQuestions: ['Does the ballot database store my identity or choice?', 'What does the server store for a ballot?'],
    answer: 'The cast route stores encrypted choice ciphertext, its hash, a nullifier, election ID, key version, and coarse cast hour. It does not store a voter-to-ballot-reference mapping or plaintext choice.',
  },
  {
    id: 'receipt-content',
    topic: 'Receipts',
    exampleQuestions: ['What is in my receipt?', 'Can my receipt reveal my choice?'],
    answer: 'The device-held receipt contains election title, full ciphertext-hash reference, device submission time, and status. It contains no choice, token, signature, nullifier, or voter data, and it does not reveal the choice.',
  },
  {
    id: 'receipt-recovery',
    topic: 'Receipts',
    exampleQuestions: ['Can the server recover my receipt?', 'What if I lose this device or clear browser storage?'],
    answer: 'No. Receipts are stored only in this browser. Download or print the receipt after voting; the server cannot recover it if it is lost or cleared.',
  },
  {
    id: 'receipt-status',
    topic: 'Receipts',
    exampleQuestions: ['What do pending, anchored, and finalized mean?', 'Why is my receipt still pending?'],
    answer: 'PENDING_ANCHOR means no confirmed database anchor batch is available; ANCHORED means the ballot has an anchor batch and the election is not finalized; FINALIZED means the chain reports finalization. A mismatch indicates the database and chain evidence disagree.',
  },
  {
    id: 'public-verification',
    topic: 'Public receipt verification',
    exampleQuestions: ['How do I verify a receipt publicly?', 'Do I need to log in to verify a receipt?'],
    answer: 'Open Verify a receipt and enter the full reference. The public verifier does not require login and checks the database ballot, confirmed batch, matching chain event and ciphertext hash, and finalization state.',
  },
  {
    id: 'receipt-proof',
    topic: 'Public receipt verification',
    exampleQuestions: ['What does a verified receipt prove?', 'Does receipt verification prove my vote was counted for a candidate?'],
    answer: 'A receipt proves that an encrypted ballot reference was recorded and reports whether it was anchored and finalized. It does not prove the ballot choice or independently show how that choice was counted.',
  },
  {
    id: 'unknown-reference',
    topic: 'Public receipt verification',
    exampleQuestions: ['Why is my ballot reference not found?', 'What does an unknown receipt show?'],
    answer: 'An unknown reference returns a generic not-found response. Check that the copied 64-character reference is complete and lowercase hexadecimal; do not share it in chat.',
  },
  {
    id: 'election-status',
    topic: 'Election lifecycle',
    exampleQuestions: ['What do scheduled and active mean?', 'When does an election close?'],
    answer: 'A published election is SCHEDULED until its start time, ACTIVE during its voting window, and CLOSED after its end time or an administrator closes it early. The voter can vote only while it is ACTIVE.',
  },
  {
    id: 'election-publish',
    topic: 'Election lifecycle',
    exampleQuestions: ['What is required to publish an election?', 'Why can the administrator not publish a draft?'],
    answer: 'An administrator must add 2-20 candidates and at least one eligible voter, set a future start time, and choose a duration from 10 minutes through 30 days. Publishing locks draft-only details and generates election keys.',
  },
  {
    id: 'election-close',
    topic: 'Election lifecycle',
    exampleQuestions: ['Can an admin open an election early?', 'Can an administrator undo closing?'],
    answer: 'An administrator can open a scheduled election now if doing so does not exceed the 30-day maximum. A scheduled election may be unpublished. Closing a scheduled or active election is irreversible.',
  },
  {
    id: 'chain-anchoring',
    topic: 'Blockchain and tally',
    exampleQuestions: ['When are ballots anchored?', 'Does anchoring happen only at tally time?'],
    answer: 'When blockchain is enabled and configured, the AnchorWorker starts at server startup and runs every 15 seconds. It anchors queued ballots in shuffled bounded batches, including while an election is ACTIVE.',
  },
  {
    id: 'chain-unavailable',
    topic: 'Blockchain and tally',
    exampleQuestions: ['What if the blockchain is unavailable?', 'Why is my ballot pending anchoring?'],
    answer: 'Blockchain anchoring is optional. If disabled or unavailable, ballots may remain pending. The public verifier shows the database-derived status and marks the chain check unavailable when it cannot reach the chain.',
  },
  {
    id: 'tally',
    topic: 'Blockchain and tally',
    exampleQuestions: ['When can the election be tallied?', 'What does tallying do?'],
    answer: 'An administrator can tally only after the election is CLOSED. The service decrypts ballots and stores aggregate candidate counts, invalid count, total ballots, and ballot-set hash. With blockchain enabled it also finalizes the ballot set and verifies integrity.',
  },
  {
    id: 'results-publish',
    topic: 'Published results',
    exampleQuestions: ['What is required before results can be published?', 'Why is the publish results button disabled?'],
    answer: 'Publication requires a CLOSED election, finalized chain with all ballots anchored, a consistent tally, fresh successful integrity verification, and a tally hash matching the finalized chain hash. The status checklist lists unmet conditions.',
  },
  {
    id: 'results-visibility',
    topic: 'Published results',
    exampleQuestions: ['Who can view published results?', 'Why can I not see election results?'],
    answer: 'Only voters eligible for the election can view results, and only after an administrator publishes them. Otherwise the API returns “Election results not found”; the page may show “Published results are unavailable for this election.”',
  },
  {
    id: 'results-contents',
    topic: 'Published results',
    exampleQuestions: ['What information appears in results?', 'How is turnout shown?'],
    answer: 'Published results show candidate counts and percentages, total valid ballots, turnout ballots over eligible voters, the winner or TIE, ballot-set hash, and finalization transaction hash.',
  },
] satisfies FaqEntry[];
