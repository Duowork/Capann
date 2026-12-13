import { useState } from 'react'

// Forma, a made-up coffee lesson (Phase 6's design-source/Forma.dc.html).
// Its planted flaw: the steps are buttons but don't look like it.

const STEPS = [
  {
    title: 'Heat the water',
    text: 'Bring fresh, filtered water to 92–96°C. Take it off the heat for thirty seconds before pouring so the bed settles.',
    tip: 'No thermometer? Boil, then wait about a minute.',
  },
  {
    title: 'Rinse the filter',
    text: 'Pour a little hot water through the paper filter to remove the papery taste and warm the brewer.',
    tip: 'Tip the rinse water away before you add the grounds.',
  },
  {
    title: 'Pour in stages',
    text: 'Start with a slow bloom pour, wait forty seconds, then add the rest in two steady circles.',
    tip: 'Keep the water level below the rim so the bed can breathe.',
  },
  {
    title: 'Taste and adjust',
    text: 'Sour and thin means the water was too cool. Bitter and drying means it was too hot or the grind too fine.',
    tip: 'Change one variable at a time so you know what worked.',
  },
]

const TAKEAWAYS = [
  '92–96°C extracts sweetness without the harsh edges.',
  'Cooler water needs a finer grind or more time.',
  'Hotter water speeds extraction, so watch for bitterness.',
]

// The thermometer's y for a temperature (80–100°C).
const thermY = (temp) => 167 - (temp - 80) * 7

export default function Forma() {
  const [step, setStep] = useState(0)
  const [temp, setTemp] = useState(94)
  const [complete, setComplete] = useState(false)

  const percent = complete ? 100 : (step + 1) * 20
  const inRange = temp >= 92 && temp <= 96
  const [verdict, detail] = inRange
    ? ['Right where you want it.', 'Balanced sweetness with a clean, bright finish.']
    : temp < 92
      ? ['Adjust the heat.', 'Sour, thin, and easy to over-extract unevenly.']
      : ['Adjust the heat.', 'Bitter and drying, because the heat pulls out harsh compounds.']
  const fill = inRange ? '#0F7A5A' : '#B7772F'
  const fillTop = thermY(temp)
  const current = STEPS[step]

  return (
    <div className="fm">
      <header className="fm-top">
        <div className="fm-brand">
          <span className="fm-logo" aria-hidden="true" />
          Forma
        </div>
        <p className="fm-crumb">
          Brewing Fundamentals / <b>Water &amp; temperature</b>
        </p>
        <div className="fm-lesson">
          Lesson 3 of 8
          <span className="fm-mini" role="img" aria-label="Course 37.5% done">
            <span style={{ width: '37.5%' }} />
          </span>
        </div>
      </header>
      <div className="fm-grid">
        {/* Not <main>: the sample sits inside the page's own main. */}
        <div>
          <p className="fm-kicker">Module 2 · Water</p>
          <h1 className="fm-title">Why temperature changes the cup</h1>
          <p className="fm-intro">
            Water is the only ingredient that touches every particle of coffee. A few degrees either way changes which flavours end up in your cup, and which stay in the grounds.
          </p>
          <div className="fm-prog">
            <div className="fm-prog__row">
              <span>Lesson progress</span>
              <span>{percent}%</span>
            </div>
            <div className="fm-bar" role="progressbar" aria-label="Lesson progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
              <span style={{ width: `${percent}%` }} />
            </div>
          </div>

          <h2 className="fm-h2">Follow the steps</h2>
          <ol className="fm-steps">
            {STEPS.map(({ title }, index) => {
              const isCurrent = !complete && index === step
              return (
                <li key={title}>
                  <button
                    className={['fm-step', complete && 'is-done', isCurrent && 'is-open'].filter(Boolean).join(' ')}
                    type="button"
                    aria-current={isCurrent ? 'step' : undefined}
                    onClick={() => setStep(index)}
                  >
                    <span className="fm-num" aria-hidden="true">
                      {complete ? <CheckIcon /> : index + 1}
                    </span>
                    {title}
                    {isCurrent && <span className="fm-badge">Current</span>}
                  </button>
                </li>
              )
            })}
          </ol>

          <section className="fm-panel" aria-live="polite">
            <p className="fm-panel__num" aria-hidden="true">
              0{step + 1}
            </p>
            <h3 className="fm-panel__t">{current.title}</h3>
            <p className="fm-panel__p">{current.text}</p>
            <p className="fm-tip">
              <b>Tip:</b> {current.tip}
            </p>
            <div className="fm-btns">
              <button className="fm-btn fm-btn--quiet" type="button" disabled={step === 0} onClick={() => setStep((value) => Math.max(0, value - 1))}>
                Previous step
              </button>
              <button className="fm-btn fm-btn--primary" type="button" disabled={step === STEPS.length - 1} onClick={() => setStep((value) => Math.min(STEPS.length - 1, value + 1))}>
                Next step
              </button>
              <button className={`fm-btn ${complete ? 'fm-btn--done' : 'fm-btn--outline'}`} type="button" aria-pressed={complete} onClick={() => setComplete((value) => !value)}>
                {complete && <CheckIcon />}
                {complete ? 'Lesson complete' : 'Mark lesson complete'}
              </button>
            </div>
          </section>

          <section className="fm-try" aria-labelledby="fm-try-t">
            <div className="fm-try__head">
              <div>
                <h2 className="fm-try__t" id="fm-try-t">
                  Try it: set the temperature
                </h2>
                <p className="fm-try__s">Move the slider and watch the reading change.</p>
              </div>
              <span className={`fm-pill ${inRange ? '' : 'fm-pill--out'}`.trim()} role="status">
                {inRange ? 'In range' : temp < 92 ? 'Below range' : 'Above range'}
              </span>
            </div>
            <div className="fm-try__body">
              <svg className="fm-therm" viewBox="0 0 170 230" role="img" aria-label={`Thermometer reading ${temp}°C, recommended band 92 to 96°C`}>
                <rect x="80" y="12" width="26" height="168" rx="13" fill="#EFE9DC" stroke="#DFD8C8" />
                <rect x="76" y={thermY(96)} width="34" height={thermY(92) - thermY(96)} rx="4" fill="#DDF2E7" stroke="#0F7A5A" strokeDasharray="3 3" />
                <rect x="87" y={fillTop} width="12" height={190 - fillTop} rx="6" fill={fill} />
                <circle cx="93" cy="196" r="20" fill={fill} />
                <path d="M110 27h10M110 97h10M110 167h10" stroke="#5D675F" strokeWidth="1.5" />
                <text x="124" y="31" fontSize="12" fill="#5D675F" fontFamily="Sora, sans-serif">
                  100°
                </text>
                <text x="124" y="101" fontSize="12" fill="#5D675F" fontFamily="Sora, sans-serif">
                  90°
                </text>
                <text x="124" y="171" fontSize="12" fill="#5D675F" fontFamily="Sora, sans-serif">
                  80°
                </text>
                <text x="0" y={thermY(94) - 2} fontSize="11" fontWeight="600" fill="#0F7A5A" fontFamily="Sora, sans-serif">
                  92–96°C
                </text>
                <text x="0" y={thermY(94) + 11} fontSize="11" fill="#5D675F" fontFamily="Sora, sans-serif">
                  recommended
                </text>
              </svg>
              <div>
                <p className="fm-read" aria-hidden="true">
                  {temp}°C
                </p>
                <div className="fm-try__ctl">
                  <label htmlFor="fm-temp" style={{ display: 'block', marginTop: 12, fontSize: 13, fontWeight: 600 }}>
                    Water temperature
                  </label>
                  <input
                    className="fm-range"
                    id="fm-temp"
                    type="range"
                    min="80"
                    max="100"
                    step="1"
                    value={temp}
                    onChange={(event) => setTemp(Number(event.target.value))}
                    aria-valuetext={`${temp}°C`}
                  />
                  <div className="fm-ticks" aria-hidden="true">
                    <span>80°C</span>
                    <span>90°C</span>
                    <span>100°C</span>
                  </div>
                  <p className="fm-verdict" role="status">
                    <b>{verdict}</b> {detail}
                  </p>
                </div>
              </div>
            </div>
          </section>
        </div>

        <aside className="fm-side">
          <section className="fm-box">
            <h2>Key takeaways</h2>
            <ul className="fm-keys">
              {TAKEAWAYS.map((line) => (
                <li key={line}>
                  <CheckIcon />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </section>
          <details className="fm-disc">
            <summary>
              Why not just use boiling water?
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d="M3 5l4 4 4-4" />
              </svg>
            </summary>
            <p>
              At a full boil, volatile aromatics flash off and bitter compounds arrive early. Letting the kettle rest for thirty seconds gets you into the useful range without another tool.
            </p>
          </details>
          <p className="fm-note">
            <i aria-hidden="true" />
            Sample lesson. Progress stays on this page until you reset it.
          </p>
        </aside>
      </div>
    </div>
  )
}

function CheckIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 7.5l2.5 2.5L11 4.5" />
    </svg>
  )
}
