# Production authentication setup

This guide supersedes conflicting proxy configuration in older deployment instructions.

In Cloudflare Pages production runtime variables, set `RENDER_API_URL` to the actual HTTPS Render API origin (no `/api/v1` suffix). Set `X_ORIGIN_VERIFY` as an encrypted secret, identical to the Render API environment variable. Do not put this secret in Expo public variables or source control. Set Render `CORS_ORIGINS` to `https://sahayakpay.pages.dev` plus any approved custom origins. Keep existing database and JWT configuration unchanged. Remove obsolete production `EXPO_PUBLIC_API_URL` if not needed for other builds. Redeploy Pages after configuration changes.

From repository root: `npm run test:pages-proxy`, then `npm ci` and `npm --workspace=@sahayakpay/mobile run build:web`. Confirm `apps/mobile/dist/_worker.js` exists. Deploy using existing Pages workflow. Verify `/healthz`, `/readyz`, invalid login, valid login, refresh after reload, and logout. Native production clients still need an approved public gateway; direct Render requests cannot satisfy origin verification safely.
