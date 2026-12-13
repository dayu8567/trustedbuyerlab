import {
  cookie,
  encryptJson,
  escapeHtml,
  htmlPage,
  parseCookies,
  requireOAuthConfig,
} from "../_lib/oauth.js";

function googleAdsHeaders(accessToken, config) {
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json",
  };
  if (config.developerToken) {
    headers["developer-token"] = config.developerToken;
  }
  if (config.loginCustomerId) {
    headers["login-customer-id"] = config.loginCustomerId;
  }
  return headers;
}

async function listAccessibleCustomers(accessToken, config) {
  const response = await fetch(
    `https://googleads.googleapis.com/${config.apiVersion}/customers:listAccessibleCustomers`,
    { headers: googleAdsHeaders(accessToken, config) },
  );
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(
      payload?.error?.message || `Google Ads API returned ${response.status}.`,
    );
  }
  return (payload.resourceNames || []).map((name) =>
    String(name).replace(/^customers\//, ""),
  );
}

export const onRequestGet = async ({ request, env }) => {
  const url = new URL(request.url);
  const error = url.searchParams.get("error");
  if (error) {
    return htmlPage({
      title: "Google Ads authorization cancelled",
      heading: "Google Ads authorization was not completed",
      status: 400,
      body: `<section class="card error">
        <p>${escapeHtml(error)}</p>
        <p><a class="button" href="/trusted-buyer-lab-app/connect/">Try again</a></p>
      </section>`,
    });
  }

  try {
    const config = requireOAuthConfig(env, request);
    const cookies = parseCookies(request);
    const state = url.searchParams.get("state") || "";
    const code = url.searchParams.get("code") || "";
    if (!code || !state || state !== cookies.tb_ads_oauth_state) {
      throw new Error("Invalid or expired OAuth state. Start the connection again.");
    }

    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: config.clientId,
        client_secret: config.clientSecret,
        redirect_uri: config.redirectUri,
        grant_type: "authorization_code",
      }),
    });
    const token = await tokenResponse.json();
    if (!tokenResponse.ok || !token.access_token) {
      throw new Error(token?.error_description || token?.error || "Token exchange failed.");
    }
    if (!token.refresh_token) {
      throw new Error(
        "Google did not return a refresh token. Revoke the app authorization and connect again.",
      );
    }

    const customerIds = await listAccessibleCustomers(token.access_token, config);
    const encryptedSession = await encryptJson(
      {
        refreshToken: token.refresh_token,
        connectedAt: new Date().toISOString(),
      },
      config.sessionSecret,
    );

    const rows = customerIds
      .map(
        (customerId) =>
          `<tr><td><code>${escapeHtml(customerId)}</code></td></tr>`,
      )
      .join("");
    const list = customerIds.length
      ? `<table><thead><tr><th>Accessible Google Ads customer ID</th></tr></thead><tbody>${rows}</tbody></table>`
      : `<p>No accessible Google Ads customer accounts were returned.</p>`;

    const headers = new Headers({
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    });
    headers.append(
      "Set-Cookie",
      cookie("tb_ads_session", encryptedSession, request, {
        maxAge: 15_552_000,
      }),
    );
    headers.append(
      "Set-Cookie",
      cookie("tb_ads_oauth_state", "", request, { maxAge: 0 }),
    );

    const page = htmlPage({
      title: "Google Ads connected",
      heading: "Google Ads connected successfully",
      body: `<section class="card success">
        <p>Google OAuth authorization completed. The following Google Ads customer accounts are accessible:</p>
        ${list}
        <div class="actions">
          <a class="button" href="/oauth/report">Open Google Ads report</a>
          <a class="button secondary" href="/trusted-buyer-lab-app/">Back to application information</a>
        </div>
        <p class="muted">The refresh token is stored only in an encrypted, HttpOnly cookie. Revoke access at any time from your Google Account permissions.</p>
      </section>`,
    });
    const body = await page.text();
    return new Response(body, { status: 200, headers });
  } catch (error) {
    return htmlPage({
      title: "Google Ads connection failed",
      heading: "Google Ads connection failed",
      status: 400,
      body: `<section class="card error">
        <p>${escapeHtml(error.message || error)}</p>
        <p><a class="button" href="/trusted-buyer-lab-app/connect/">Try connecting again</a></p>
      </section>`,
    });
  }
};
