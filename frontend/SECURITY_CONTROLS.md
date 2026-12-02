# FRANKEY Rentals Car — security controls

This document records the controls currently implemented in the public and administrator Workers. It is an operational record, not a claim that the service is impossible to attack.

## Public website

- Production browser API calls use the same origin (/api/v1) so requests pass through the public Cloudflare Worker.
- The public Worker rejects /admin, /admin.html, /login and all /api/v1/admin/* paths.
- The Worker sets browser security headers, disables caching for API responses, and adds noindex to blocked private paths.
- Cloudflare rate-limit bindings currently set 90 API requests per minute, 10 customer-authentication requests per minute, 5 contact submissions per minute per IP, and 5 bookings per minute per session plus 8 per minute per IP. The rate limits are approximate and eventually consistent, not a global hard quota.

## Separate administrator portal

- The admin application is a separate Vite entry (admin.html) and a separate Worker configured by wrangler.admin.jsonc.
- The current Worker hostname is frankey-rentals-admin.frankeyrcs.workers.dev.
- The admin Worker serves only the admin entry, its assets and an allowlist of admin/session API routes. It does not proxy customer API routes.
- Admin login and recovery are limited to 5 attempts per IP/account name and 10 attempts per IP per 60-second window. Account names and session tokens are hashed before they are used as rate-limit keys. The admin and public Workers share the admin-auth and general API rate-limit namespaces.
- The admin site sends X-Robots-Tag: noindex, nofollow; this is an indexing instruction, not an authentication mechanism.
- Access to admin data must continue to be checked by backend session and role guards. The separate URL and hidden UI are not substitutes for server authorization.

## Limits and remaining hardening

Cloudflare Workers Rate Limiting bindings are approximate and local to each Cloudflare location. Counters are eventually consistent, so traffic can temporarily exceed the configured threshold; this is not a strict worldwide quota. The current IP key can also combine people who share a network address. A strict global limit would require a centralized limiter such as Durable Objects or a server-side shared store.

These limits protect traffic routed through the Workers. The Render service remains separately addressable by its own hostname. A private EDGE_GATE_SECRET gate has been added to the backend and both Workers: it only becomes active when the same high-entropy secret is installed in Render and as a secret binding on both Cloudflare Workers. Verify that secret is present and both deployments are live before claiming direct-origin bypass is blocked. Signed Square/Persona webhooks and the minimal health endpoint are intentionally exempt; webhooks still require their provider signatures.

Firebase App Check enforcement and Cloudflare Turnstile are not active until their production site keys/secrets are provisioned and verified. Do not claim CAPTCHA verification is active until then. Do not claim CAPTCHA verification is active until those credentials are installed and verified.

## Operational expectations

- Keep ef_session HTTP-only and Secure in production and continue enforcing CSRF checks on state-changing requests.
- Keep administrator passwords and recovery codes out of the frontend, source control and support messages.
- Review 429 responses and Worker logs after deployment. Adjust thresholds only after checking legitimate traffic patterns.
- Validate the public site and admin portal independently after every Cloudflare deployment.

## Pre-domain production closeout

- Disable Worker preview URLs on both public and administrator Workers; leave only their current primary workers.dev hostnames enabled until the customer domain is attached.
- After the domain is purchased and a Cloudflare zone exists, configure DNS, TLS Full (strict), WAF managed rules, bot controls, and the canonical HTTPS redirect.
- Keep the backend origin gate secret only in Render and the two Worker secret bindings. Never expose it in Vite environment variables or browser code.
- Use the exact public and admin hostnames in the backend CORS origin list. Add the final branded domain and admin host only after they exist.
- Run a real payment, identity, email, account, reservation, and restore drill before accepting customers.
