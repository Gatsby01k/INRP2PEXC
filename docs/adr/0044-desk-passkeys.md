# ADR 0044 — Face ID on the desk: passkeys to sign in and confirm, and the desk as an app

Status: **Proposed** — owner's brief of 2026-12-02: "I'm sick of typing the authenticator code to get into the desk",
and "I want to run the whole project from my phone and my PC, like an app". Step one of four of the owner's plan
(passkeys and the installable desk → the Control screen → owner push → the release pipeline, ADR 0043). **Migration
0064**, schema 64, error code IX151. Nothing of a deal, the ledger, a price or a permission changes.

## 1. Context

Every desk sign-in is a password and then a six-digit code from an authenticator app, and every ⧗ action (a payout, a
destination change, a switch) asks for a fresh code when the last one is older than ten minutes. On a phone that is
two apps and a race against the code's 30 seconds, many times a day, for the one person who runs the desk. The desk is
also only a browser tab: nothing on the phone's home screen or the computer's dock opens it.

A passkey answers both. It is a key pair the operator's own device makes — iPhone and Mac (Face ID, Touch ID), Android,
Windows Hello, a security key — whose private half never leaves the device and is only used after the device has
checked the face, the finger or its PIN. The desk keeps the public half and checks a signature over a challenge it
issued. It is phishing-proof by construction: the browser binds it to the desk's own host.

## 2. Decision

### 2.1 Passkeys, checked by the desk itself (`identity/auth/webauthn.ts`)
The relying party's half of WebAuthn, kept to what the desk asks for, with nothing but Node's crypto (no new dependency,
docs/DEPENDENCIES.md):
- **Attestation `none`.** No device maker's statement is trusted; `fmt` and `attStmt` are read past. A passkey is whatever
  key the operator's own device made while they were signed in and had just confirmed (§2.2).
- **User verification required** in every ceremony (UP and UV flags). A key that only proves a tap is refused: it would
  be one factor, not two.
- **ES256 and RS256** (P-256; 2048-bit RSA at least, for older Windows Hello).
- **Checked:** the client data's type, challenge and origin (exactly the desk's; a cross-origin or framed ceremony is
  refused), the RP id hash (the desk's host), the flags, the signature over `authenticatorData ‖ SHA-256(clientDataJSON)`,
  and the signature counter — when either side counts, it must move forward (a clone signs with an old one). Synced
  passkeys keep it at 0.
- **The challenge** is 32 random bytes, lives five minutes, is spent by the first answer, and is bound to what asked for
  it: the session (adding a device, confirming) or, to sign in, a signed cookie of the browser that asked.
- **Discoverable** passkeys: the device offers the operator's passkey without an email typed first. The user handle is the
  operator's UUID as 16 bytes — never the email.
- Every failure is one word (`MALFORMED`, `CHALLENGE`, `ORIGIN`, `RP_ID`, `USER_VERIFICATION`, `SIGNATURE`, `COUNTER`, …)
  for the audit trail; the page always hears the same sentence.

### 2.2 Adding a device
`POST /api/auth/passkey/register-options` and `/passkey/register` (Better Auth endpoints of the operator auth,
`identity/auth/passkeys.ts`). They need a **live desk session** — the guard's own conditions: operator, active, not idle,
authenticator enrolled, signed in with the code or a passkey — **and a confirmation in the last ten minutes** by the
authenticator or by a passkey the operator still has. Right after signing in with the code that is the sign-in itself, so
the desk offers it there, once ("Next time, just Face ID" — "Not now" is remembered for a month). Later: the account
menu, **Face ID & passkeys**. At most ten per operator. The desk keeps the public key as a JWK, the credential id, the
counter, whether it is synced, and a name (the device's, or the operator's own words).

The browser remembers, in its own storage and as no secret, that a passkey worked on it — and which one, when the device
itself answered (`authenticatorAttachment: 'platform'`; a phone shown a QR code or a security key is not "this device").
The sign-in page then offers the passkey first; the sheet marks that passkey **This device** and, instead of an add
button, says it is on here. Once that passkey is no longer in the operator's list, the browser forgets it.

### 2.3 Signing in
`/passkey/sign-in-options` and `/passkey/sign-in`: the passkey alone opens a desk session — the device the operator holds
and the face or finger that unlocked it are the two factors. The session is recorded as opened by `PASSKEY`
(`auth_session.sign_in_method`, `sign_in.method`), confirmed by `PASSKEY` (`step_up_verification`), audited
(`session.login_passkey`) and kept in the sign-ins with its address. Better Auth's session guard decides again whether
the user may hold a desk session. Everything else about a desk session is unchanged: 30 minutes idle, 12 hours absolute,
`SameSite=Strict` host-only cookies. The sign-in page offers it first once this browser has used one, and in the email
field's own suggestions everywhere (conditional mediation).

The authenticator stays mandatory: every operator still enrols it, it still signs in on any device, and it is the way
back in when a phone is lost. A desk session still needs the authenticator to be enrolled (`MFA_ENROLLMENT_REQUIRED`).

### 2.4 Confirming
`/passkey/confirm-options` and `/passkey/confirm`: a fresh passkey signature in this session is a fresh confirmation, as a
fresh code is (`guard.ts` `step_up_fresh`, `authorize.ts` `hasFreshStepUp`). The step-up prompt asks the desk for a
challenge as it opens, so the press on **Confirm with Face ID** reaches the device while it is still the person's own
gesture (Safari requires one); the code stays under it. A passkey only confirms its own operator's session; it opens no
new session.

### 2.5 Removing a device
`/passkey/remove` needs the same fresh confirmation, deletes the passkey and **ends every other session a passkey
opened** — a lost phone's session ends with it. Once an operator has no passkey left, a confirmation a passkey gave no
longer counts anywhere.

### 2.6 The browser lets the desk ask
The `Permissions-Policy` header denied `publickey-credentials-get` on every host. On the desk host it is now
`publickey-credentials-get=(self)` and `publickey-credentials-create=(self)` — the desk's own origin, and nothing it could
frame (it frames nothing). The client app and the public site keep both denied.

### 2.7 The desk as an app
`/manifest.webmanifest` on the desk host is the desk's own — "INRP2P Desk", short name **Desk**, opening at `/` (Today) —
answered without a session; it names nothing about the business and offers no shortcut into it. Its icons are the client
app's turned round (`apps/web/scripts/desk-icons.ts`): the mark in orange on ivory, so the desk and the exchange never
look like one app side by side. On an iPhone: Share → Add to Home Screen ("Desk", its own icon, the brand's launch
picture). On a Mac or a PC: Chrome or Edge offer Install; Safari, File → Add to Dock. No service worker yet: the owner's
push notifications (step three) bring it.

### 2.8 The database (migration 0064)
- `auth_passkey`: the public key (a JWK of P-256 or RSA, never a private member), algorithm, counter (unsigned 32-bit),
  transports, synced flag, name; unique credential id. Only an **active operator** holds one, and a passkey's key is
  **never changed** — remove it and add the device again (IX151).
- `PASSKEY` joins `auth_session.sign_in_method` (operator sessions only), `sign_in.method` and
  `step_up_verification.method`.

## 3. What it does not do
- **No passkeys for clients.** The client app keeps email codes, Telegram and the authenticator (ADR 0026); its host still
  denies the browser capability.
- **No recovery by passkey.** A passkey never resets a password or the authenticator; losing every device means the
  authenticator, as before.
- **No trust in device makers.** Attestation is not asked for; nothing is decided by a device's model.
- **The authenticator is not retired**, and no step-up rule is loosened: a passkey counts exactly where a fresh code does.

## 4. Release
Migration 0064 adds a table and widens three checks: code at 63 works on it unchanged. The schema check is exact, so
the web and the worker at 64 follow the migration straight away, as with every migration — the release pipeline
(ADR 0043) does exactly that after the owner's Approve (DEPLOYMENT §38). No configuration, secret or switch: the desk
offers Face ID to whoever signs in once it is live.

## 5. Tests
- `identity/test/webauthn.unit.test.ts`: a software authenticator (Node's crypto) through both ceremonies on ES256 and
  RS256, and every refusal — challenge, origin, RP id, type, UP, UV, cross-origin, counter, signature, a key off the
  curve, an algorithm the desk does not take, malformed CBOR.
- `identity/test/passkeys.int.test.ts` (PostgreSQL 18): adding after the code, refused to a password-only session, a stale
  confirmation, an operator without an authenticator; signing in alone, recorded as `PASSKEY`, opening ⧗ actions for ten
  minutes; a replayed answer, another browser's challenge, an unknown key, a disabled operator, a tap without UV;
  confirming without a new session; another operator's passkey; removal ending the passkey's sessions and its
  confirmations; IX151.
- `apps/web/test/headers.unit.test.ts`, `surface.unit.test.ts`: the desk alone may ask for a passkey; its manifest is public.
