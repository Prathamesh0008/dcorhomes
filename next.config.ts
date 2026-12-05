import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD } from "next/constants";
import { acquireNextOutput } from "./scripts/next-output-lock.cjs";
import { prepareFabricLibrary } from "./scripts/prepare-fabric-library.cjs";

const nextConfig = async (phase: string): Promise<NextConfig> => {
  // This checkout lock is for local CLI processes, not immutable serverless deployments.
  if (!process.env.VERCEL) acquireNextOutput(phase === PHASE_DEVELOPMENT_SERVER ? ".next-dev" : ".next");
  return ({
  env: phase === PHASE_PRODUCTION_BUILD || phase === PHASE_DEVELOPMENT_SERVER
    ? { DCORHOME_FABRIC_LIBRARY: JSON.stringify(await prepareFabricLibrary()) } : undefined,
  outputFileTracingExcludes: { '**': ['**/public/images/curtains1/**', '**/public/images/sheer/**'] },
  // Dev compilation must never overwrite the production manifests used by start.
  distDir: phase === PHASE_DEVELOPMENT_SERVER ? ".next-dev" : ".next",
  reactStrictMode: true,
  typescript: { tsconfigPath: phase === PHASE_DEVELOPMENT_SERVER ? "tsconfig.dev.json" : "tsconfig.build.json" },
  async headers() { return [{ source: "/:path*", headers: [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "X-Frame-Options", value: "SAMEORIGIN" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  ] }]; },
  poweredByHeader: false,
  });
};
export default nextConfig;
