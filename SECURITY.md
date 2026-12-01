# Security

## What this repository does not contain

- No API keys, Bearer tokens, VAPID private keys, Twilio credentials, Resend keys or
  GitHub PATs.
- No Frontier session cookie. The working copy's `.dev.vars` (which held one, including a
  session JWT carrying an email address) is excluded by `.gitignore` and is not present in
  this repository at any commit.
- No Cloudflare account identifiers. The KV namespace id appears as
  `REPLACE_WITH_YOUR_KV_NAMESPACE_ID`.
- No personal email, phone number, GitHub handle or account name. See
  `docs/security-and-redaction.md` for the exact substitutions.
- No `.sweep/` captures, no `.dry/` scratch directory, no device screen recordings, no
  APKs, no Android signing keystore.

## The deployed system, described without exposing it

The live deployment is protected by one long random bearer token in the path
(`/s/<TOKEN>`), with a separate write token for `POST /api/ingest` and a digest of the
board exposed at a public token-free path. It is a single-user tool; that is the whole
authorisation model, and `docs/architecture.md` §7 is honest about where it is thin.

## The return channel

`inbox/` accepts pasted text from the reviewer. `tools/ingest-response.mjs` has no network
access, executes nothing it reads, and refuses blocks containing JWT-shaped, cookie-shaped or
`*_TOKEN=`-shaped strings; it warns on long hex strings and `*.workers.dev` hostnames. That is a
backstop, not a guarantee — an unfiled paste belongs in `inbox/_raw/`, which is git-ignored, and
a filed response is public the moment it is committed. Read it before pushing it.

## Reporting

This is a personal project with no bug bounty and no support commitment. If you believe
you have found something that exposes the owner's data — rather than a design weakness in
the code, which is welcome in review — open an issue that describes the class of problem
**without** the exploit detail, and the owner will make contact.

Review commentary on the *design* is not a security report and is wanted; see
`docs/questions-for-review.md`. Send it in the `inbox/` block format so it survives.
