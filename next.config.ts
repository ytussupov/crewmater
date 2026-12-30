import type { NextConfig } from 'next';

const media = [
  './node_modules/ffmpeg-static/ffmpeg',
  './node_modules/@echogarden/espeak-ng-emscripten/*',
  './assets/**/*',
  './node_modules/@napi-rs/canvas/**/*',
  './node_modules/@napi-rs/canvas-linux-x64-gnu/**/*',
];

const files = 'https://*.supabase.co';
const csp = [
  "default-src 'self'", "base-uri 'none'", "object-src 'none'", "frame-ancestors 'none'", "form-action 'self'",
  // Next.js puts its page data into inline scripts. All text from people and AI is escaped by React.
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'", `img-src 'self' data: ${files}`, `media-src 'self' ${files}`, "connect-src 'self'",
].join('; ');

const config: NextConfig = {
  // These ship a binary / a data file next to their JS, so they must not be bundled.
  serverExternalPackages: ['ffmpeg-static', '@echogarden/espeak-ng-emscripten', '@napi-rs/canvas'],
  outputFileTracingIncludes: { '/api/**': media },
  poweredByHeader: false,
  // Only pages move to the new name. Webhooks and customer links on the old one keep working.
  async redirects() { return ['/', '/login', '/signup', '/rules'].map(source => ({ source, has: [{ type: 'host' as const, value: 'shadowcut-seven.vercel.app' }], destination: `https://crewmater.vercel.app${source}`, permanent: false })); },
  async headers() {
    // The customer chat may live inside a company's own site. It holds no account and no button that acts for anyone.
    const common = [{ key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' }, { key: 'X-Content-Type-Options', value: 'nosniff' }];
    return [{ source: '/c/:token', headers: [...common, { key: 'Content-Security-Policy', value: csp.replace("frame-ancestors 'none'", 'frame-ancestors *') }, { key: 'Referrer-Policy', value: 'no-referrer' }] }, { source: '/((?!c/).*)', headers: [
      { key: 'Content-Security-Policy', value: csp },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'same-origin' },
    ] }];
  },
};
export default config;
