/** Replaced at build time by esbuild `define`; see `scripts/build.mjs`. */
declare const __CAPANN_EDITION__: "free" | "premium";
/** True only in `build:dev` / `watch:dev`: every Premium gate is open, for testing. */
declare const __CAPANN_UNLOCKED__: boolean;
/** Premium backend origin, e.g. "https://capann-api.usecapann.workers.dev" (no trailing slash). */
declare const __CAPANN_API_URL__: string;
/** Website origin that hosts /verify, /view-my-links, and pricing. */
declare const __CAPANN_SITE_URL__: string;
