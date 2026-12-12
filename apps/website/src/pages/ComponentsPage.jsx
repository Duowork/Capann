import { useEffect, useState } from 'react'
import { ArrowClockwise, ArrowCounterClockwise, ArrowsOutSimple, Briefcase, ChalkboardTeacher, Kanban, Moon, Rocket, Sun, XCircle } from '@phosphor-icons/react'
import Accordion from '../components/ui/Accordion.jsx'
import Button from '../components/ui/Button.jsx'
import { BrowserSupport, HairlineList, HairlineRow, Keys, ProductShot } from '../components/ui/Content.jsx'
import Dialog from '../components/ui/Dialog.jsx'
import { InlineError, Notice, StatusLine } from '../components/ui/Feedback.jsx'
import IconButton, { QuietControl } from '../components/ui/IconButton.jsx'
import { CornerFrame, LaserDot, PenStroke, RecordingDot } from '../components/ui/Motif.jsx'
import Tabs, { TabPanel } from '../components/ui/Tabs.jsx'
import TextLink from '../components/ui/TextLink.jsx'

// /foundations/components, in dev only (App.jsx leaves it out of the
// production build): every Phase 2 component in both themes, to compare with
// the design's preview (preview/components.png). The hover and focus samples
// use the stylesheet's `is-hover` / `is-focus` classes; everything else is live.

const AUDIENCES = [
  { id: 'founders', label: 'Founders', icon: Rocket },
  { id: 'product', label: 'Product teams', icon: Kanban },
  { id: 'consultants', label: 'Consultants', icon: Briefcase },
  { id: 'educators', label: 'Educators and trainers', icon: ChalkboardTeacher },
]

const FAQ = [
  { id: 'audio', title: 'Does Capann record audio?', content: 'Yes. Turn on the microphone, tab audio, or both before you start recording.' },
  { id: 'browsers', title: 'Which browsers does it work in?', content: 'Chrome, Edge, Brave and other Chromium browsers.' },
]

function Label({ children }) {
  return <p className="m-0 mb-3 text-[12px] leading-[1.4] font-medium text-muted">{children}</p>
}

const ROW = 'flex flex-wrap items-center gap-x-4 gap-y-3'

function Pane({ theme }) {
  const [tab, setTab] = useState('founders')
  const [dialogOpen, setDialogOpen] = useState(false)

  return (
    <section data-theme={theme} aria-label={`${theme} theme`} className="grid content-start gap-9 bg-page p-10 text-body">
      <p className="m-0 text-[12px] font-medium text-muted">{theme} theme</p>

      <div>
        <Label>Button: primary, hover, secondary, save, small, busy, disabled</Label>
        <div className={ROW}>
          <Button>Get Capann free</Button>
          <Button className="is-hover">Get Capann free</Button>
          <Button variant="secondary">See it on a sample page</Button>
          <Button variant="save">Save</Button>
          <Button size="sm">Get Capann free</Button>
          <Button busy>Opening checkout…</Button>
          <Button disabled>Pay $3.50 for 7 days</Button>
          <Button className="is-focus">Focused</Button>
        </div>
      </div>

      <div>
        <Label>TextLink: default, hover, muted, focus</Label>
        <div className={ROW}>
          <TextLink to="/privacy">Read the privacy policy</TextLink>
          <TextLink href="#hovered" className="is-hover">
            Hovered link
          </TextLink>
          <TextLink href="#muted" variant="muted">
            Muted link
          </TextLink>
          <TextLink href="#focused" className="is-focus">
            Focused link
          </TextLink>
          <TextLink href="https://duowork.tech" variant="muted" external>
            duowork.tech
          </TextLink>
        </div>
      </div>

      <div>
        <Label>IconButton and QuietControl: rest, hover, focus</Label>
        <div className={ROW}>
          <IconButton label="Switch to light mode" icon={Sun} />
          <IconButton label="Switch to dark mode" icon={Moon} className="is-hover" />
          <IconButton label="Close" icon={XCircle} className="is-focus" />
          <QuietControl icon={ArrowCounterClockwise} label="Reset" />
          <QuietControl icon={ArrowsOutSimple} label="Maximize" className="is-hover" />
        </div>
      </div>

      <div>
        <Label>Tabs</Label>
        <Tabs label="Who it’s for" idPrefix={`${theme}-audience`} tabs={AUDIENCES} selected={tab} onSelect={setTab} />
        <TabPanel idPrefix={`${theme}-audience`} tabId={tab}>
          {AUDIENCES.find((audience) => audience.id === tab).label}: one line on how they use Capann.
        </TabPanel>
      </div>

      <div>
        <Label>Notice: info, success, error</Label>
        <div className="grid gap-3">
          <Notice title="Capann is not installed in this browser">Add it from the Chrome Web Store, then come back to this page.</Notice>
          <Notice tone="success" title="You’re on Premium">
            Stopping a recording now gives you a link.
          </Notice>
          <Notice
            tone="error"
            title="Payment didn’t go through"
            actions={
              <Button variant="secondary" size="sm" icon={ArrowClockwise}>
                Check again
              </Button>
            }
          >
            Nothing was charged. Try again, or use another card.
          </Notice>
        </div>
      </div>

      <div>
        <Label>Accordion</Label>
        <Accordion items={FAQ} defaultOpen={['audio']} headingLevel={2} />
      </div>

      <div>
        <Label>Keycap, StatusLine, InlineError, Recording dot</Label>
        <div className={ROW}>
          <Keys keys={['Alt', 'Shift', 'D']} />
          <Keys keys={['Esc']} size="md" />
          <StatusLine>Checking your upgrade with Capann…</StatusLine>
          <RecordingDot>Recording</RecordingDot>
        </div>
        <InlineError>Enter a number of days from 2 to 30.</InlineError>
        <p className="mt-4 mb-0">
          Press <Keys keys={['Alt', 'Shift', 'S']} size="inline" /> to open Capann.
        </p>
        <StatusLine busy className="mt-3">
          Opening checkout…
        </StatusLine>
      </div>

      <div>
        <Label>BrowserSupport (hero version)</Label>
        <BrowserSupport />
      </div>

      <div>
        <Label>Dialog on scrim</Label>
        <div className="cp-scrim relative min-h-[340px] rounded-md">
          <div className="cp-dialog" role="dialog" aria-label="Capann in 60 seconds">
            <div className="cp-dialog__head">
              <p className="cp-dialog__title">Capann in 60 seconds</p>
              <IconButton label="Close" icon={XCircle} />
            </div>
            <div className="cp-dialog__video" />
          </div>
        </div>
        <Button variant="secondary" size="sm" className="mt-4" onClick={() => setDialogOpen(true)}>
          Open the dialog
        </Button>
        {dialogOpen && (
          <Dialog title="Capann in 60 seconds" onClose={() => setDialogOpen(false)}>
            <div className="cp-dialog__video" />
          </Dialog>
        )}
      </div>

      <div>
        <Label>ProductShot with corner frame (Motif)</Label>
        <ProductShot>
          <CornerFrame style={{ inset: 16 }} />
        </ProductShot>
      </div>

      <div>
        <Label>HairlineList, pen stroke, laser dot</Label>
        <HairlineList>
          <HairlineRow title="Checkout review" description="Recorded on the Feedback sample" meta="6 days left" />
          <HairlineRow title="Onboarding walkthrough" description="Recorded on the Teaching sample" meta="2 days left" />
        </HairlineList>
        <div className={`${ROW} mt-6`}>
          <PenStroke viewBox="0 0 160 40" d="M4 30 C 40 6, 80 6, 156 22" className="w-40 h-10" />
          <LaserDot />
        </div>
      </div>
    </section>
  )
}

export default function ComponentsPage() {
  useEffect(() => {
    document.title = 'Components · Capann'
  }, [])

  return (
    <main className="grid lg:grid-cols-2">
      <h1 className="sr-only">Capann components</h1>
      <Pane theme="dark" />
      <Pane theme="light" />
    </main>
  )
}
