// Devin plan usage from the API the Devin CLI itself calls:
// POST {api_server_url}/exa.seat_management_pb.SeatManagementService/GetUserStatus
// (Connect protocol, JSON), authenticated with the CLI's stored API key.
// The API is undocumented; parse defensively.

import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

import packageJson from "../../package.json" with { type: "json" };
import { clampPercent, usageError, type ProviderUsageResult, type UsageWindow } from "../usage-types.ts";

const DEFAULT_API_SERVER = "https://server.codeium.com";
const GET_USER_STATUS = "/exa.seat_management_pb.SeatManagementService/GetUserStatus";
const REQUEST_TIMEOUT_MS = 15_000;
const CLIENT_NAME = "bb-plugin-agent-usage";
const CLIENT_VERSION = packageJson.version;

export interface DevinCredentials {
  apiKey: string;
  apiServerUrl: string;
}

/** Where the Devin CLI keeps `credentials.toml` on each platform. */
export function devinCredentialPaths(
  env: NodeJS.ProcessEnv = process.env,
  home = homedir(),
  platform: NodeJS.Platform = process.platform,
): string[] {
  const paths: string[] = [];
  if (platform === "win32" && env.APPDATA) paths.push(path.join(env.APPDATA, "devin", "credentials.toml"));
  if (env.XDG_DATA_HOME) paths.push(path.join(env.XDG_DATA_HOME, "devin", "credentials.toml"));
  paths.push(path.join(home, ".local", "share", "devin", "credentials.toml"));
  return [...new Set(paths)];
}

const BASIC_ESCAPES: Record<string, string> = { b: "\b", t: "\t", n: "\n", f: "\f", r: "\r", '"': '"', "\\": "\\" };

/** A TOML basic ("...") or literal ('...') string value with an optional trailing comment. */
function tomlString(raw: string): string | undefined {
  const basic = /^"((?:[^"\\]|\\.)*)"\s*(?:#.*)?$/u.exec(raw);
  if (basic?.[1] !== undefined) {
    let invalid = false;
    const value = basic[1].replace(/\\(u[0-9a-fA-F]{4}|U[0-9a-fA-F]{8}|.)/gu, (_, escape: string) => {
      if (escape.length > 1) {
        const codePoint = Number.parseInt(escape.slice(1), 16);
        if (codePoint <= 0x10ffff) return String.fromCodePoint(codePoint);
        invalid = true;
        return "";
      }
      const replaced = BASIC_ESCAPES[escape];
      if (replaced === undefined) invalid = true;
      return replaced ?? "";
    });
    return invalid ? undefined : value;
  }
  const literal = /^'([^']*)'\s*(?:#.*)?$/u.exec(raw);
  return literal?.[1];
}

/**
 * The top-level keys of a TOML document whose value is a single-line string.
 * Keys inside a [table] are not top-level and are skipped, as are other value
 * types and multi-line strings. A key that is present with an unreadable value
 * maps to undefined, so callers can tell it from an absent key.
 */
export function topLevelTomlStrings(toml: string): Map<string, string | undefined> {
  const keys = new Map<string, string | undefined>();
  // The closing delimiter of a multi-line string whose lines are being skipped.
  let multiline: string | null = null;
  for (const line of toml.split(/\r?\n/u)) {
    if (multiline !== null) {
      if (line.includes(multiline)) multiline = null;
      continue;
    }
    const text = line.trim();
    if (text === "" || text.startsWith("#")) continue;
    if (text.startsWith("[")) break;
    const match = /^([A-Za-z0-9_-]+|"[^"]*"|'[^']*')\s*=\s*(.*)$/u.exec(text);
    if (match?.[1] === undefined || match[2] === undefined) continue;
    const key = match[1].replace(/^["']|["']$/gu, "");
    const delimiter = match[2].startsWith('"""') ? '"""' : match[2].startsWith("'''") ? "'''" : null;
    if (delimiter !== null && !match[2].slice(3).includes(delimiter)) multiline = delimiter;
    keys.set(key, delimiter === null ? tomlString(match[2]) : undefined);
  }
  return keys;
}

/** The request base for an https server without credentials, query or fragment, or null. */
function apiServerBase(value: string): string | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username !== "" || url.password !== "" || url.search !== "" || url.hash !== "") {
    return null;
  }
  return `${url.origin}${url.pathname.replace(/\/+$/u, "")}`;
}

/** Reads the two top-level string keys this collector needs from the TOML file. */
export function parseDevinCredentials(toml: string): DevinCredentials | null {
  const keys = topLevelTomlStrings(toml);
  const apiKey = keys.get("windsurf_api_key")?.trim();
  if (apiKey === undefined || apiKey === "") return null;
  // Only send the key to the https server named in the file. A server that is
  // named but unreadable must not fall back to the default one.
  const server = keys.has("api_server_url") ? keys.get("api_server_url")?.trim() : DEFAULT_API_SERVER;
  const base = server === undefined ? null : apiServerBase(server);
  return base === null ? null : { apiKey, apiServerUrl: base };
}

export async function readDevinCredentials(): Promise<DevinCredentials | null> {
  for (const file of devinCredentialPaths()) {
    let text: string;
    try {
      text = await readFile(file, "utf8");
    } catch {
      continue;
    }
    const credentials = parseDevinCredentials(text);
    if (credentials !== null) return credentials;
  }
  return null;
}

type Json = Record<string, unknown>;

function record(value: unknown): Json {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : {};
}

// proto3 JSON: 64-bit integers arrive as strings, and default values are omitted.
function numberOf(value: unknown): number | null {
  const parsed = typeof value === "string" ? Number(value) : value;
  return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : null;
}

const DAY_MS = 86_400_000;
/** Above this a reset time is in milliseconds: 1e11 seconds is the year 5138. */
const MILLISECONDS_FROM = 1e11;

/** The reset time as ISO text, or null when it is not a plausible reset of a current window. */
export function resetTimeOf(resetUnix: number, now: number): string | null {
  const ms = resetUnix >= MILLISECONDS_FROM ? resetUnix : resetUnix * 1000;
  if (ms < now - DAY_MS || ms > now + 400 * DAY_MS) return null;
  return new Date(ms).toISOString();
}

/** Maps a GetUserStatus response onto bb's usage windows. */
export function mapDevinUserStatus(body: unknown, now = Date.now()): ProviderUsageResult {
  const userStatus = record(record(body).userStatus);
  const planStatus = record(userStatus.planStatus);
  const planInfo = record(planStatus.planInfo);
  const planName = typeof planInfo.planName === "string" && planInfo.planName !== "" ? planInfo.planName : null;
  const email = typeof userStatus.email === "string" && userStatus.email !== "" ? userStatus.email : null;
  // The quota belongs to the Devin user: bb merges one account read on several
  // machines by this key. It is the id Devin issues for the user, never the
  // API key or anything derived from it.
  const userId = typeof userStatus.userId === "string" ? userStatus.userId.trim() : "";
  const accountKey = userId === "" ? null : `devin:user:${userId}`;

  const windows: UsageWindow[] = [];
  const addWindow = (id: "daily" | "weekly", hidden: unknown): void => {
    // A quota only exists when it has a reset time; on credit-billed plans the
    // percent fields stay at their default and would otherwise read as 0% left.
    const resetUnix = numberOf(planStatus[`${id}QuotaResetAtUnix`]);
    if (hidden === true || resetUnix === null || resetUnix <= 0) return;
    const remaining = numberOf(planStatus[`${id}QuotaRemainingPercent`]) ?? 0;
    windows.push({
      id,
      label: id === "daily" ? "Daily quota" : "Weekly quota",
      usedPercent: clampPercent(100 - remaining),
      resetsAt: resetTimeOf(resetUnix, now),
      kind: id,
      model: null,
    });
  };
  addWindow("daily", planInfo.hideDailyQuota);
  addWindow("weekly", planInfo.hideWeeklyQuota);

  if (Object.keys(planStatus).length === 0) {
    return usageError("Devin returned no plan status.");
  }
  return { supported: true, usage: { status: "ok", accountKey, accountEmail: email, planLabel: planName, windows } };
}

export async function readDevinUsage(
  fetchImpl: typeof fetch = fetch,
  readCredentials: () => Promise<DevinCredentials | null> = readDevinCredentials,
): Promise<ProviderUsageResult> {
  const credentials = await readCredentials();
  if (credentials === null) return { supported: true, usage: { status: "unauthenticated" } };

  let response: Response;
  try {
    response = await fetchImpl(`${credentials.apiServerUrl}${GET_USER_STATUS}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Connect-Protocol-Version": "1",
        "User-Agent": `${CLIENT_NAME}/${CLIENT_VERSION}`,
      },
      body: JSON.stringify({
        metadata: {
          apiKey: credentials.apiKey,
          ideName: CLIENT_NAME,
          ideVersion: CLIENT_VERSION,
          extensionName: CLIENT_NAME,
          extensionVersion: CLIENT_VERSION,
          locale: "en",
        },
      }),
      redirect: "error",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    return usageError(`Devin usage request failed: ${error instanceof Error ? error.message : String(error)}`);
  }

  if (response.status === 401 || response.status === 403) {
    return { supported: true, usage: { status: "expired" } };
  }
  if (!response.ok) return usageError(`Devin usage request failed (HTTP ${response.status}).`);

  try {
    return mapDevinUserStatus(await response.json());
  } catch {
    return usageError("Devin returned invalid usage information.");
  }
}

export async function readDevinAccount(): Promise<{ email: string | null } | null> {
  return (await readDevinCredentials()) === null ? null : { email: null };
}
