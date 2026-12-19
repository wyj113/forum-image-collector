# Layout adapters

Adapters match structure rather than a deployment hostname. These are narrow templates, not a universal crawler.

## Forum bodies

`scanPage` in `extension/core.js` is self-contained because Chrome serializes it into the source tab.

| Post | Body |
| --- | --- |
| `article.message--post` | `.message-body .bbWrapper` |
| `.post[id]` | `.postbody .content` |
| `article[data-post-id]` | `.cooked` |

Images must be inside one of those bodies. Quote blocks, signature/user areas, common avatar/emoji/reaction classes, media wrappers, iframes and explicit advertisement containers are excluded. Human-posted ads can still look like normal post content; preview selection remains necessary.

Whole-thread scanning requires `/threads/<topic>/` and `/threads/<topic>/page-N`, `.pageNav-main` page links and valid next-page controls. Every result must belong to the same origin, topic and page number. Other forum layouts collect only currently loaded DOM content; virtualized or infinite-scroll posts are not automatically loaded.

## Image host templates

1. **Image viewer:** `/img/<id>`, an `img[alt="Full resolution"]`, and a matching `a[download]` labelled `Download Image`. Both controls must resolve to the same file URL.
2. **File gallery:** `/a/<id>` with `#galleryGrid .theItem`, `.type-Image`, `.theName` containing an image extension, `img.grid-images_box-img`, and same-origin `/f/<id>` detail links. Related-content grids are ignored.
3. **File detail:** `/f/<id>`, an image filename in `h1`, `img#img-main` pointing to `/storage/media/<image-file>`, plus an HTTPS `/file/<id>` link labelled `Download`.
4. **File folder:** the current tab is `/f/<id>` with `#filesGrid .file-item` tiles. Only tiles with `data-type="images"` and an image `data-name` are listed; the tile's `/d/<slug>` navigation and its `.download-btn` `downloadFile('<slug>')` control must name the same file page. `.file-preview img` is the preview only. `.pagination .page-info` (`N / total`) must match the `?page=N` address, and `.page-link` controls must stay in the same folder.
5. **File page:** `/d/<slug>`, an image filename in `h1#fileTitle`, an `a#downloadButton` labelled `Download`, and `img#imagePreview` pointing to `/v2/<uuid>.<image-ext>` where `<uuid>` equals the UUID listed in `#detailsContent`. The page's own script fills the preview after load, so the reader waits for it within the normal temporary-tab deadline.

6. **Video download page:** links in post bodies to `/v/<id>` or `/d/<id>`, and embedded players (`iframe`) at `/embed/<id>`, on another origin are listed as video pages and opened as `/d/<id>`. The page must name a video file in `#fileName` (`.mp4`, `.webm`, `.mov`, `.m4v`, `.mkv`) and carry an `a#downloadBtn`; it is ready once the page's own script puts an HTTPS file link there (no `#` placeholder, no `pointer-events-none`). A human-check widget (`altcha-widget`, `.cf-turnstile`, `.h-captcha`, `.g-recaptcha`, `[data-captcha]`) or an interstitial tab title means the person must pass the check: after a short grace period that one tab is brought to the front, other video pages wait until it is passed or abandoned, then reopen in the background. The extension never answers the check. Videos are saved through Chrome's downloader with a link signed again just before saving; they are not read into memory, decoded or included in exact-file checks.

The folder template is tried only when the source tab itself is a `/f/<id>` page; `/f/<id>` links found in forum posts or albums still use the file detail template. Whole-folder scanning reuses the ordered, resumable page collection of whole-thread scanning, with `?page=N` addresses. File page addresses are signed for a short time and each file may be served by a different storage origin; they are resolved again immediately before each save, and an origin first seen at that point may need another click to grant access.

These selectors describe the supported contracts, not every album or image-host application. Unsupported links stay unsupported; social `og:image` thumbnails are not used as originals.

## Extending support

Create a small synthetic page fixture first. Add the URL shape, scoped selectors, original-file identity checks and tests together. Preserve HTTPS and credential rejection, expected-document identity, excluded content, per-origin permission checks and file validation. If an adapter changes the original URL at download time, it must check the newly discovered origin before fetching; a new origin may require the user to click again to grant access.

URL extension checks identify candidate images, not trustworthy file content. MIME, image decoding and minimum dimensions are validated later. Do not broaden the scanner to all page images to make an unsupported site appear supported.
