// The use case cards' scenes by slug (scenes/<slug>/card.svg, the handoff's
// SVGs word for word, with their photos). Imported on demand, by the home
// page's rail once it is near the window and by a use case page for its
// related cards, so the 13 scenes are one small chunk outside the main bundle.
import { withPhotos } from './photos.js'

const SVGS = import.meta.glob('./scenes/*/card.svg', { query: '?raw', import: 'default', eager: true })

export const CARD_SCENES = Object.fromEntries(
  Object.entries(SVGS).map(([path, svg]) => [path.split('/')[2], withPhotos(svg)]),
)
