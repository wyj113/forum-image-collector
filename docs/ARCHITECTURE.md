# Architecture

The toolbar opens an extension panel. The initial page scan uses `activeTab`; actions requiring additional sites request explicit origin permissions.

`core.js` contains self-contained injected DOM readers and file validation. `workflow.js` manages temporary tabs, expected URL identity, bounded waits and cleanup. `background.js` limits temporary readers across panels to four. `thread.js` reads bounded page windows of forum threads or file folders, buffers out-of-order results and commits them in page order. `permissions.js` constructs exact HTTPS origin patterns and checks access. `referer.js` adds session rules, limited to the panel tab and to file hosts the panel requests, that set the Referer to the page the file belongs to; some file servers refuse requests without one.

`panel.js` owns preview selection, user-gesture permission requests, per-action queues and download completion. `dedup.js` caches SHA-256 results without retaining all image blobs. Concurrent duplicate URL saves share their actual saving promise, so a failed first copy cannot falsely mark other copies complete.

Most tests exercise production DOM and workflow functions with synthetic HTML and API-boundary doubles. Network, browser permission UI and image decoders are mocked where necessary. Tests do not prove compatibility with every real deployment. A release should state which browser-level checks were actually performed.
