# EcoFusion authentication flow

1. Unauthenticated users see **Sign in** in the navbar; mobile also shows **Register**.
2. Sign-in uses a single user gesture for Google popup and prevents duplicate Google launches.
3. Existing FRANKEY accounts are looked up before registration is allowed to continue. A completed account returns `ACCOUNT_EXISTS` with a clear sign-in message.
4. New identities stay provisional while the customer completes the FRANKEY form. For email/password, Firebase stores the provisional authentication identity so the verification email can be sent; this does not create a FRANKEY `User`, `Customer`, linked identity, consent row or backend session.
5. Google and phone registration use read-only identity checks first. They do not create a FRANKEY customer or backend session while profile details and consent are still incomplete.
6. Profile data is held in the registration form until the customer has supplied the required profile details, verified the phone number and accepted the privacy policy and terms.
7. The final `POST /api/v1/auth/registration/complete` request verifies the Firebase identity and phone claim, then creates the FRANKEY user, customer, identity link and consent together in one database transaction. Only after that transaction succeeds is a backend session issued.
8. Leaving or cancelling the onboarding form does not create a FRANKEY customer record. The provisional Firebase identity can be used to resume the verification/onboarding flow.
9. Customer sign-in only opens an existing FRANKEY account. A Firebase identity without a completed FRANKEY profile is routed to `/complete-account`; it is not silently converted into an active customer account.
10. Google profile photo is used when Firebase provides `photoURL`; otherwise initials are shown.
11. Sensitive provider linking is only possible from an authenticated account using Firebase's provider-linking flow.
12. Production welcome-email delivery requires a configured transactional email provider; the UI never claims that a welcome email was sent when one is not configured.


## Administrator authentication (separate from customers)

- `/admin/login` uses an independent username/password credential stored as PBKDF2-SHA256 hashes in `admin_credentials`; it does not render Google or customer email login.
- Provision the first admin from a trusted backend shell with `python setup_admin.py`. A high-entropy recovery code is printed once and must be stored offline.
- Recovery requires the username plus the current recovery code and a new 14+ character password. A successful recovery rotates the recovery code and revokes active admin sessions.
- Login/recovery endpoints have process-level IP throttling; credential records also lock after repeated failures. Use HTTPS and edge rate limiting in production.
- The legacy `ADMIN_EMAILS` role grant is removed, and `current_session` rejects legacy admin users unless they have a dedicated local admin credential.
