import { useState } from 'react'

// Northwind, a made-up design review tool (Phase 6's design-source/Northwind.dc.html).
// Its planted flaw: the order total sits far from the Pay button.

const COMMENTS = [
  { initials: 'MO', who: 'Maya Ortiz', time: '18 min ago', tag: 'Bug', text: 'The “Pay $148.00” button sits too close to the order total on smaller laptops. It looks like one block.', color: '#5B3B5F' },
  { initials: 'DS', who: 'Dev Shah', time: '42 min ago', tag: 'Suggestion', text: 'Can we show the delivery estimate beside the subtotal? Support keeps getting asked about it.', color: '#2F5566' },
  { initials: 'LF', who: 'Lina Fischer', time: '1 hr ago', tag: 'Question', text: 'Is the disabled state for the promo code field intentional? It reads as broken on first load.', color: '#4A5A36' },
  { initials: 'TR', who: 'Tomás Rivera', time: '2 hrs ago', tag: 'Bug', text: 'The card icon overlaps the expiry placeholder at 320px wide. Everything else holds up nicely.', color: '#6B4A36' },
]

const FILES = [
  { name: 'Checkout (desktop)', detail: 'Figma frame · 1440 × 1024' },
  { name: 'Checkout (mobile)', detail: 'Figma frame · 390 × 844' },
  { name: 'Order summary', detail: 'Component set · 8 variants' },
]

const VIEWS = [
  { id: 'overview', label: 'Overview', icon: OverviewIcon },
  { id: 'feedback', label: 'Feedback', icon: FeedbackIcon },
  { id: 'files', label: 'Files', icon: FilesIcon },
]

export default function Northwind() {
  const [view, setView] = useState('overview')
  const [requested, setRequested] = useState(false)
  const [done, setDone] = useState(() => COMMENTS.map(() => false))
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(0)

  const doneCount = done.filter(Boolean).length
  const openCount = COMMENTS.length - doneCount
  const words = query.trim().toLowerCase()
  const comments = COMMENTS.map((comment, index) => ({ ...comment, index, done: done[index] })).filter(
    ({ who, tag, text }) => !words || `${who} ${tag} ${text}`.toLowerCase().includes(words),
  )

  function toggleDone(index) {
    setDone((current) => current.map((value, i) => (i === index ? !value : value)))
  }

  return (
    <div className="nw">
      <header className="nw-top">
        <div className="nw-brand">
          <span className="nw-logo" aria-hidden="true">
            N
          </span>
          Northwind
        </div>
        <p className="nw-crumb">
          Website refresh / <b>Checkout</b>
        </p>
        <label className="nw-search">
          <span className="cp-sr">Search feedback</span>
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
            <circle cx="7" cy="7" r="5" />
            <path d="M11 11l3.5 3.5" strokeLinecap="round" />
          </svg>
          <input
            type="search"
            placeholder="Search feedback"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              if (event.target.value) setView('feedback')
            }}
          />
        </label>
        {/* The name includes the visible initials, so speech input can find the button. */}
        <button className="nw-av" type="button" data-tip="Signed in as Avery Chen">
          AC<span className="cp-sr">, signed in as Avery Chen</span>
        </button>
      </header>

      <div className="nw-body">
        <aside className="nw-side">
          <p className="nw-label">Workspace</p>
          <ul className="nw-nav">
            {VIEWS.map(({ id, label, icon: Icon }) => (
              <li key={id}>
                <button className="nw-navbtn" type="button" aria-current={view === id ? 'page' : undefined} onClick={() => setView(id)}>
                  <Icon />
                  {label}
                  {id === 'feedback' && (
                    <span className="nw-count" aria-label={`${openCount} open`}>
                      {openCount}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
          <div className="nw-proj">
            <p className="nw-proj__k">Project</p>
            <p className="nw-proj__n">Checkout refresh</p>
            <p className="nw-proj__d">
              3 files · {openCount} open {openCount === 1 ? 'comment' : 'comments'}
            </p>
            <div className="nw-chips" role="img" aria-label="Reviewers: Maya Ortiz, Dev Shah, Lina Fischer, Tomás Rivera and 2 more">
              <span className="nw-chip" style={{ background: '#5B3B5F' }}>MO</span>
              <span className="nw-chip" style={{ background: '#2F5566' }}>DS</span>
              <span className="nw-chip" style={{ background: '#4A5A36' }}>LF</span>
              <span className="nw-chip" style={{ background: '#6B4A36' }}>TR</span>
              <span className="nw-chip" style={{ background: '#2D2D38', color: '#9A9AA8' }}>+2</span>
            </div>
          </div>
        </aside>

        {/* Not <main>: the sample sits inside the page's own main. */}
        <div className="nw-main">
          {view === 'overview' && (
            <Overview openCount={openCount} requested={requested} onToggleRequest={() => setRequested((value) => !value)} />
          )}

          {view === 'feedback' && (
            <>
              <div className="nw-head">
                <div>
                  <p className="nw-kicker">Feedback</p>
                  <h1 className="nw-h1">Open comments</h1>
                  <p className="nw-sub">
                    {openCount} open · {doneCount} resolved
                  </p>
                </div>
                <span className={`nw-pill ${openCount ? '' : 'nw-pill--ok'}`.trim()}>{openCount ? 'Needs review' : 'All clear'}</span>
              </div>
              {comments.length > 0 ? (
                <ul className="nw-coms">
                  {comments.map((comment) => (
                    <li key={comment.who} className={`nw-com ${comment.done ? 'is-done' : ''}`.trim()}>
                      <span className="nw-ini" style={{ background: comment.color }} aria-hidden="true">
                        {comment.initials}
                      </span>
                      <div className="nw-com__meta">
                        <span className="nw-com__who">{comment.who}</span>
                        <span className="nw-com__time">{comment.time}</span>
                        <span className={`nw-tag nw-tag--${comment.tag.toLowerCase()}`}>{comment.tag}</span>
                      </div>
                      <p className="nw-com__text">{comment.text}</p>
                      <button
                        className={`nw-btn nw-btn--sm ${comment.done ? 'nw-btn--quiet' : 'nw-btn--outline'} nw-com__btn`}
                        type="button"
                        aria-pressed={comment.done}
                        onClick={() => toggleDone(comment.index)}
                      >
                        {comment.done && <CheckIcon size={13} strokeWidth={2} />}
                        {comment.done ? 'Resolved' : 'Resolve'}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="nw-empty" role="status">
                  No comments match “{query}”. Try another word or clear the search.
                </p>
              )}
            </>
          )}

          {view === 'files' && (
            <>
              <div className="nw-head">
                <div>
                  <p className="nw-kicker">Files</p>
                  <h1 className="nw-h1">Project files</h1>
                  <p className="nw-sub">3 items · shared with 6 reviewers</p>
                </div>
              </div>
              <div className="nw-files">
                {FILES.map((file, index) => {
                  const isSelected = selected === index
                  return (
                    <div key={file.name} className={`nw-file ${isSelected ? 'is-sel' : ''}`.trim()}>
                      <div className="nw-thumb" aria-hidden="true">
                        <span style={{ width: '70%' }} />
                        <span style={{ width: '90%' }} />
                        <span style={{ width: '50%' }} />
                      </div>
                      <p className="nw-file__n">{file.name}</p>
                      <p className="nw-file__d">{file.detail}</p>
                      <button
                        className={`nw-btn nw-btn--sm ${isSelected ? 'nw-btn--quiet' : 'nw-btn--outline'}`}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => setSelected(index)}
                      >
                        {isSelected ? 'Selected' : 'Select'}
                      </button>
                    </div>
                  )
                })}
              </div>
              <div className="nw-selinfo" role="status">
                <b>{FILES[selected].name}</b> · {FILES[selected].detail}
                <p>Local demo selection. Nothing is uploaded.</p>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function Overview({ openCount, requested, onToggleRequest }) {
  return (
    <>
      <div className="nw-head">
        <div>
          <p className="nw-kicker">Website refresh</p>
          <h1 className="nw-h1">Checkout</h1>
          <p className="nw-sub">Reviewing the new payment step · updated 12 minutes ago</p>
        </div>
        <div>
          <button className={`nw-btn ${requested ? 'nw-btn--quiet' : 'nw-btn--primary'}`} type="button" aria-pressed={requested} onClick={onToggleRequest}>
            {requested ? 'Undo request' : 'Request changes'}
            {!requested && (
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                <path d="M4 10l6-6M5 4h5v5" />
              </svg>
            )}
          </button>
        </div>
      </div>
      {requested && (
        <p className="nw-banner" role="status">
          <b>Changes requested.</b> This is sample state only, nobody was notified. Draw on the preview so your team can see exactly what you mean.
        </p>
      )}
      <div className="nw-metrics">
        <div className="nw-metric">
          <p className="nw-metric__k">Open comments</p>
          <p className="nw-metric__v">{openCount}</p>
          <p className="nw-metric__d">+3 since yesterday</p>
        </div>
        <div className="nw-metric">
          <p className="nw-metric__k">Approval</p>
          <p className="nw-metric__v">82%</p>
          <p className="nw-metric__d">Up from 74% last week</p>
        </div>
        <div className="nw-metric">
          <p className="nw-metric__k">Median response</p>
          <p className="nw-metric__v">3.2h</p>
          <p className="nw-metric__d" style={{ color: '#9A9AA8' }}>
            Across 6 reviewers
          </p>
        </div>
      </div>
      <section className="nw-card" aria-labelledby="nw-prev">
        <div className="nw-card__head">
          <h2 className="nw-card__t" id="nw-prev">
            Payment step preview
          </h2>
          <p className="nw-card__m">Desktop · 1440 × 1024</p>
          <span className="nw-pill">Needs eyes</span>
        </div>
        <div className="nw-win">
          <div className="nw-win__bar" aria-hidden="true">
            <i />
            <i />
            <i />
            <em className="nw-win__url">northwind.shop/checkout</em>
          </div>
          <div className="nw-shop">
            <div>
              <h3>Order summary</h3>
              <div className="nw-ph">
                <span style={{ width: '58%' }} />
                <span style={{ width: '16%' }} />
              </div>
              <div className="nw-ph">
                <span style={{ width: '44%' }} />
                <span style={{ width: '14%' }} />
              </div>
              <div className="nw-ph">
                <span style={{ width: '36%' }} />
                <span style={{ width: '12%' }} />
              </div>
              <div className="nw-total">
                <span>Total</span>
                <span>$148.00</span>
              </div>
            </div>
            <div>
              <div className="nw-field">
                <span>Card number</span>
                <b>
                  4242 4242 4242 4242
                  <svg width="22" height="14" viewBox="0 0 22 14" aria-hidden="true">
                    <rect x="0.5" y="0.5" width="21" height="13" rx="2.5" fill="#E6E2D9" stroke="#C9C4B8" />
                    <rect x="3" y="4" width="5" height="4" rx="1" fill="#B8B2A4" />
                  </svg>
                </b>
              </div>
              <div className="nw-row2">
                <div className="nw-field">
                  <span>Expiry</span>
                  <b>04 / 28</b>
                </div>
                <div className="nw-field">
                  <span>CVC</span>
                  <b>•••</b>
                </div>
              </div>
              <button className="nw-pay" type="button">
                Pay $148.00
              </button>
              <p className="nw-fine">Sample interface. No payment is taken.</p>
            </div>
          </div>
        </div>
      </section>
      <section className="nw-card" aria-labelledby="nw-act">
        <div className="nw-card__head">
          <h2 className="nw-card__t" id="nw-act">
            Recent activity
          </h2>
        </div>
        <ul className="nw-acts">
          <li className="nw-act">
            <span className="nw-ini" style={{ background: '#5B3B5F' }} aria-hidden="true">MO</span>
            <span>
              <b>Maya Ortiz</b> left 3 comments on the payment step
            </span>
            <time>18 min ago</time>
          </li>
          <li className="nw-act">
            <span className="nw-ini" style={{ background: '#2F5566' }} aria-hidden="true">DS</span>
            <span>
              <b>Dev Shah</b> approved the empty cart state
            </span>
            <time>1 hr ago</time>
          </li>
          <li className="nw-act">
            <span className="nw-ini" style={{ background: '#4A5A36' }} aria-hidden="true">LF</span>
            <span>
              <b>Lina Fischer</b> uploaded “Checkout (mobile)”
            </span>
            <time>2 hrs ago</time>
          </li>
        </ul>
      </section>
    </>
  )
}

function CheckIcon({ size = 14, strokeWidth = 2.2 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 7.5l2.5 2.5L11 4.5" />
    </svg>
  )
}

function OverviewIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <rect x="1.5" y="1.5" width="5.5" height="5.5" rx="1.5" />
      <rect x="9" y="1.5" width="5.5" height="5.5" rx="1.5" />
      <rect x="1.5" y="9" width="5.5" height="5.5" rx="1.5" />
      <rect x="9" y="9" width="5.5" height="5.5" rx="1.5" />
    </svg>
  )
}

function FeedbackIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M2 3.5A2 2 0 0 1 4 1.5h8a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7l-3.5 3v-3H4a2 2 0 0 1-2-2z" />
    </svg>
  )
}

function FilesIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M3 1.5h6l4 4v8a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1z" />
    </svg>
  )
}
