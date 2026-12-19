# Changelog

## 2.5.2 — Link preview cards and site logos

- Pictures inside link preview cards (`.bbCodeBlock--unfurl`, `.unfurl`, `[data-unfurl]`) are skipped unless the card links to a supported image page (`/img/<id>`, `/f/<id>`): they are the linked site's logo or share image, not post pictures.
- Site logos and icons served from asset folders (`/assets/`, `/static/`, `/public/` … `logo*`, `favicon*`, `icon*`) are skipped anywhere in the post body.
- A preview card that shows a site logo no longer turns its `/d/<id>` link into a video page; video links whose card shows the video's own picture are still listed.

## 2.5.1 — Referer rule fix

- Session rule IDs are now kept within 32-bit integers. Browser tab IDs can be around a billion, so the 2.5.0 IDs were rejected and no Referer was set (previews stayed blank, downloads still got HTTP 403). Verified in a headless browser with the extension's own `referer.js`: 403 without the rule, 200 for the file fetch and a loaded preview image with it.
- Rule failures are logged to the panel console instead of being ignored; a missing preview shows its reason on the card (missing site access, HTTP status or non-image response), and the "load previews" button is more visible.

## 2.5.0 — Referer for file servers

- Some file servers refuse requests without a Referer (HTTP 403), which is what an extension page sends. The panel now sets, for its own tab only and per file host, the Referer to the origin of the page the file belongs to before loading a preview or fetching an original. This fixes both missing previews and 403 downloads on such hosts.
- New permission `declarativeNetRequestWithHostAccess` (session rules, granted origins only); see `docs/PRIVACY.md`.

## 2.4.1 — Original as preview

- After an image host page or gallery file is resolved, a preview that failed to load (or is missing) is replaced by the resolved original; working previews are kept. The original is shown only as a preview here; saving still validates the file.

## 2.4.0 — Previews

- Video pages get a preview from their share image (`og:image`), read from the page HTML without a tab, four at a time, for origins already allowed; otherwise a "load previews" button asks first. The share image is a preview only.
- A picture preview the panel cannot load directly is read once with the site's access and shown from memory; missing access is requested through the same button. Previews never make an item downloadable.
- Embedded players and links of streaming platforms that have no file download page (YouTube) are not listed as video pages.

## 2.3.1 — Embedded video players

- Embedded players (`iframe` with `src`, `data-src` or `data-s9e-mediaembed-src` at `/embed/<id>` on another origin) inside post bodies are listed as the video page `/d/<id>` of the same file. Players inside quotes, signatures or ads are skipped; pictures in media wrappers stay excluded.

## 2.3.0 — Video download pages

- Post-body links to `/v/<id>` or `/d/<id>` on another origin are listed as video pages (watch and download links of the same file collapse into one item).
- Resolving opens the download page in a background tab and reads the signed link the page itself fills in. When the page asks for a human check, that tab is brought to the front for the person to pass; other video pages wait, then reopen, usually finding the check already passed. An unanswered check ends with the 2.2.0 pause-and-continue banner.
- Videos are saved through Chrome's downloader with a freshly signed link and their own file name; they are never fetched into memory, decoded or included in exact-file checks. Video downloads use at most two concurrent tasks.

## 2.2.0 — Anti-bot check pause

- A background host page that stays on an anti-bot interstitial (recognised by its tab title) for more than six seconds stops with a "needs human check" error instead of waiting out the 25-second timeout; interstitials that clear by themselves still continue.
- File fetches answered by a challenge response (`cf-mitigated: challenge`, or 403/429/503 with an HTML body) are reported the same way.
- Resolve, check and download queues stop scheduling at the first challenge. The panel offers to open the challenged page in a visible tab; after the person passes the check there, "continue" reruns the same action for the remaining and failed items. The extension never answers the check itself.
- Album expansion and whole-thread scanning offer the same pause and continue.

## 2.1.0 — File folder template

- File folder pages (`/f/<id>` with `#filesGrid`) can be scanned from the current tab; image tiles are listed, videos and other files are skipped.
- Whole-folder collection over `?page=N` reuses ordered, resumable page collection with stop and retry.
- File pages (`/d/<slug>`) resolve the signed stored file only when its name matches the UUID in the file details, and are resolved again before each save.

## 2.0.0 — Public edition

- Domain-independent forum and image-host template adapters.
- Current-page extraction for XenForo, phpBB and Discourse-style post bodies.
- Whole-thread collection for the supported XenForo URL and pagination layout.
- Optional HTTPS origin access requested from user actions, with checks before background reads and file fetches.
- Preview selection, modifier-key ranges, exact-file fingerprints, bounded concurrency, stop and retry.
- Neutral synthetic test data, public documentation, repository checks and release packaging.

This is the first public edition. Live-site compatibility is not guaranteed by synthetic tests.
