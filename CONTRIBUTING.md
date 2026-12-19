# Contributing

Install Node.js 22+ and Python 3.11+, then run `npm ci`, `npm test`, and `npm run check`.

Keep changes scoped. Add a synthetic regression fixture for a new layout or bug, run the full suite, and update the adapter documentation when support changes. Do not add real user content, browser profiles, personal paths, account names, session tokens or signed production URLs.

For image extraction, prefer explicit post-body boundaries and original-image controls. Do not add a whole-document image fallback, silently substitute thumbnails, or bypass access controls. New host access should use the existing optional permission flow.

Tests must not contact real websites. The static files generated in `preview/` are disposable local fixtures and are excluded from source releases.

Include the problem, resulting behavior, tests run and remaining limitations in pull requests. Browser-level testing should be clearly distinguished from mocked API tests.
