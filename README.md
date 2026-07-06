# Oura Display Live

This is the Meta Ray-Ban Display app for Oura data. It uses a Cloudflare Worker
proxy because Oura blocks direct browser/GitHub Pages API requests.

Upload the files in this folder to GitHub Pages.

## Setup

1. Deploy the Worker in `../worker`.
2. Open the app on GitHub Pages.
3. Go to Setup.
4. Enter the Worker URL and APP_PIN.
5. Save, then Refresh.

You can also open the app once with:

```text
https://yourname.github.io/oura-display/#proxy=https%3A%2F%2Foura-display-proxy.YOUR.workers.dev&pin=123456
```

The app saves only the Worker URL and PIN in browser localStorage. Your Oura
token belongs only in the Worker secret named `OURA_TOKEN`.

## Oura Token Helper

If you need a simple place for Oura to send the access token back, set your Oura
app redirect URL to:

```text
https://YOUR-GITHUB-USER.github.io/YOUR-REPO/token-helper.html
```

After approving access, copy the token shown on that page into Cloudflare with:

```powershell
npx wrangler secret put OURA_TOKEN
```
