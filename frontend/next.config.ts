import type { NextConfig } from "next";

// NEXT_PUBLIC_TELEMETRY_URL (frontend/.env.local, see .env.example): empty = demo replay, else the telemetry API.
const telemetryUrl = (process.env.NEXT_PUBLIC_TELEMETRY_URL ?? "").trim();
if (telemetryUrl) {
  let ok = false;
  try {
    const u = new URL(telemetryUrl);
    ok = (u.protocol === "http:" || u.protocol === "https:") && !telemetryUrl.endsWith("/");
  } catch {}
  if (!ok) {
    throw new Error(
      `NEXT_PUBLIC_TELEMETRY_URL=${JSON.stringify(telemetryUrl)} is not valid: use an http(s) base URL with no ` +
        `trailing slash, e.g. http://localhost:8000, or leave it empty for the demo replay (frontend/.env.local)`,
    );
  }
}

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
