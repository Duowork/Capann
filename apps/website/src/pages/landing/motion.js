/** The visitor's reduced-motion setting, read when it's needed (it can change while the page is open). */
export const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'

export const prefersReducedMotion = () => window.matchMedia(REDUCED_MOTION).matches

export const clamp01 = (value) => Math.min(1, Math.max(0, value))
