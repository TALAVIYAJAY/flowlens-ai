/** @type {import('next').NextConfig} */
const nextConfig = {
  async rewrites() {
    if (process.env.LOCAL_FASTAPI_PROXY === "true") {
      return [
        {
          source: "/api/py/:path*",
          destination: "http://127.0.0.1:8000/api/py/:path*",
        },
      ];
    }
    return [];
  },
};

export default nextConfig;
