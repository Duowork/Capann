/**
 * A round, icon-only button (`cp-iconbtn`, 40px). `label` is required: it is
 * the only name the control has. With `href` it is a link (the icon still
 * carries no meaning on its own).
 */
export default function IconButton({ label, icon: Icon, href, className = '', children, ...rest }) {
  const props = { 'aria-label': label, className: `cp-iconbtn ${className}`.trim(), ...rest }
  const content = (
    <>
      {Icon && <Icon aria-hidden="true" />}
      {children}
    </>
  )
  return href !== undefined ? (
    <a href={href} {...props}>
      {content}
    </a>
  ) : (
    <button type="button" {...props}>
      {content}
    </button>
  )
}

/**
 * A small text control with an icon (`cp-quiet`, 32px) for tools around a
 * piece of content (Reset, Maximize). Under 600px only the icon shows; the
 * label stays for screen readers.
 */
export function QuietControl({ icon: Icon, label, className = '', ...rest }) {
  return (
    <button type="button" className={`cp-quiet ${className}`.trim()} {...rest}>
      {Icon && <Icon aria-hidden="true" />}
      <span className="cp-quiet__label">{label}</span>
    </button>
  )
}
