# Privacy and permissions

The extension has no telemetry, advertising SDK, account database, hosted upload service or remotely loaded JavaScript. It does not export browser cookies. Normal browser navigation and credentialed image requests may use the user's existing website session.

## Required permissions

- `activeTab`: inspect the page after the user clicks the extension.
- `scripting`: execute the scoped DOM reader in that page or an authorized temporary tab.
- `downloads`: save selected images and monitor their completion.
- `declarativeNetRequestWithHostAccess`: some file servers refuse requests without a Referer, and extension pages send none. For requests from the panel tab only, to file hosts the panel itself requests, a session rule sets the Referer to the origin of the page the file belongs to (its image-host page, else the forum page) — what a browser sends when the picture is shown there. It takes effect only on origins the user has granted, changes no other header, and is cleared with the browser session.

## Optional site access

The manifest declares `https://*/*` as an **optional** capability, not mandatory all-site access. Click handlers request only the exact origins needed for the chosen operation. Denial stops that operation. Background page reads and image fetches check the relevant grant.

Image CDNs may use a different origin from the forum or viewer and need an additional grant. If a refreshed image URL introduces another origin, the first attempt reports missing access; another user click can request it. File fetch redirects are rejected. Optional grants remain in Chrome until revoked or the extension is removed; removing site access in Chrome may require granting it again on a future operation.

This design follows the [Chrome permissions API](https://developer.chrome.com/docs/extensions/reference/api/permissions), including user-gesture requirements for permission prompts.

## What stays local

Lists of collected items, selection state, file fingerprints and page-resume buffers are held in the open panel's memory. Closing it clears them. Downloaded files and Chrome download records remain in the user's browser/download location. No persistent browsing-history database is created by the extension.

## Network activity

Source websites and image servers receive ordinary page, preview-image and original-file requests. The preview panel loads thumbnail URLs from the selected source. Background scanning opens temporary tabs that may load a website's own resources. This is not anonymous or offline operation.

Use repository issues with synthetic HTML and neutral example domains. Do not attach private screenshots, session cookies, signed production links or personal media.
