import {
  decryptJson,
  escapeHtml,
  htmlPage,
  parseCookies,
  requireOAuthConfig,
} from "../_lib/oauth.js";

function googleAdsHeaders(accessToken, config, useLoginCustomerId = true) {
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json",
  };
  if (config.developerToken) {
    headers["developer-token"] = config.developerToken;
  }
  if (useLoginCustomerId && config.loginCustomerId) {
    headers["login-customer-id"] = config.loginCustomerId;
  }
  return headers;
}

async function refreshAccessToken(refreshToken, config) {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      refresh_token: refreshToken,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      grant_type: "refresh_token",
    }),
  });
  const payload = await response.json();
  if (!response.ok || !payload.access_token) {
    throw new Error(
      payload?.error_description || payload?.error || "Unable to refresh Google access.",
    );
  }
  return payload.access_token;
}

async function listAccessibleCustomers(accessToken, config) {
  const response = await fetch(
    `https://googleads.googleapis.com/${config.apiVersion}/customers:listAccessibleCustomers`,
    { headers: googleAdsHeaders(accessToken, config) },
  );
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload?.error?.message || "Unable to list Google Ads accounts.");
  }
  return (payload.resourceNames || []).map((name) =>
    String(name).replace(/^customers\//, ""),
  );
}

async function listManagedCustomers(accessToken, config) {
  if (!config.loginCustomerId) return [];
  const query =
    "SELECT customer_client.id, customer_client.descriptive_name, customer_client.currency_code, customer_client.status, customer_client.manager, customer_client.level FROM customer_client WHERE customer_client.status = 'ENABLED'";
  const response = await fetch(
    `https://googleads.googleapis.com/${config.apiVersion}/customers/${encodeURIComponent(config.loginCustomerId)}/googleAds:search`,
    {
      method: "POST",
      headers: googleAdsHeaders(accessToken, config),
      body: JSON.stringify({ query }),
    },
  );
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(
      payload?.error?.message ||
        "Unable to list customer accounts linked to the manager account.",
    );
  }
  return (payload.results || [])
    .map((row) => row.customerClient)
    .filter((customer) => customer?.id)
    .sort(
      (left, right) =>
        Number(left.level || 0) - Number(right.level || 0) ||
        String(left.id).localeCompare(String(right.id)),
    )
    .map((customer) => String(customer.id));
}

async function searchCustomer(query, customerId, accessToken, config, useLoginCustomerId) {
  const response = await fetch(
    `https://googleads.googleapis.com/${config.apiVersion}/customers/${encodeURIComponent(customerId)}/googleAds:search`,
    {
      method: "POST",
      headers: googleAdsHeaders(accessToken, config, useLoginCustomerId),
      body: JSON.stringify({ query }),
    },
  );
  const payload = await response.json();
  return { response, payload };
}

function summarize(payload) {
  const rows = payload.results || [];
  const first = rows[0]?.customer || {};
  const total = rows.reduce(
    (sum, row) => {
      const metrics = row.metrics || {};
      sum.impressions += Number(metrics.impressions || 0);
      sum.clicks += Number(metrics.clicks || 0);
      sum.cost += Number(metrics.costMicros || 0) / 1_000_000;
      sum.conversions += Number(metrics.conversions || 0);
      return sum;
    },
    { impressions: 0, clicks: 0, cost: 0, conversions: 0 },
  );
  return {
    name: first.descriptiveName || "",
    currency: first.currencyCode || "",
    ...total,
  };
}

async function fetchAccountIdentity(customerId, accessToken, config) {
  const query =
    "SELECT customer.id, customer.descriptive_name, customer.currency_code FROM customer LIMIT 1";
  const { response, payload } = await searchCustomer(
    query,
    customerId,
    accessToken,
    config,
    false,
  );
  if (!response.ok) return null;
  return summarize(payload);
}

async function fetchAccountSummary(customerId, accessToken, config) {
  if (customerId === config.loginCustomerId) {
    const identity = await fetchAccountIdentity(customerId, accessToken, config);
    return {
      customerId,
      name: identity?.name || "",
      currency: identity?.currency || "",
      impressions: 0,
      clicks: 0,
      cost: 0,
      conversions: 0,
      note: "Manager account; metrics are reported at linked customer accounts.",
    };
  }

  const metricsQuery =
    "SELECT customer.id, customer.descriptive_name, customer.currency_code, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions FROM customer WHERE segments.date DURING LAST_7_DAYS";
  let result = await searchCustomer(
    metricsQuery,
    customerId,
    accessToken,
    config,
    true,
  );
  if (!result.response.ok && config.loginCustomerId) {
    result = await searchCustomer(
      metricsQuery,
      customerId,
      accessToken,
      config,
      false,
    );
  }

  if (!result.response.ok) {
    const identity = await fetchAccountIdentity(
      customerId,
      accessToken,
      config,
    );
    return {
      customerId,
      name: identity?.name || "",
      currency: identity?.currency || "",
      impressions: 0,
      clicks: 0,
      cost: 0,
      conversions: 0,
      note:
        result.payload?.error?.message ||
        "Report unavailable for this account.",
    };
  }
  const summary = summarize(result.payload);
  return {
    customerId,
    ...summary,
    note: "",
  };
}

export const onRequestGet = async ({ request, env }) => {
  try {
    const config = requireOAuthConfig(env, request);
    const cookies = parseCookies(request);
    if (!cookies.tb_ads_session) {
      return Response.redirect(
        new URL("/trusted-buyer-lab-app/connect/", request.url),
        302,
      );
    }
    const session = await decryptJson(
      cookies.tb_ads_session,
      config.sessionSecret,
    );
    const accessToken = await refreshAccessToken(
      session.refreshToken,
      config,
    );
    const accessibleCustomerIds = await listAccessibleCustomers(
      accessToken,
      config,
    );
    let managedCustomerIds = await listManagedCustomers(accessToken, config);
    managedCustomerIds = managedCustomerIds.filter(
      (customerId) => customerId !== config.loginCustomerId,
    );
    const reportingCustomerIds = [
      ...(config.loginCustomerId ? [config.loginCustomerId] : []),
      ...(managedCustomerIds.length
        ? managedCustomerIds
        : accessibleCustomerIds),
    ];
    const accounts = await Promise.all(
      [...new Set(reportingCustomerIds)].slice(0, 10).map((customerId) =>
        fetchAccountSummary(customerId, accessToken, config),
      ),
    );
    const rows = accounts
      .map(
        (account) => `<tr>
          <td>${escapeHtml(account.customerId)}</td>
          <td>${escapeHtml(account.name || "—")}</td>
          <td>${escapeHtml(
            account.currency
              ? `${account.cost.toFixed(2)} ${account.currency}`
              : account.cost.toFixed(2),
          )}</td>
          <td>${account.impressions.toLocaleString("en-US")}</td>
          <td>${account.clicks.toLocaleString("en-US")}</td>
          <td>${account.conversions.toFixed(2)}</td>
          <td>${escapeHtml(account.note || "")}</td>
        </tr>`,
      )
      .join("");

    return htmlPage({
      title: "Google Ads report",
      heading: "Trusted Buyer Lab Google Ads report",
      body: `<section class="card">
        <p>This report demonstrates the connected Google Ads API account access. Metrics cover the last seven days.</p>
        <table>
          <thead><tr><th>Customer</th><th>Account</th><th>Cost</th><th>Impressions</th><th>Clicks</th><th>Conversions</th><th>Notes</th></tr></thead>
          <tbody>${rows || `<tr><td colspan="7">No accessible accounts were returned.</td></tr>`}</tbody>
        </table>
        <div class="actions">
          <a class="button secondary" href="/trusted-buyer-lab-app/">Back to application information</a>
          <a class="button secondary" href="https://myaccount.google.com/permissions" rel="noopener">Revoke Google access</a>
        </div>
      </section>`,
    });
  } catch (error) {
    return htmlPage({
      title: "Google Ads report unavailable",
      heading: "Google Ads report unavailable",
      status: 400,
      body: `<section class="card error">
        <p>${escapeHtml(error.message || error)}</p>
        <p><a class="button" href="/trusted-buyer-lab-app/connect/">Reconnect Google Ads</a></p>
      </section>`,
    });
  }
};
