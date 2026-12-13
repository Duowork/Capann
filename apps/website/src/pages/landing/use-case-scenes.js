// The use case cards' scenes, by slug: the handoff's SVGs word for word (./scenes/use-cases/<slug>.svg).
// UseCaseRail imports this module once the rail is near the window, so the scenes are one small chunk
// outside the main bundle. Three scenes draw a photo; their hrefs point at the photos' hashed URLs here.

const SVGS = import.meta.glob('./scenes/use-cases/*.svg', { query: '?raw', import: 'default', eager: true })
const PHOTOS = import.meta.glob('./scenes/use-cases/*.jpg', { import: 'default', eager: true })

const withPhotos = (svg) =>
  svg.replace(/href="\/images\/use-cases\/([a-z-]+\.jpg)"/g, (_, file) => `href="${PHOTOS[`./scenes/use-cases/${file}`]}"`)

export const SCENES = Object.fromEntries(
  Object.entries(SVGS).map(([path, svg]) => [path.slice(path.lastIndexOf('/') + 1, -'.svg'.length), withPhotos(svg)]),
)
