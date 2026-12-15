import type { NextConfig } from "next";

const defaultBackend = process.env.VERCEL ? "https://rcpa-backend.onrender.com" : "http://127.0.0.1:8000";
const backendOrigin = (process.env.BACKEND_URL || defaultBackend).replace(/\/+$/, "");

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${backendOrigin}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;