# EcoFusion authentication flow

1. Unauthenticated users see **Sign in** in the navbar; mobile also shows **Register**.
2. Sign-in uses a single user gesture for Google popup and prevents duplicate Google launches.
3. Existing FRANKEY accounts are looked up before registration is allowed to continue. A completed account returns `ACCOUNT_EXISTS` with a clear sign-in message.
4. New identities stay provisional while the customer completes the FRANKEY form. For email/password, Firebase stores the provisional authentication identity so the verification email can be sent; this does not create a FRANKEY `User`, `Customer`, linked identity, consent row or backend session.
5. Google and phone registration use read-only identity checks first. They do not create a FRANKEY customer or backend session while profile details and consent are still incomplete.
6. Profile data is held in the registration form until the customer has supplied the required profile details, verified one contact channel (SMS to the phone or a six-digit email code) and accepted the privacy policy and terms.
7. Email verification codes are short-lived, salted-hash only, rate-limited per identity and expire after ten minutes. They are sent through Resend's HTTPS API when `RESEND_API_KEY` and `RESEND_FROM_EMAIL` are configured.
8. The final `POST /api/v1/auth/registration/complete` request verifies the Firebase identity plus the selected phone/email challenge, then creates the FRANKEY user, customer, identity link and consent together in one database transaction. Only after that transaction succeeds is a backend session issued.
9. Leaving or cancelling the onboarding form does not create a FRANKEY customer record. The provisional Firebase identity can be used to resume the verification/onboarding flow.
10. Customer sign-in only opens an existing FRANKEY account. A Firebase identity without a completed FRANKEY profile is routed to `/complete-account`; it is not silently converted into an active customer account.
11. Google profile photo is used when Firebase provides `photoURL`; otherwise initials are shown.
12. Sensitive provider linking is only possible from an authenticated account using Firebase's provider-linking flow.
13. Production transactional email uses Resend's HTTPS API. Configure `RESEND_API_KEY` and a sender address on a verified domain as `RESEND_FROM_EMAIL`; the UI enables email-code verification only after both are present.


## Administrator authentication (separate from customers)

- `/admin/login` uses an independent username/password credential stored as PBKDF2-SHA256 hashes in `admin_credentials`; it does not render Google or customer email login.
- Provision the first admin from a trusted backend shell with `python setup_admin.py`. A high-entropy recovery code is printed once and must be stored offline.
- Recovery requires the username plus the current recovery code and a new 14+ character password. A successful recovery rotates the recovery code and revokes active admin sessions.
- Login/recovery endpoints have process-level IP throttling; credential records also lock after repeated failures. Use HTTPS and edge rate limiting in production.
- The legacy `ADMIN_EMAILS` role grant is removed, and `current_session` rejects legacy admin users unless they have a dedicated local admin credential.


## Notifications and administrator limits

- Reservation submissions and contact inquiries create in-app admin notifications in the same database transaction as the source record.
- The administrator's Notifications module is an in-app inbox. It does not request browser notification permission or display a recurring device-activation prompt.
- Reservation status changes create a customer in-app notification and dispatch a transactional email when Resend is configured.
- Configure `ADMIN_NOTIFICATION_EMAILS` when the administrator should also receive transactional email alerts. Keep the VAPID variables empty unless browser push is deliberately enabled as a separate, tested feature.
- The backend caps provisioned local admin credentials at five. Provision additional seats only through the trusted environment bootstrap; never expose admin account creation publicly.
- Cloudflare edge limits protect the public API, customer authentication, contact form, booking creation and the standalone admin API before requests reach the backend.
