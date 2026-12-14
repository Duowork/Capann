// The product's own marks, used to point at something real on the page: a
// corner frame, a pen stroke, a laser dot and a recording dot. Never
// decoration on their own. Scenes that animate them arrive with the pages
// that use them (Phase 3 on).

/** Four corners around a positioned parent (`cp-frame`). Decorative. */
export function CornerFrame({ className = '', style }) {
  return (
    <span className={`cp-frame ${className}`.trim()} style={style} aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
    </span>
  )
}

/** A pen stroke (`cp-stroke`) along `d`, inside an SVG of `viewBox`. Draw it in with stroke-dashoffset. */
export function PenStroke({ d, viewBox, className = '', pathProps }) {
  return (
    <svg viewBox={viewBox} className={className} aria-hidden="true" focusable="false">
      <path d={d} className="cp-stroke" {...pathProps} />
    </svg>
  )
}

/** The laser pointer's dot (`cp-laser`, 12px, indicator). */
export function LaserDot({ className = '', style }) {
  return <span className={`cp-laser block ${className}`.trim()} style={style} aria-hidden="true" />
}

/** A recording dot (mint) with its words, e.g. "Recording 00:42". */
export function RecordingDot({ className = '', children }) {
  return <span className={`cp-rec ${className}`.trim()}>{children}</span>
}
