import type { NextConfig } from 'next';

/**
 * After Credits ships as a fully static site (section 8 of the plan).
 * Everything private happens in the viewer's browser; the host only serves public files.
 */
const nextConfig: NextConfig = {
  output: 'export',
  reactStrictMode: true,
  poweredByHeader: false,
  images: { unoptimized: true },
  // The dev server's own indicator would sit on top of the story controls.
  devIndicators: false,
};

export default nextConfig;
