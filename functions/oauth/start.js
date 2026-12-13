import { cookie, htmlPage, requireOAuthConfig } from "../_lib/oauth.js";

function stateValue() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

export const onRequestGet = async ({ request, env }) => {
  try {
    const config = requireOAuthConfig(env, request);
    const state = stateValue();
    const authorizationUrl = new URL(
      "https://accounts.google.com/o/oauth2/v2/auth",
    );
    authorizationUrl.searchParams.set("client_id", config.clientId);
    authorizationUrl.searchParams.set("redirect_uri", config.redirectUri);
    authorizationUrl.searchParams.set("response_type", "code");
    authorizationUrl.searchParams.set(
      "scope",
      "https://www.googleapis.com/auth/adwords",
    );
    authorizationUrl.searchParams.set("access_type", "offline");
    authorizationUrl.searchParams.set("prompt", "consent");
    authorizationUrl.searchParams.set("include_granted_scopes", "true");
    authorizationUrl.searchParams.set("state", state);

    return new Response(null, {
      status: 302,
      headers: {
        Location: authorizationUrl.toString(),
        "Set-Cookie": cookie("tb_ads_oauth_state", state, request, {
          maxAge: 600,
        }),
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return htmlPage({
      title: "OAuth configuration error",
      heading: "Google Ads connection is not configured",
      status: 500,
      body: `<section class="card error">
        <p>${String(error.message || error)}</p>
        <p class="muted">Configure the Cloudflare environment variables described in docs/GOOGLE_OAUTH_SETUP.md.</p>
        <p><a href="/trusted-buyer-lab-app/connect/">Return to connection page</a></p>
      </section>`,
    });
  }
};
