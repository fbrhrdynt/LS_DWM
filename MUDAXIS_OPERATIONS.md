# MudAxis administrator operations

The Admin Operations page is `/settings/system`. It requires the existing MASTER role. Every POST is protected by the application's session CSRF check. SMTP actions are limited to five requests per administrator every 15 minutes, verification-code attempts to ten, and backups to two.

## Email

SMTP credentials remain in the existing protected server configuration. No credential is rendered or logged by the new actions. The existing account schema has no verified-email indicator, so administrator testing requires a separate ownership proof. Send a verification email, enter its six-digit code within 15 minutes, then select Test SMTP Email. The proof is bound to the current user ID and exact email address. Changing the account email invalidates that proof. `smtp_email_verifications` is an additive table; no business records or accounts are migrated.

Verification and test success/failure are recorded in the existing audit log. Successful send means the configured mail server accepted the message; final inbox delivery is not claimed. An administrator must check the mailbox. No production test message was sent during implementation.

## Local encrypted backups

New operation backups live under `backups/mudaxis-operations`, a directory with mode 0700, with individual archive/metadata files mode 0600. No download route or public URL is created. Existing backup files are preserved.

Each operation uses Node's SQLite online-backup API, checks the resulting snapshot with SQLite `quick_check`, copies source/application dependencies manifests and uploaded assets, generates a per-file SHA-256 manifest and verifies it. A ZIP stream is encrypted with AES-256-GCM. The encrypted file is decrypted into a hash sink to verify authentication and byte integrity before success is recorded. Metadata records the encrypted file SHA-256, size, timestamps and result. Uploads are copied during the operation; this is not a filesystem-wide transaction with concurrent upload changes.

Uploads are hashed before the database snapshot and again after copying. The copied upload set must have the same paths, sizes and SHA-256 contents. Detected changes fail the operation with a retry instruction rather than recording success. This detects concurrent changes during the copy window, but does not constitute a filesystem-wide transaction.

The automatically generated 32-byte encryption key is `storage/.mudaxis-backup.key`, mode 0600, excluded from Git and backup archives. A server administrator must preserve a separate private copy of this key. Losing the key makes encrypted archives unrecoverable. Existing server `.env` credentials are also excluded and must be preserved separately. The backup includes package-lock.json rather than node_modules.

### Recovery

1. Preserve the current application, database, uploads, `.env` and encryption key before any restore.
2. Compare the archive SHA-256 with its private JSON metadata.
3. Decrypt into a new private ZIP path: `node scripts/decrypt-operations-backup.js ARCHIVE.zip.enc KEY_FILE NEW_PRIVATE_OUTPUT.zip`. The tool authenticates the archive and refuses to overwrite an existing output.
4. Extract the ZIP to a new private directory. Run `npm run backup:verify -- EXTRACTED_DIRECTORY` and inspect the contained source, manifest and database. No restore is performed by decryption.
5. Stop only the DWM PM2 process. Restore source as needed, keep the production `.env`, and use the existing verified-directory restore workflow: `npm run backup:restore -- EXTRACTED_DIRECTORY --apply`. The existing tool makes a pre-restore safety copy and refuses an active nonempty WAL. The extracted snapshot has `data/dwm.sqlite` and `storage/uploads` in its root.
6. Install locked dependencies if required, start only DWM, and verify health, login and representative records. Never copy a raw SQLite file over a running database.

## files.febro.id integration

Inspected the deployed `/opt/febro-files/INTEGRATION.md` and `/opt/febro-files/src/server.mjs` read-only. Files has a binary upload browser API requiring its verified SSO session plus origin checks. The service bridge `/api/integrations/v1/files` authenticates only `service:febro-profile` and `service:febro-one`, with restricted document kinds and owner scopes. Neither identity authorizes DWM backups. The old DWM WebDAV client is not a compatible Files service integration.

Remote backup is therefore explicitly unavailable. No endpoint was invented, no unrelated service credentials were reused, no authentication bypass was attempted, and the Files application was not modified. Supporting remote backup requires a dedicated MudAxis service identity/token, private backup upload and metadata/download permissions, a documented allowed backup kind, size/quota policy, and authenticated SHA-256 verification. Those changes must be authorized and implemented in Files before enabling upload here. Local backup remains functional.

## Verification

`node scripts/operations-check.js` uses an isolated temporary database and filesystem. It verifies email challenge proof, changed-email invalidation, backup modes, archive decryption and ZIP integrity, retained database/upload content, credential/key exclusion, and corrupted archive rejection. It sends no email and creates no production records.
