/** @type {import('next').NextConfig} */
const nextConfig = {
  // No ESLint config is shipped; don't let a missing config fail CI builds.
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
