// Preview page: the real usage components in a mock bb thread, fed by the
// fixtures. Query parameters: scenario (see fixtures.ts), theme (light, dark),
// placement (floating, header), focus (the thread's provider id), page
// (thread, settings), context (1 adds the context-row rings). Dev only.

import { StrictMode, Suspense, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type { ExperimentalThreadContextSegmentProps } from "@get-bb/plugin-sdk/app";

import { NewThreadUsage, ThreadContextUsage, ThreadHeaderUsage } from "../../src/app/header/UsageRings.tsx";
import { useMediaQuery } from "../../src/app/hooks.ts";
import { UsagePillSettings } from "../../src/app/settings/UsagePillSettings.tsx";
import { UsagePill } from "../../src/app/UsagePill.tsx";

const params = new URLSearchParams(location.search);
document.documentElement.classList.toggle("dark", params.get("theme") === "dark");

// Dates follow the browser's locale, as in bb. `lang` pins it (default en-GB)
// so screenshots read the same on every machine.
const lang = params.get("lang") ?? "en-GB";
for (const method of ["toLocaleString", "toLocaleDateString", "toLocaleTimeString"] as const) {
  const original = Date.prototype[method];
  Date.prototype[method] = function (this: Date, locales?: Intl.LocalesArgument, options?: Intl.DateTimeFormatOptions) {
    return original.call(this, locales ?? lang, options);
  };
}

const line = (width: string, key: number) => (
  <div key={key} style={{ height: 8, width, borderRadius: 999, background: "var(--muted)" }} />
);

function Frame({ children }: { children: ReactNode }) {
  return (
    <div
      data-bb-plugin-root=""
      data-bb-plugin="agent-usage"
      style={{
        minHeight: "100dvh",
        display: "flex",
        flexDirection: "column",
        background: "var(--canvas)",
        color: "var(--ink)",
        fontFamily: "system-ui, sans-serif",
        fontSize: 14,
      }}
    >
      {children}
    </div>
  );
}

function ThreadPage() {
  const compact = useMediaQuery("(max-width: 520px)");
  const segment = { threadId: "t1" } as ExperimentalThreadContextSegmentProps;
  return (
    <Frame>
      <header
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          height: 48,
          padding: "0 12px",
          borderBottom: "1px solid var(--border)",
        }}
      >
        <button type="button" style={{ padding: "4px 8px" }}>
          Back
        </button>
        <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: 600 }}>
          Fix the login redirect after sign-in
        </span>
        <ThreadHeaderUsage threadId="t1" isCompactViewport={compact} />
        <button type="button" style={{ padding: "4px 8px" }}>
          More
        </button>
      </header>
      <main style={{ flex: 1, padding: 16, display: "grid", gap: 10, alignContent: "start" }}>
        {["80%", "60%", "72%", "40%", "66%", "52%"].map(line)}
      </main>
      {params.get("context") === "1" && (
        <div style={{ display: "flex", gap: 8, padding: "4px 12px", borderTop: "1px solid var(--border)" }}>
          <ThreadContextUsage {...segment} />
        </div>
      )}
      <div style={{ margin: 12, border: "1px solid var(--border)", borderRadius: 12, padding: 10 }}>
        <div style={{ color: "var(--muted-foreground)", padding: "4px 2px 10px" }}>Ask anything</div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8 }}>
          <NewThreadUsage />
          <button type="button" style={{ padding: "4px 10px" }}>
            Send
          </button>
        </div>
      </div>
      <UsagePill />
    </Frame>
  );
}

function SettingsPage() {
  return (
    <Frame>
      <div style={{ maxWidth: 640, padding: 16 }}>
        <Suspense>
          <UsagePillSettings />
        </Suspense>
      </div>
    </Frame>
  );
}

const root = document.getElementById("root");
if (root !== null) {
  createRoot(root).render(<StrictMode>{params.get("page") === "settings" ? <SettingsPage /> : <ThreadPage />}</StrictMode>);
}
