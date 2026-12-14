import { useEffect } from 'react'
import { useLocation } from 'react-router'
import Button from '../components/ui/Button.jsx'
import TextLink from '../components/ui/TextLink.jsx'
import { Keys } from '../components/ui/Content.jsx'
import { Notice } from '../components/ui/Feedback.jsx'
import { getCapannLink } from '../components/frame/links.js'
import { useCapannStatus } from '../capann-detect.js'
import { useShortcutKeys } from '../platform.js'
import SampleStage from './samples/SampleStage.jsx'
import TeamPayoff from './samples/TeamPayoff.jsx'
import ShortcutColumns from './samples/ShortcutColumns.jsx'
import PhoneNotice from './samples/PhoneNotice.jsx'
import './samples/apps/sample-apps.css'
import './samples/samples-page.css'

// /samples, "See Capann in action" (Phase 6): three made-up sample apps to
// mark up with the installed extension, with example marks for visitors who
// don't have it yet. Everything here stays on the page: nothing is sent anywhere.

export default function SamplesPage() {
  const { pathname } = useLocation()
  const capann = useCapannStatus()
  const openKeys = useShortcutKeys(['Alt', 'Shift', 'S'])

  useEffect(() => {
    document.title = 'See Capann in action'
  }, [])

  return (
    <main className="cp-col">
      <header className="pg-head">
        <h1 className="type-page-title">See Capann in action</h1>
        <p className="pg-lead">
          Click the Capann icon in your browser’s toolbar, or press <Keys keys={openKeys} size="inline" />. Then mark up the page below. Nothing you do changes it.
        </p>
      </header>

      {capann === 'missing' && (
        <Notice
          role="status"
          className="pg-install"
          title="Install Capann to try this page"
          actions={
            <Button variant="secondary" size="sm" {...getCapannLink(pathname)}>
              Get Capann free
            </Button>
          }
        >
          Drawing, pointing, and recording happen in the Capann extension, and it’s free. Already installed? Reload this page.
        </Notice>
      )}

      <SampleStage capann={capann} />

      <p className="pg-note pg-note--under">
        Reset puts the sample back as it was. Example marks are drawings on the page, not Capann’s. It doesn’t clear your marks or recordings. All sample content is made up, and nothing is sent anywhere.
      </p>
      <p className="pg-note pg-note--under">
        Prefer a blank page? <TextLink to="/playground">Open the playground</TextLink> and draw on anything.
      </p>

      <TeamPayoff />
      <ShortcutColumns />
      <PhoneNotice />
    </main>
  )
}
