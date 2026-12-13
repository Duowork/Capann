import { Link } from 'react-router'
import {
  ChatCircleText,
  CursorClick,
  Highlighter,
  ImageSquare,
  MagnifyingGlassPlus,
  PaintBrush,
  PencilSimple,
  ShareNetwork,
  Timer,
  VideoCamera,
} from '@phosphor-icons/react'

/** The icons a page's tools can name (`icon` in its JSON: Phosphor's kebab-case names). */
const ICONS = {
  'chat-circle-text': ChatCircleText,
  'cursor-click': CursorClick,
  highlighter: Highlighter,
  'image-square': ImageSquare,
  'magnifying-glass-plus': MagnifyingGlassPlus,
  'paint-brush': PaintBrush,
  'pencil-simple': PencilSimple,
  'share-network': ShareNetwork,
  timer: Timer,
  'video-camera': VideoCamera,
}

/** "Tools for this job": a chip per tool, each linking to the home page's features. */
export default function ToolChips({ tools }) {
  return (
    <section className="cp-section" aria-labelledby="ucp-tools-h">
      <div className="cp-col">
        <h2 className="type-section-heading" id="ucp-tools-h">
          Tools for this job
        </h2>
        <p className="ucp-sub">Each one is a click or a shortcut away in Capann’s panel.</p>
        <ul className="ucp-tools">
          {tools.map((tool) => {
            const Icon = ICONS[tool.icon]
            if (!Icon) throw new Error(`ToolChips: no icon "${tool.icon}" (add it to ICONS)`)
            return (
              <li key={tool.label}>
                <Link className="ucp-tool" to="/#features">
                  <Icon aria-hidden="true" />
                  {tool.label}
                  {tool.premium && <span className="ucp-tool__tag">Premium</span>}
                </Link>
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}
