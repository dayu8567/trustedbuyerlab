import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import test from "node:test";

const root = resolve(import.meta.dirname, "..");
const read = (path) => readFile(resolve(root, path), "utf8");

test("defines the required Google Ads verification identity", async () => {
  const data = await read("src/data/adsVerification.ts");
  assert.match(data, /Trusted Buyer Lab/);
  assert.match(data, /Guang'an Guang'an District Xingtuo Internet Information Service Department/);
  assert.match(data, /katnikknopinskixf676@gmail\.com/);
  assert.match(data, /https:\/\/www\.googleapis\.com\/auth\/adwords/);
  assert.match(data, /429532275527/);
});

test("all verification pages contain required legal and contact facts", async () => {
  const pages = [
    "src/pages/google-ads/index.astro",
    "src/pages/privacy/index.astro",
    "src/pages/terms/index.astro",
  ];
  for (const path of pages) {
    const source = await read(path);
    assert.match(source, /Trusted Buyer Lab/);
    assert.match(source, /AdsVerificationLayout/);
    assert.match(source, /Google Ads/);
    assert.doesNotMatch(source, /noindex/);
    assert.doesNotMatch(source, /星拓广告数据/);
  }

  const homepage = await read("src/pages/google-ads/index.astro");
  assert.match(homepage, /const title = "Trusted Buyer Lab"/);
  assert.match(homepage, /Public application information/);
  assert.match(homepage, /without an account/);
  assert.match(homepage, /Public application identity/);
  assert.match(homepage, /Google OAuth consent name/);
  assert.match(homepage, /Purpose:/);
  assert.match(homepage, /does not access Gmail, Google Drive/);
  assert.match(homepage, /do not sell, rent, or trade Google user data/i);
  assert.match(homepage, /non-consensual intimate imagery/i);
  assert.match(homepage, /Google APIs Terms of Service/);

  const privacy = await read("src/pages/privacy/index.astro");
  assert.match(privacy, /no more than 180 days/);
  assert.match(privacy, /Limited Use/);
  assert.match(privacy, /Google Tag Manager/);
  assert.match(privacy, /Quick disclosure summary/);
  assert.match(privacy, /How to delete your data/);
  assert.match(privacy, /Google APIs Terms of Service/);
  assert.match(privacy, /NCII/);
  assert.match(privacy, /non-consensual intimate imagery/i);

  const terms = await read("src/pages/terms/index.astro");
  assert.match(terms, /Prohibited use/);
  assert.match(terms, /Limitation of liability/);
  assert.match(terms, /Application identity/);
  assert.match(terms, /non-consensual intimate imagery/i);
});

test("brand verification pages are present in the sitemap", async () => {
  const sitemap = await read("src/pages/sitemap.xml.ts");
  for (const path of [
    "/google-ads/",
    "/privacy/",
    "/terms/",
    "/trusted-buyer-lab-app/",
    "/trusted-buyer-lab-app/privacy/",
    "/trusted-buyer-lab-app/terms/",
  ]) {
    assert.match(sitemap, new RegExp(path.replaceAll("/", "\\/")));
  }
});

test("support email is rendered as a single unbroken address", async () => {
  const component = await read("src/components/EmailAddress.astro");
  const styles = await read("public/styles/ads-verification.css");
  assert.match(component, /aria-hidden="true">@<\/span>/);
  assert.match(styles, /\.email-address\s*\{[^}]*white-space:\s*nowrap/s);
  assert.match(styles, /\.ads-fact > span\s*\{/);
  assert.doesNotMatch(styles, /\.email-at::after/);
});

test("dedicated verification URL uses self-contained navigation", async () => {
  const homepage = await read(
    "src/pages/trusted-buyer-lab-app/index.astro",
  );
  const privacy = await read(
    "src/pages/trusted-buyer-lab-app/privacy/index.astro",
  );
  const terms = await read(
    "src/pages/trusted-buyer-lab-app/terms/index.astro",
  );

  assert.match(homepage, /canonicalPath="\/trusted-buyer-lab-app\/"/);
  assert.match(privacy, /canonicalPath="\/trusted-buyer-lab-app\/privacy\/"/);
  assert.match(terms, /canonicalPath="\/trusted-buyer-lab-app\/terms\/"/);
});

test("Google OAuth connection entry and functions are present", async () => {
  const homepage = await read("src/pages/google-ads/index.astro");
  const connectPage = await read(
    "src/pages/trusted-buyer-lab-app/connect/index.astro",
  );
  const startFunction = await read("functions/oauth/start.js");
  const callbackFunction = await read("functions/oauth/callback.js");
  const reportFunction = await read("functions/oauth/report.js");

  assert.match(homepage, /href="\/trusted-buyer-lab-app\/connect\/"/);
  assert.match(connectPage, /Connect Google Ads/);
  assert.match(connectPage, /href="\/oauth\/start"/);
  assert.match(startFunction, /accounts\.google\.com\/o\/oauth2\/v2\/auth/);
  assert.match(startFunction, /www\.googleapis\.com\/auth\/adwords/);
  assert.match(callbackFunction, /customers:listAccessibleCustomers/);
  assert.match(reportFunction, /googleAds:search/);
});
