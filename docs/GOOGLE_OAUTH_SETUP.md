# Trusted Buyer Lab Google OAuth Setup

The site includes a working OAuth entry point and Cloudflare Pages Functions:

```text
https://trustedbuyerlab.com/trusted-buyer-lab-app/connect/
https://trustedbuyerlab.com/oauth/start
https://trustedbuyerlab.com/oauth/callback
https://trustedbuyerlab.com/oauth/report
```

## Google OAuth client

Create a **Web application** OAuth client, not a Desktop client.

Authorized JavaScript origin:

```text
https://trustedbuyerlab.com
```

Authorized redirect URI:

```text
https://trustedbuyerlab.com/oauth/callback
```

## Cloudflare Pages environment variables

Add these to the production Pages project:

```text
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_REDIRECT_URI=https://trustedbuyerlab.com/oauth/callback
OAUTH_SESSION_SECRET=<long-random-secret>
GOOGLE_ADS_API_VERSION=v23
GOOGLE_ADS_LOGIN_CUSTOMER_ID=<manager account ID without hyphens>
```

Optional compatibility variable if the enabled Ads API project still requires a
developer token:

```text
GOOGLE_ADS_DEVELOPER_TOKEN=...
```

Do not put the client secret, refresh token, or session secret in source code.

## Flow

1. The user opens `/trusted-buyer-lab-app/connect/`.
2. The user clicks `Connect Google Ads`.
3. `/oauth/start` validates OAuth configuration and redirects to Google.
4. Google shows the OAuth consent screen for `Trusted Buyer Lab`.
5. `/oauth/callback` exchanges the authorization code.
6. The refresh token is encrypted with AES-GCM and placed in an HttpOnly,
   SameSite=Lax cookie.
7. `/oauth/report` refreshes the access token, lists accessible customer IDs,
   and renders last-seven-day customer metrics.

## Verification video

Use the public URL exactly as configured in Google Auth Platform. Show:

- public application page;
- `Connect Google Ads` button;
- Google OAuth consent page;
- `Trusted Buyer Lab` application name;
- `adwords` permission;
- successful authorization;
- accessible Google Ads accounts and recent metrics;
- privacy statement and revocation option.

Do not show Client Secret, Refresh Token, Access Token, or unrelated customer
data.
