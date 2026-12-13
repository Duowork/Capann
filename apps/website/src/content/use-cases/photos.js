// The three photos some use case scenes draw (an SVG <image>). The handoff's
// SVGs point at /images/use-cases/<file>; withPhotos() swaps in the photos'
// hashed URLs, so the SVG files themselves stay as delivered.

const PHOTOS = import.meta.glob('./photos/*.jpg', { import: 'default', eager: true })

/** `svg` with each /images/use-cases/<file>.jpg href pointing at the built photo. */
export function withPhotos(svg) {
  return svg.replace(/href="\/images\/use-cases\/([a-z-]+\.jpg)"/g, (match, file) => {
    const url = PHOTOS[`./photos/${file}`]
    if (!url) throw new Error(`use case scenes: no photo ${file} in src/content/use-cases/photos/`)
    return `href="${url}"`
  })
}
