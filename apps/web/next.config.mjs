/** @type {import('next').NextConfig} */
const nextConfig = {
  /**
   * These must be required at runtime rather than bundled:
   *  - @portfolio/builder resolves the Astro template through `import.meta.url`
   *    and spawns a build there; bundling rewrites that path and the build
   *    would look for the template inside .next.
   *  - @portfolio/ai carries the Anthropic SDK, which is happier unbundled.
   *  - better-sqlite3 is a native module.
   */
  //  - @portfolio/agent-transport spawns the `claude` CLI through the Agent SDK
  //    and must not be bundled either.
  serverExternalPackages: [
    '@portfolio/builder',
    '@portfolio/ai',
    '@portfolio/agent-transport',
    '@anthropic-ai/claude-agent-sdk',
    'better-sqlite3',
  ],
  // A built site links to both /preview/<id>/ and /preview/<id>/about — Next's
  // default redirect between the two forms costs the preview iframe a round trip
  // per navigation, and the preview route serves either directly.
  skipTrailingSlashRedirect: true,
  experimental: {
    // Uploaded CVs and photo batches routinely exceed the 1MB default.
    serverActions: { bodySizeLimit: '25mb' },
  },
};

export default nextConfig;
