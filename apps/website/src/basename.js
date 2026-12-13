// The router's basename: the site is served from the configured Vite base
// (custom domain → "/"). Shared by the browser's router and the pre-render.
export const BASENAME = import.meta.env.BASE_URL.replace(/\/+$/, '') || '/'
