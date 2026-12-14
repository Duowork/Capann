/**
 * A labelled range (`cp-range`): the label and the current value on top, the
 * native slider, then its two ends. The track fills up to the thumb (`--p`).
 * `format` turns a number into the words shown for it ("7 days"); `valueText`
 * is what screen readers hear (defaults to the same words). Disabled, the
 * whole control dims.
 */
export default function RangeSlider({
  id,
  label,
  min,
  max,
  step = 1,
  value,
  onChange,
  format = String,
  valueText,
  disabled = false,
  className = '',
}) {
  const fill = `${((value - min) / (max - min)) * 100}%`
  const classes = ['cp-range', disabled && 'is-disabled', className].filter(Boolean).join(' ')
  return (
    <div className={classes}>
      <div className="cp-range__top">
        <label htmlFor={id}>{label}</label>
        <output className="cp-range__value" htmlFor={id}>
          {format(value)}
        </output>
      </div>
      <input
        type="range"
        id={id}
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
        aria-valuetext={valueText ?? format(value)}
        style={{ '--p': fill }}
      />
      <div className="cp-range__ends" aria-hidden="true">
        <span>{format(min)}</span>
        <span>{format(max)}</span>
      </div>
    </div>
  )
}
