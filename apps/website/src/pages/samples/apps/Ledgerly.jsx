import { useEffect, useRef, useState } from 'react'

// Ledgerly, a made-up billing app (Phase 6's design-source/Ledgerly.dc.html).
// Its planted flaw: saving fails with an expired card, and the error doesn't
// say which field is wrong. It saves once the expiry date is valid. Nothing
// leaves the page.

const START = { name: 'Jordan Park', num: '4000 0000 0000 0069', exp: '11 / 24', cvc: '•••', zip: '94107' }
const TRACE = 'billing-api › card-vault › issuer-gw'

/** An expiry the made-up card network accepts: MM / YY, December 2026 or later. */
function validExpiry(value) {
  const match = /^\s*(\d{1,2})\s*\/\s*(\d{2})\s*$/.exec(value)
  if (!match) return false
  const month = Number(match[1])
  const year = Number(match[2])
  if (month < 1 || month > 12) return false
  return year > 26 || (year === 26 && month === 12)
}

export default function Ledgerly() {
  const [fields, setFields] = useState({ ...START, country: 'United States' })
  const [isDefault, setIsDefault] = useState(true)
  const [saving, setSaving] = useState(false)
  const [result, setResult] = useState('error')
  const [request, setRequest] = useState({ id: 'req_7Hq2Lm9XcV', time: '14:32:07 UTC' })
  const [copied, setCopied] = useState('')
  const timers = useRef([])

  useEffect(() => {
    const pending = timers.current
    return () => pending.forEach(clearTimeout)
  }, [])

  function later(fn, ms) {
    timers.current.push(setTimeout(fn, ms))
  }

  const field = (key) => ({
    value: fields[key],
    onChange: (event) => setFields((current) => ({ ...current, [key]: event.target.value })),
  })

  const failed = result === 'error'
  const saved = result === 'saved'
  const expiryBad = failed && !validExpiry(fields.exp)
  const last4 = fields.num.replace(/\D/g, '').slice(-4) || '0069'
  const status = saved ? '200 OK' : '402 Payment Required'
  const code = saved ? 'ok' : 'expired_card'

  function save() {
    if (saving) return
    setSaving(true)
    const expiry = fields.exp
    later(() => {
      const now = new Date()
      const time = `${[now.getUTCHours(), now.getUTCMinutes(), now.getUTCSeconds()].map((n) => String(n).padStart(2, '0')).join(':')} UTC`
      setSaving(false)
      setResult(validExpiry(expiry) ? 'saved' : 'error')
      setRequest({ id: `req_${Math.random().toString(36).slice(2, 12)}`, time })
    }, 1100)
  }

  function copyDiagnostics() {
    const text = [`Request: POST /v1/payment_methods`, `Status: ${status}`, `Code: ${code}`, `Request ID: ${request.id}`, `Time: ${request.time}`, `Trace: ${TRACE}`].join('\n')
    const done = (outcome) => {
      setCopied(outcome)
      later(() => setCopied(''), 2000)
    }
    if (!navigator.clipboard) {
      done('fail')
      return
    }
    navigator.clipboard.writeText(text).then(
      () => done('ok'),
      () => done('fail'),
    )
  }

  return (
    <div className="lg">
      <header className="lg-top">
        <div className="lg-brand">
          <span className="lg-logo" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
          Ledgerly
        </div>
        <nav aria-label="Ledgerly" style={{ alignSelf: 'stretch' }}>
          <ul className="lg-nav">
            <li>
              <a href="#lg-invoices">Invoices</a>
            </li>
            <li>
              <a href="#lg-invoices">Clients</a>
            </li>
            <li>
              <a href="#lg-card" aria-current="page">
                Billing
              </a>
            </li>
          </ul>
        </nav>
        <div className="lg-ws">
          <span>Oakline Studio</span>
          <span className="lg-av" aria-label="Signed in as Jordan Park" role="img">
            JP
          </span>
        </div>
      </header>
      {/* Not <main>: the sample sits inside the page's own main. */}
      <div className="lg-page">
        <p className="lg-kicker">Settings · Billing</p>
        <h1 className="lg-h1">Payment method</h1>
        <p className="lg-sub">Your plan renews on Jan 2, 2027. Update the card we charge each month.</p>

        {failed && !saving && (
          <div className="lg-banner" role="alert">
            <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <path d="M10 1.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17zm0 4.2a1 1 0 0 0-1 1v4.1a1 1 0 0 0 2 0V6.7a1 1 0 0 0-1-1zm0 7.1a1.15 1.15 0 1 0 0 2.3 1.15 1.15 0 0 0 0-2.3z" />
            </svg>
            <div>
              <p className="lg-banner__t">We couldn’t save your card</p>
              <p className="lg-banner__m">
                Error 402 · <code>card_declined</code> (<code>expired_card</code>). Check the card details and try again.
              </p>
              <p className="lg-banner__f">This is a simulated error. No request was made.</p>
            </div>
          </div>
        )}
        {saved && !saving && (
          <div className="lg-banner lg-banner--ok" role="status">
            <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <path d="M10 1.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17zm3.9 5.6a1 1 0 0 0-1.4 0L8.9 10.7 7.5 9.3a1 1 0 1 0-1.4 1.4l2.1 2.1a1 1 0 0 0 1.4 0l4.3-4.3a1 1 0 0 0 0-1.4z" />
            </svg>
            <div>
              <p className="lg-banner__t">Card saved</p>
              <p className="lg-banner__m">Future invoices will use the card ending {last4}. Sample state only, nothing was charged.</p>
            </div>
          </div>
        )}

        <div className="lg-grid">
          <div style={{ display: 'grid', gap: 20 }}>
            <section className="lg-card" id="lg-card" aria-labelledby="lg-card-t">
              <h2 className="lg-card__t" id="lg-card-t">
                Card details
              </h2>
              <div className="lg-form">
                <div className="lg-f lg-f--full">
                  <label htmlFor="lg-name">Name on card</label>
                  <div className="lg-in">
                    <input id="lg-name" autoComplete="off" {...field('name')} />
                  </div>
                </div>
                <div className="lg-f lg-f--full">
                  <label htmlFor="lg-num">Card number</label>
                  <div className="lg-in">
                    <input id="lg-num" inputMode="numeric" autoComplete="off" {...field('num')} />
                    <span className="lg-brandtag" aria-hidden="true">
                      VISA
                    </span>
                  </div>
                </div>
                <div className="lg-f">
                  <label htmlFor="lg-exp">Expiry (MM / YY)</label>
                  <div className="lg-in">
                    <input id="lg-exp" className={expiryBad ? 'is-bad' : undefined} autoComplete="off" aria-invalid={expiryBad} {...field('exp')} />
                  </div>
                </div>
                <div className="lg-f">
                  <label htmlFor="lg-cvc">CVC</label>
                  <div className="lg-in">
                    <input id="lg-cvc" inputMode="numeric" autoComplete="off" {...field('cvc')} />
                  </div>
                </div>
                <div className="lg-f">
                  <label htmlFor="lg-country">Country</label>
                  <div className="lg-in">
                    <select id="lg-country" {...field('country')}>
                      <option>United States</option>
                      <option>Canada</option>
                      <option>United Kingdom</option>
                      <option>Nigeria</option>
                    </select>
                  </div>
                </div>
                <div className="lg-f">
                  <label htmlFor="lg-zip">ZIP / postal code</label>
                  <div className="lg-in">
                    <input id="lg-zip" autoComplete="off" {...field('zip')} />
                  </div>
                </div>
                <label className="lg-check">
                  <input type="checkbox" checked={isDefault} onChange={() => setIsDefault((value) => !value)} />
                  Make this the default card for future invoices
                </label>
              </div>
              <div className="lg-actions">
                <button className="lg-btn lg-btn--primary" type="button" disabled={saving} aria-busy={saving} onClick={save}>
                  {saving && (
                    <svg className="lg-spin" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                      <path d="M8 2a6 6 0 1 1-6 6" />
                    </svg>
                  )}
                  {saving ? 'Saving…' : failed ? 'Try again' : 'Save card'}
                </button>
                <button className="lg-btn lg-btn--secondary" type="button" onClick={() => setFields((current) => ({ ...current, ...START }))}>
                  Cancel
                </button>
                <p className="lg-fine">Sample form. Nothing is charged or stored.</p>
              </div>
            </section>

            <section className="lg-card" id="lg-invoices" aria-labelledby="lg-inv-t">
              <h2 className="lg-card__t" id="lg-inv-t">
                Recent invoices
              </h2>
              <table className="lg-table">
                <thead>
                  <tr>
                    <th scope="col">Invoice</th>
                    <th scope="col">Date</th>
                    <th scope="col">Amount</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>INV-0142</td>
                    <td>Dec 2, 2026</td>
                    <td>$24.00</td>
                    <td>
                      <span className="lg-st lg-st--failed">Failed</span>
                    </td>
                  </tr>
                  <tr>
                    <td>INV-0131</td>
                    <td>Nov 2, 2026</td>
                    <td>$24.00</td>
                    <td>
                      <span className="lg-st lg-st--paid">Paid</span>
                    </td>
                  </tr>
                  <tr>
                    <td>INV-0120</td>
                    <td>Oct 2, 2026</td>
                    <td>$24.00</td>
                    <td>
                      <span className="lg-st lg-st--paid">Paid</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </section>
          </div>

          <aside className="lg-side">
            <section className="lg-card" aria-labelledby="lg-plan-t">
              <h2 className="lg-card__t" id="lg-plan-t">
                Studio plan
              </h2>
              <p className="lg-plan__p">
                $24 <span>/ month</span>
              </p>
              <dl className="lg-dl">
                <dt>Renews</dt>
                <dd>Jan 2, 2027</dd>
                <dt>Seats</dt>
                <dd>3 of 5</dd>
                <dt>Billing email</dt>
                <dd>accounts@oakline.studio</dd>
              </dl>
            </section>
            <section className="lg-card" aria-labelledby="lg-diag-t">
              <div className="lg-diag__head">
                <h2 className="lg-card__t" id="lg-diag-t">
                  Session diagnostics
                </h2>
                <button className={`lg-btn lg-btn--sm ${copied === 'ok' ? 'lg-btn--copied' : 'lg-btn--secondary'}`} type="button" onClick={copyDiagnostics}>
                  {copied === 'ok' && (
                    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M3 7.5l2.5 2.5L11 4.5" />
                    </svg>
                  )}
                  <span aria-live="polite">{copied === 'ok' ? 'Copied' : copied === 'fail' ? 'Copy failed' : 'Copy diagnostics'}</span>
                </button>
              </div>
              <dl className="lg-diag">
                <dt>Request</dt>
                <dd>POST /v1/payment_methods</dd>
                <dt>Status</dt>
                <dd className={saved ? undefined : 'is-bad'}>{status}</dd>
                <dt>Code</dt>
                <dd className={saved ? undefined : 'is-bad'}>{code}</dd>
                <dt>Request ID</dt>
                <dd>{request.id}</dd>
                <dt>Time</dt>
                <dd>{request.time}</dd>
                <dt>Trace</dt>
                <dd>{TRACE}</dd>
              </dl>
            </section>
          </aside>
        </div>
      </div>
    </div>
  )
}
