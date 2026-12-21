# Vendored libraries

The repo has no bundler, and the app never loads scripts from a CDN, so the
atproto libraries are bundled once into a single ES module and committed.

`atproto.js` exports `BrowserOAuthClient`, `Agent` and `RichText`. Only
`social/auth.js` imports it, and only once someone signs in.

| Package | Version |
| --- | --- |
| `@atproto/oauth-client-browser` | 0.6.1 |
| `@atproto/api` | 0.34.2 |
| `esbuild` (build tool) | 0.28.2 |

## Rebuild

In an empty directory outside the repo:

```sh
npm init -y
npm install --save-exact @atproto/oauth-client-browser@0.6.1 @atproto/api@0.34.2 esbuild@0.28.2
cat > entry.js <<'JS'
export { BrowserOAuthClient } from '@atproto/oauth-client-browser';
export { Agent, RichText } from '@atproto/api';
JS
npx esbuild entry.js --bundle --format=esm --platform=browser --target=es2022 \
  --minify --legal-comments=none --outfile=atproto.js
```

Copy `atproto.js` here, then raise the cache version in `public/sw.js`.
Both packages are MIT licensed (Bluesky Social PBC).
