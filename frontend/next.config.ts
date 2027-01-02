import type { NextConfig } from "next";

const apiUrl = (process.env.NEXT_PUBLIC_API_URL ?? "").trim().replace(/\/+$/, "");
if (apiUrl && !/^https?:\/\/\S+\/api\/v1$/i.test(apiUrl)) {
  throw new Error(
    `NEXT_PUBLIC_API_URL must be an http(s) URL ending in /api/v1. Received: ${apiUrl}`,
  );
}
if (!apiUrl && process.env.NODE_ENV === "production") {
  throw new Error("NEXT_PUBLIC_API_URL is required for production builds and must end with /api/v1.");
}

const isElectronBuild = process.env.ELECTRON_BUILD === "true";

const nextConfig: NextConfig = {
  ...(isElectronBuild
    ? {
        output: "export" as const,
        images: { unoptimized: true },
      }
    : {}),
  async redirects() {
    return [
      {
        source: "/dashboard/vouchers/sales-invoices",
        destination: "/dashboard/fa-sr/vouchers/sales-invoices",
        permanent: false,
      },
      {
        source: "/dashboard/vouchers",
        destination: "/dashboard/fa-sr/vouchers/sales-invoices",
        permanent: false,
      },
      {
        source: "/dashboard/fa-sr/sales-invoices",
        destination: "/dashboard/fa-sr/vouchers/sales-invoices",
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
