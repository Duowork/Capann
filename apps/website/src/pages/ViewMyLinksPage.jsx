import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { ArrowSquareOut, Image, Play } from '@phosphor-icons/react'
import { ApiError, listLinks } from '@capann/api-client'
import { RETENTION_DAYS, linkKind } from '@capann/contract'
import Button from '../components/ui/Button.jsx'
import { Notice } from '../components/ui/Feedback.jsx'
import { API_URL } from '../premium/config.js'
import { formatSize, formatUploaded } from '../premium/link-format.js'
import { CopyLinkButton, TimeLeft } from '../premium/LinkParts.jsx'
import { Lead, Notices, PageTitle, PremiumPage, RetryButton, StatusLine } from '../premium/PremiumLayout.jsx'
import { RecordingPlayer } from '../premium/RecordingPlayer.jsx'
import { usePrivatePage } from '../premium/usePrivatePage.js'

// /view-my-links?token=… — link recovery, emailed from the side panel's
// "Lost a link?". The links token lasts 15 minutes and is reusable, so loading
// on page load (and on reload) is fine. One LinkRow per link, screenshots and
// recordings, newest first; Play or View (or the row's date or address) opens
// it on its own page, `?play=<id>` (RecordingPlayer), and leaving it puts
// focus back on that row's button.

/** "screenshot" or "recording", from the link's address (`.png` is a screenshot). */
const noun = (item) => linkKind(item.url)
const titleOf = (item) => `${noun(item) === 'screenshot' ? 'Screenshot' : 'Recording'} from ${formatUploaded(item.uploadedAt)}`

const EXPIRED_TOKEN = 'This link expired. Request a new one from Capann’s side panel (Lost a link?).'
const TICK_MS = 30_000
const ANNOUNCE_MS = 2500

function retentionDays(seconds) {
  const days = Math.round((Number(seconds) || 0) / 86_400)
  return days > 0 ? days : RETENTION_DAYS
}

function copyMessage(copied, item) {
  return copied
    ? `Link to the ${noun(item)} from ${formatUploaded(item.uploadedAt)} copied.`
    : 'Couldn’t copy the link. Open it and copy the address instead.'
}

/** Current time, refreshed every `intervalMs` and whenever the tab becomes visible. */
function useClock(intervalMs) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const tick = () => setNow(Date.now())
    const timer = setInterval(tick, intervalMs)
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [intervalMs])
  return now
}

/** One shared screenshot or recording. An expired one is greyed and has no actions. */
function LinkRow({ item, remainingMs, onPlay, onCopied }) {
  const live = remainingMs > 0
  const uploaded = formatUploaded(item.uploadedAt)
  const screenshot = noun(item) === 'screenshot'
  const verb = screenshot ? 'View' : 'Play'
  const size = formatSize(item.size)
  const address = item.url.replace(/^https?:\/\//, '')
  const labelId = `link-${item.id}-label`
  const play = () => onPlay(item)

  const date = <time dateTime={item.uploadedAt}>{uploaded}</time>
  // Cut in the middle: the head takes the ellipsis, the last four characters stay.
  const url = (
    <>
      <span className="lr__head">{address.slice(0, -4)}</span>
      <span className="lr__tail">{address.slice(-4)}</span>
    </>
  )

  return (
    <li className="lr">
      <span id={labelId} hidden>
        {titleOf(item)}
      </span>
      <div className="lr__main">
        <div className="lr__l1">
          {live ? (
            <button type="button" className="lr__date" onClick={play} aria-label={`${verb} the ${noun(item)} from ${uploaded}`}>
              {date}
            </button>
          ) : (
            <span className="lr__date lr__date--off">{date}</span>
          )}
          <TimeLeft remainingMs={remainingMs} />
        </div>
        <div className="lr__l2">
          {size && (
            <>
              <span className="lr__size">{screenshot ? 'Screenshot' : 'Recording'}</span>
              <span aria-hidden="true">·</span>
              <span className="lr__size">{size}</span>
              <span aria-hidden="true">·</span>
            </>
          )}
          {live ? (
            <button type="button" className="lr__url" onClick={play} aria-label={`${verb} ${address}`}>
              {url}
            </button>
          ) : (
            <span className="lr__url lr__url--off">{url}</span>
          )}
        </div>
      </div>

      {live && (
        <div className="lr__actions">
          <Button size="sm" icon={screenshot ? Image : Play} onClick={play} data-play={item.id} aria-describedby={labelId}>
            {verb}
          </Button>
          <CopyLinkButton url={item.url} onResult={(copied) => onCopied(copyMessage(copied, item))} aria-describedby={labelId} />
          <Button
            variant="secondary"
            size="sm"
            icon={ArrowSquareOut}
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-describedby={labelId}
          >
            Open
            <span className="sr-only"> (opens in a new tab)</span>
          </Button>
        </div>
      )}
    </li>
  )
}

export default function ViewMyLinksPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const token = (searchParams.get('token') || '').trim()
  const playId = searchParams.get('play')

  const [state, setState] = useState({ status: 'loading' })
  const [loadRun, setLoadRun] = useState(0)
  const [announcement, setAnnouncement] = useState('')
  const announceTimer = useRef(0)
  useEffect(() => () => clearTimeout(announceTimer.current), [])
  const now = useClock(TICK_MS)

  useEffect(() => {
    if (!token) return undefined
    const controller = new AbortController()
    listLinks(API_URL, token, { signal: controller.signal }).then(
      (data) => {
        // Run countdowns on server time: skew = server clock − this clock.
        const serverNow = Date.parse(data.now)
        setState({
          status: 'ready',
          data,
          skewMs: Number.isFinite(serverNow) ? serverNow - Date.now() : 0,
        })
      },
      (error) => {
        if (error?.name === 'AbortError') return
        setState({
          status: 'error',
          expired: error instanceof ApiError && error.status === 401,
          message: error?.message,
        })
      },
    )
    return () => controller.abort()
  }, [token, loadRun])

  const ready = state.status === 'ready'
  const items = ready && Array.isArray(state.data.items) ? state.data.items : []
  const serverNow = now + (ready ? state.skewMs : 0)
  const remaining = (item) => Date.parse(item.expiresAt) - serverNow
  const playing = (playId && items.find((item) => item.id === playId)) || null
  const playingTitle = playing ? titleOf(playing) : ''

  usePrivatePage(playing ? `${playingTitle} · Capann` : 'Your links · Capann')

  // The list's address: this one without `play`.
  const listParams = new URLSearchParams(searchParams)
  listParams.delete('play')
  const listSearch = `?${listParams}`

  // A `play` that isn't in the list (gone, or a bad address): show the list.
  const stalePlay = ready && Boolean(playId) && !playing
  useEffect(() => {
    if (stalePlay) setSearchParams(new URLSearchParams(listSearch), { replace: true })
  }, [stalePlay, listSearch, setSearchParams])

  // Opening the player starts it at the top; leaving it goes back to where the
  // list was, with focus on that row's Play (or the heading, if the row has
  // expired since). Both jump: the page's smooth scrolling is for anchors.
  const listScroll = useRef(null)
  const shownPlay = playing?.id ?? null
  const previousPlay = useRef(shownPlay)
  useLayoutEffect(() => {
    const was = previousPlay.current
    previousPlay.current = shownPlay
    if (shownPlay && shownPlay !== was) {
      window.scrollTo({ top: 0, behavior: 'instant' })
    } else if (!shownPlay && was) {
      const restore = listScroll.current
      if (restore !== null) window.scrollTo({ top: restore, behavior: 'instant' })
      const target = document.querySelector(`[data-play="${CSS.escape(was)}"]`) ?? document.querySelector('main h1')
      if (target && target.tagName === 'H1') target.setAttribute('tabindex', '-1')
      target?.focus({ preventScroll: restore !== null })
    }
  }, [shownPlay])

  function openPlayer(item) {
    listScroll.current = window.scrollY
    const next = new URLSearchParams(searchParams)
    next.set('play', item.id)
    setSearchParams(next, { state: { fromList: true } })
  }

  // "Your links": back in history when the list is the page before, so the
  // browser's Back and Forward stay in step; otherwise replace the address.
  function backToList(event) {
    event.preventDefault()
    if (location.state?.fromList) navigate(-1)
    else setSearchParams(new URLSearchParams(listSearch), { replace: true })
  }

  function retry() {
    setState({ status: 'loading' })
    setLoadRun((run) => run + 1)
  }

  function announce(message) {
    setAnnouncement(message)
    clearTimeout(announceTimer.current)
    announceTimer.current = setTimeout(() => setAnnouncement(''), ANNOUNCE_MS)
  }

  if (!token) {
    return (
      <PremiumPage column="list">
        <PageTitle>Your links</PageTitle>
        <Notices>
          <Notice tone="error" role="alert" title="This page needs the link from your email">
            Request a new one from Capann’s side panel (Lost a link?).
          </Notice>
        </Notices>
      </PremiumPage>
    )
  }

  if (playing) {
    return (
      <PremiumPage column="player">
        <RecordingPlayer
          key={playing.id}
          item={playing}
          title={playingTitle}
          remainingMs={remaining(playing)}
          backTo={{ search: listSearch }}
          onBack={backToList}
          onCopied={(copied) => announce(copyMessage(copied, playing))}
        />
        <StatusLine quiet>{announcement}</StatusLine>
      </PremiumPage>
    )
  }

  const liveCount = items.filter((item) => remaining(item) > 0).length
  const days = ready ? retentionDays(state.data.retentionSeconds) : RETENTION_DAYS

  return (
    <PremiumPage column="list">
      <PageTitle>Your links</PageTitle>
      {ready && (
        <Lead>
          {liveCount > 0
            ? `${liveCount} live ${liveCount === 1 ? 'link' : 'links'} for ${state.data.email}, newest first. Each link lasts ${days} days, then clears itself.`
            : `No live links for ${state.data.email}. Each link lasts ${days} days, then clears itself.`}
        </Lead>
      )}

      <StatusLine busy quiet={state.status !== 'loading'}>
        {state.status === 'loading' ? 'Loading your links…' : announcement}
      </StatusLine>

      {state.status === 'error' && (
        <Notices>
          {state.expired ? (
            <Notice tone="error" role="alert" title="Link expired">
              {EXPIRED_TOKEN}
            </Notice>
          ) : (
            <Notice
              tone="error"
              role="alert"
              title="Couldn’t load your links"
              actions={
                <RetryButton small onClick={retry}>
                  Try again
                </RetryButton>
              }
            >
              {state.message || 'Something went wrong. Try again in a moment.'}
            </Notice>
          )}
        </Notices>
      )}

      {items.length > 0 && (
        <ul className="cp-hlist pm-links" aria-label="Your shared screenshots and recordings">
          {items.map((item) => (
            <LinkRow key={item.id} item={item} remainingMs={remaining(item)} onPlay={openPlayer} onCopied={announce} />
          ))}
        </ul>
      )}
    </PremiumPage>
  )
}
