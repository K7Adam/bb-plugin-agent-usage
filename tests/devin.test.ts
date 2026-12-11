import assert from "node:assert/strict";
import test from "node:test";

import { devinCredentialPaths, mapDevinUserStatus, parseDevinCredentials, readDevinUsage } from "../src/collectors/devin.ts";

// The day before the daily reset in proStatus.
const PRO_NOW = Date.parse("2026-10-19T12:00:00Z");

const proStatus = {
  userStatus: {
    email: "dev@example.com",
    planStatus: {
      planInfo: { planName: "Pro", billingStrategy: "BILLING_STRATEGY_QUOTA" },
      dailyQuotaRemainingPercent: 34,
      weeklyQuotaRemainingPercent: 67,
      dailyQuotaResetAtUnix: "1792483200",
      weeklyQuotaResetAtUnix: "1792915200",
    },
  },
};

test("parses the two credential keys and ignores the rest", () => {
  const credentials = parseDevinCredentials(
    'windsurf_api_key = "devin-abc"\napi_server_url = "https://server.codeium.com/"\ndevin_api_url = "https://api.devin.ai"\n',
  );
  assert.deepEqual(credentials, { apiKey: "devin-abc", apiServerUrl: "https://server.codeium.com" });
});

test("defaults the server and refuses non-https servers", () => {
  assert.equal(parseDevinCredentials('windsurf_api_key = "k"')?.apiServerUrl, "https://server.codeium.com");
  assert.equal(parseDevinCredentials('windsurf_api_key = "k"\napi_server_url = "http://evil.test"'), null);
  assert.equal(parseDevinCredentials('api_server_url = "https://server.codeium.com"'), null);
});

test("maps daily and weekly quota to used percent with reset times", () => {
  const result = mapDevinUserStatus(proStatus, PRO_NOW);
  assert.equal(result.supported, true);
  if (!result.supported || result.usage.status !== "ok") assert.fail("expected ok usage");
  assert.equal(result.usage.planLabel, "Pro");
  assert.equal(result.usage.accountEmail, "dev@example.com");
  assert.deepEqual(
    result.usage.windows.map((window) => [window.kind, window.usedPercent, window.resetsAt]),
    [
      ["daily", 66, "2026-10-20T08:00:00.000Z"],
      ["weekly", 33, "2026-10-25T08:00:00.000Z"],
    ],
  );
});

test("an omitted percent with a reset time means nothing is left", () => {
  const status = structuredClone(proStatus);
  delete (status.userStatus.planStatus as Record<string, unknown>).weeklyQuotaRemainingPercent;
  const result = mapDevinUserStatus(status, PRO_NOW);
  if (!result.supported || result.usage.status !== "ok") assert.fail("expected ok usage");
  assert.equal(result.usage.windows[1]?.usedPercent, 100);
});

test("skips quotas without a reset time or hidden by the plan", () => {
  const result = mapDevinUserStatus({
    userStatus: {
      planStatus: {
        planInfo: { planName: "Max", hideDailyQuota: true },
        dailyQuotaResetAtUnix: "1792483200",
        weeklyQuotaRemainingPercent: 10,
      },
    },
  });
  if (!result.supported || result.usage.status !== "ok") assert.fail("expected ok usage");
  assert.deepEqual(result.usage.windows, []);
});

test("reports an error when the response has no plan status", () => {
  const result = mapDevinUserStatus({ userStatus: {} });
  assert.equal(result.supported && result.usage.status, "error");
});

const credentials = async () => ({ apiKey: "devin-abc", apiServerUrl: "https://server.codeium.com" });
const respond = (response: () => Response | Promise<Response>) => (async () => response()) as typeof fetch;
const statusOf = (result: Awaited<ReturnType<typeof readDevinUsage>>) => (result.supported ? result.usage.status : "unsupported");
const messageOf = (result: Awaited<ReturnType<typeof readDevinUsage>>) =>
  result.supported && result.usage.status === "error" ? result.usage.message : null;

test("a rejected key reads as expired", async () => {
  for (const status of [401, 403]) {
    const result = await readDevinUsage(respond(() => new Response("{}", { status })), credentials);
    assert.equal(statusOf(result), "expired", String(status));
  }
});

test("missing credentials read as not signed in without a request", async () => {
  let requests = 0;
  const result = await readDevinUsage(
    respond(() => {
      requests += 1;
      return new Response("{}");
    }),
    async () => null,
  );
  assert.equal(statusOf(result), "unauthenticated");
  assert.equal(requests, 0);
});

test("server errors, network errors and invalid JSON read as errors", async () => {
  const server = await readDevinUsage(respond(() => new Response("{}", { status: 500 })), credentials);
  assert.equal(messageOf(server), "Devin usage request failed (HTTP 500).");
  const network = await readDevinUsage(respond(() => Promise.reject(new Error("ECONNRESET"))), credentials);
  assert.equal(messageOf(network), "Devin usage request failed: ECONNRESET");
  const invalid = await readDevinUsage(respond(() => new Response("not json")), credentials);
  assert.equal(messageOf(invalid), "Devin returned invalid usage information.");
});

test("sends the key to the configured server and maps the answer", async () => {
  let requested: { url: string; body: unknown } | null = null;
  const fakeFetch = (async (url: string, init: RequestInit) => {
    requested = { url, body: JSON.parse(String(init.body)) };
    return new Response(JSON.stringify(proStatus));
  }) as unknown as typeof fetch;
  const result = await readDevinUsage(fakeFetch, credentials);
  assert.equal(statusOf(result), "ok");
  assert.equal(
    requested!.url,
    "https://server.codeium.com/exa.seat_management_pb.SeatManagementService/GetUserStatus",
  );
  assert.equal((requested!.body as { metadata: { apiKey: string } }).metadata.apiKey, "devin-abc");
});

test("credential paths per platform", () => {
  const env = { APPDATA: "C:/Users/me/AppData/Roaming", XDG_DATA_HOME: "/xdg" };
  assert.deepEqual(
    devinCredentialPaths(env, "/home/me", "linux").map((file) => file.replaceAll("\\", "/")),
    ["/xdg/devin/credentials.toml", "/home/me/.local/share/devin/credentials.toml"],
  );
  assert.equal(
    devinCredentialPaths(env, "/home/me", "win32")[0]?.replaceAll("\\", "/"),
    "C:/Users/me/AppData/Roaming/devin/credentials.toml",
  );
});

test("reads credentials.toml as TOML: comments, both quote styles, top-level keys only", () => {
  const expected = { apiKey: "devin-abc", apiServerUrl: "https://eu.codeium.example" };
  assert.deepEqual(
    parseDevinCredentials('windsurf_api_key = "devin-abc" # key\napi_server_url = "https://eu.codeium.example" # tenant\n'),
    expected,
  );
  assert.deepEqual(
    parseDevinCredentials("windsurf_api_key = 'devin-abc'\napi_server_url = 'https://eu.codeium.example/'\n"),
    expected,
  );
  assert.deepEqual(
    parseDevinCredentials('# a comment\nwindsurf_api_key="devin-abc"\n\n[other]\napi_server_url = "https://evil.example"\n'),
    { apiKey: "devin-abc", apiServerUrl: "https://server.codeium.com" },
  );
  assert.equal(parseDevinCredentials('[auth]\nwindsurf_api_key = "devin-abc"\n'), null);
  assert.equal(parseDevinCredentials('windsurf_api_key = "a\\"b"')?.apiKey, 'a"b');
});

test("an api_server_url that is present but unusable never falls back to the default server", () => {
  const withServer = (value: string) => parseDevinCredentials(`windsurf_api_key = "k"\napi_server_url = ${value}\n`);
  assert.equal(withServer("42"), null);
  assert.equal(withServer('"not a url"'), null);
  assert.equal(withServer('"http://server.codeium.com"'), null);
  assert.equal(withServer('"https://user:pw@server.codeium.com"'), null);
  assert.equal(withServer('"https://server.codeium.com/?x=1"'), null);
  assert.equal(withServer('"https://server.codeium.com/#frag"'), null);
  assert.equal(withServer('"https://server.codeium.com/api/"')?.apiServerUrl, "https://server.codeium.com/api");
});

test("lines inside a multi-line string are not read as keys or tables", () => {
  const toml = 'note = """\n[not a table]\napi_server_url = "https://evil.example"\n"""\nwindsurf_api_key = "k"\n';
  assert.deepEqual(parseDevinCredentials(toml), { apiKey: "k", apiServerUrl: "https://server.codeium.com" });
});

test("reset timestamps in milliseconds or out of range do not break the read", () => {
  const now = Date.parse("2026-12-11T12:00:00Z");
  const withWeeklyReset = (value: string) => {
    const status = structuredClone(proStatus);
    status.userStatus.planStatus.weeklyQuotaResetAtUnix = value;
    const result = mapDevinUserStatus(status, now);
    if (!result.supported || result.usage.status !== "ok") assert.fail(`expected ok usage for ${value}`);
    return result.usage.windows.find((window) => window.id === "weekly");
  };
  assert.equal(withWeeklyReset("1797000000")?.resetsAt, "2026-12-11T14:40:00.000Z");
  assert.equal(withWeeklyReset("1797000000000")?.resetsAt, "2026-12-11T14:40:00.000Z");
  assert.equal(withWeeklyReset("1e13")?.resetsAt, null);
  assert.equal(withWeeklyReset("1e13")?.usedPercent, 33);
  assert.equal(withWeeklyReset("2000000000")?.resetsAt, null);
});

test("reports the Devin user id as a namespaced account key", () => {
  const withUser = structuredClone(proStatus) as typeof proStatus & { userStatus: { userId?: string } };
  withUser.userStatus.userId = "google-oauth2|1234";
  const result = mapDevinUserStatus(withUser, PRO_NOW);
  if (!result.supported || result.usage.status !== "ok") assert.fail("expected ok usage");
  assert.equal(result.usage.accountKey, "devin:user:google-oauth2|1234");
  const without = mapDevinUserStatus(proStatus, PRO_NOW);
  if (!without.supported || without.usage.status !== "ok") assert.fail("expected ok usage");
  assert.equal(without.usage.accountKey, null);
});
