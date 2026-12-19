# Jamendo proxy

This Cloudflare Worker keeps the Jamendo `client_id` out of the desktop app. It exposes only a restricted `/v1/tracks` endpoint and a `/health` check.

## One-time deployment

1. Create a Cloudflare account and an API token with the **Edit Cloudflare Workers** template.
2. In GitHub repository settings, add these Actions secrets:
   - `CLOUDFLARE_API_TOKEN` (use the **Edit Cloudflare Workers** template)
   - `JAMENDO_CLIENT_ID`
   - `CLOUDFLARE_ACCOUNT_ID` is optional; the workflow tries to detect it automatically.
3. Run the **Deploy Jamendo proxy** workflow manually.
4. Copy the resulting `https://vibe-jamendo-proxy.<subdomain>.workers.dev` URL from the workflow log.
5. The Windows workflow uses the deployed Worker URL by default. To override it, add a `VITE_JAMENDO_PROXY_URL` Actions secret.
6. Run the **Build Windows app** workflow to create a build with the Jamendo catalog.

The proxy does not accept arbitrary URLs, exposes no credentials, limits requests per IP, and caches successful responses for five minutes.