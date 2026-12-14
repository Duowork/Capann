import { useEffect, useState } from 'react'
import TextLink from '../components/ui/TextLink.jsx'
import './privacy/privacy-page.css'

// /privacy: the policy text is the owner's and stays word for word. Layout
// and type are Phase 7's (privacy/privacy-page.css): the heading and intro,
// then the sticky contents list beside the document from 1024px.

const SECTIONS = [
  ['information-we-handle', 'Information we handle'],
  ['how-we-use-information', 'How we use information'],
  ['data-processing-storage-transmission', 'Data processing, storage, and transmission'],
  ['third-party-service-providers-and-analytics', 'Third-party service providers and analytics'],
  ['browser-permissions', 'Browser permissions'],
  ['retention-and-deletion', 'Data retention and deletion'],
  ['security', 'Security'],
  ['childrens-privacy', 'Children’s privacy'],
  ['changes', 'Changes to this policy'],
  ['contact', 'Contact us'],
]
const TITLES = Object.fromEntries(SECTIONS)

function Paragraph({ children }) {
  return <p className="pv-p">{children}</p>
}

function SubHeading({ children }) {
  return <h3 className="pv-h3">{children}</h3>
}

function Bullets({ items }) {
  return (
    <ul className="pv-ul">
      {items.map(([lead, text], index) => (
        <li key={index}>
          {lead && <strong className="pv-lead">{lead} </strong>}
          {text}
        </li>
      ))}
    </ul>
  )
}

function Section({ id, children }) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="pv-sec">
      <h2 id={`${id}-heading`} className="pv-h2">
        {TITLES[id]}
      </h2>
      {children}
    </section>
  )
}

/** The section being read: the last one whose heading has passed under the header. */
function useActiveSection() {
  const [active, setActive] = useState(SECTIONS[0][0])
  useEffect(() => {
    let frame = 0
    const update = () => {
      frame = 0
      let current = SECTIONS[0][0]
      for (const [id] of SECTIONS) {
        const el = document.getElementById(id)
        if (el && el.getBoundingClientRect().top <= 160) current = id
      }
      // At the very bottom, the last section is the one being read.
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) current = SECTIONS.at(-1)[0]
      setActive(current)
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [])
  return active
}

export default function PrivacyPage() {
  const active = useActiveSection()

  useEffect(() => {
    document.title = 'Capann privacy policy'
  }, [])

  return (
    <main className="cp-col">
      <header className="pv-head">
        <h1 className="type-page-title">Privacy policy</h1>
        <div className="pv-intro">
          <p>
            Capann is a browser extension developed by Duowork that helps people communicate visually on webpages through drawing, pointing, highlighting, screenshots, and screen recordings.
          </p>
          <p>
            This Privacy Policy explains what information Capann processes, how it is used and stored, when it is shared, and how users can exercise control over their information.
          </p>
        </div>
        <p className="pv-date">
          Effective <time dateTime="2026-10-28">October 28, 2026</time> · Updated <time dateTime="2026-12-14">December 14, 2026</time>
        </p>
      </header>
      <hr className="pv-rule" />

      <div className="pv-body">
        <aside className="pv-aside">
          <nav className="pv-toc" aria-labelledby="pv-toc-heading">
            <p className="pv-toc__h" id="pv-toc-heading">
              On this page
            </p>
            <ol>
              {SECTIONS.map(([id, label]) => (
                <li key={id}>
                  <a href={`#${id}`} aria-current={id === active ? 'location' : undefined}>
                    {label}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        </aside>

        <article className="pv-doc">
          <Section id="information-we-handle">
            <SubHeading>Webpage content</SubHeading>
            <Paragraph>
              When you activate Capann on a webpage, the extension accesses the active tab as necessary to provide annotation and capture features you initiate.
            </Paragraph>

            <SubHeading>Annotations and feedback</SubHeading>
            <Paragraph>
              Capann processes drawings, highlights, pointers, and explanatory annotations you create to provide its visual communication features. Your annotations may contain information visible on the webpage you choose to mark up.
            </Paragraph>

            <SubHeading>Screenshots and recordings</SubHeading>
            <Paragraph>
              When you initiate a screenshot or recording, Capann processes the captured content in your browser. Depending on the feature used, recordings may include browser-tab content, camera video, and audio.
            </Paragraph>
            <Paragraph>
              Captured content may contain personal or confidential information visible or audible during the session. You should review sensitive content before sharing it.
            </Paragraph>

            <SubHeading>Shared content</SubHeading>
            <Paragraph>
              If you choose to generate a shareable link, the associated content is transmitted to Capann’s sharing service and stored using Cloudflare R2 so that it can be accessed through the link.
            </Paragraph>
            <Paragraph>
              Capann intends to make shared content available for seven days. Automatic deletion after that period is planned but not yet implemented, so shared content may remain accessible through its link until the retention mechanism is in place.
            </Paragraph>
            <Paragraph>
              Anyone with access to a shareable link may be able to view its associated content. Do not share sensitive information unless you are comfortable with the people who may access it.
            </Paragraph>

            <SubHeading>Extension settings</SubHeading>
            <Paragraph>
              Capann may store settings and other limited information necessary to maintain extension preferences and feature functionality.
            </Paragraph>

            <SubHeading>Account and purchase information</SubHeading>
            <Paragraph>
              As account and paid-feature functionality is introduced, Capann may process information such as your name, email address, purchase reference, transaction status, and subscription or entitlement details, where applicable.
            </Paragraph>
            <Paragraph>
              Payments are handled by Bachs Technologies Limited. Payment information is processed as necessary to complete transactions and verify purchases. Capann does not require payment card details for its annotation features.
            </Paragraph>
          </Section>

          <Section id="how-we-use-information">
            <Paragraph>Capann uses information to:</Paragraph>
            <Bullets
              items={[
                [null, 'Provide drawing, highlighting, pointing, and annotation tools.'],
                [null, 'Capture screenshots and recordings when you initiate those actions.'],
                [null, 'Generate and deliver shareable links when you request them.'],
                [null, 'Store shared content so it can be accessed through shareable links.'],
                [null, 'Verify purchases and provide access to paid features.'],
                [null, 'Maintain extension settings and essential functionality.'],
                [null, 'Protect the service and investigate technical or security issues where necessary.'],
              ]}
            />
            <Paragraph>
              Capann does not use webpage content, screenshots, recordings, or annotations for unrelated purposes.
            </Paragraph>
          </Section>

          <Section id="data-processing-storage-transmission">
            <Paragraph>
              Capann processes annotations and captures in the browser when users use those features.
            </Paragraph>
            <Paragraph>
              When users choose to create a shareable link, the selected content is uploaded to Capann’s sharing service and stored using Cloudflare R2. The uploaded content may contain webpage information, annotations, screenshots, screen recordings, camera video, or audio, depending on what the user chooses to capture.
            </Paragraph>
            <Paragraph>
              Shared content is accessible to people who obtain the corresponding shareable link. Users should avoid sharing sensitive information unless they are comfortable with the potential recipients accessing it.
            </Paragraph>
            <Paragraph>
              Capann intends to implement automatic deletion of shared content after seven days. Until this functionality is implemented and verified, users should not rely on seven-day deletion as a guaranteed retention limit. The availability of shared content and its deletion will depend on the sharing service’s implemented retention controls.
            </Paragraph>
            <Paragraph>
              Files downloaded to a user’s device are separate from cloud-hosted copies and are not automatically deleted when a shareable link expires.
            </Paragraph>
          </Section>

          <Section id="third-party-service-providers-and-analytics">
            <Paragraph>
              Duowork does not sell users’ personal information.
            </Paragraph>
            <Paragraph>
              Capann does not currently use analytics services to track users’ activity.
            </Paragraph>
            <Paragraph>
              Capann uses Cloudflare R2 to store content users choose to share through generated links. Consequently, selected screenshots and recordings are transmitted to Cloudflare’s storage infrastructure for this purpose.
            </Paragraph>
            <Paragraph>
              Payment processing is handled by Bachs Technologies Limited where applicable. Information necessary to process or verify purchases may be shared with that provider. When you cancel Premium, Capann sends the cancellation to that provider so the subscription stops renewing.
            </Paragraph>
            <Paragraph>
              These service providers may process information as necessary to deliver their respective services. Their handling of information is subject to their applicable terms and privacy policies.
            </Paragraph>
            <Paragraph>
              Information may also be disclosed where necessary to comply with applicable legal obligations or respond to valid legal requests.
            </Paragraph>
          </Section>

          <Section id="browser-permissions">
            <Paragraph>
              Capann requests permissions necessary to provide its functionality. Depending on the installed version, these may include:
            </Paragraph>
            <Bullets
              items={[
                ['Active tab access:', 'to annotate or capture the webpage you choose.'],
                ['Storage:', 'to maintain necessary settings or extension state.'],
                ['Downloads:', 'to save screenshots, recordings, or other files you request.'],
                ['Tab capture:', 'to capture browser-tab content for recording or related features.'],
                ['Camera and microphone access:', 'where recording functionality uses camera or audio input and the relevant permissions have been granted.'],
                ['Audio capture:', 'to include audio in a user-initiated recording when audio capture is supported and enabled.'],
              ]}
            />
            <Paragraph>
              Capann uses these capabilities to provide its stated features. Recording and capture actions are initiated by the user.
            </Paragraph>
            <Paragraph>
              Capann captures audio as part of a user-initiated recording when audio capture is supported and enabled. This allows users to explain their walkthroughs verbally and create more useful visual demonstrations. Audio capture is limited to the recording functionality and is not used for unrelated monitoring.
            </Paragraph>
          </Section>

          <Section id="retention-and-deletion">
            <Paragraph>
              Capann intends to implement automatic deletion of shared content after seven days. Until that mechanism is implemented and verified, shared content may remain accessible through its shareable link, and users should not rely on seven-day deletion as a guaranteed retention limit.
            </Paragraph>
            <Paragraph>
              Users may also delete shared content earlier where the extension provides that capability.
            </Paragraph>
            <Paragraph>
              Files downloaded to your device are not automatically deleted when a shareable link expires. Copies saved or downloaded by recipients may also remain outside Capann’s control.
            </Paragraph>
            <Paragraph>
              Account and purchase records, when implemented, may be retained for as long as necessary to provide the service, verify transactions, address disputes, comply with legal obligations, or meet legitimate recordkeeping requirements.
            </Paragraph>
            <Paragraph>
              This policy will be updated when the seven-day retention mechanism is implemented, to describe the retention period and what happens to expired content.
            </Paragraph>
            <Paragraph>
              For privacy questions or requests concerning information handled by Duowork, contact the address provided below.
            </Paragraph>
          </Section>

          <Section id="security">
            <Paragraph>
              Duowork takes reasonable measures to protect information handled by Capann against unauthorized access, disclosure, alteration, or destruction.
            </Paragraph>
            <Paragraph>
              No software, storage system, or transmission method can be guaranteed to be completely secure.
            </Paragraph>
            <Paragraph>
              Users should avoid sharing confidential information through links unless they understand who may access the content.
            </Paragraph>
          </Section>

          <Section id="childrens-privacy">
            <Paragraph>
              Capann is a general-purpose productivity tool and is not specifically designed to collect personal information from children.
            </Paragraph>
            <Paragraph>
              If you believe a child has provided personal information to Duowork through a service associated with Capann, contact us so the matter can be reviewed.
            </Paragraph>
          </Section>

          <Section id="changes">
            <Paragraph>
              This Privacy Policy may be updated when Capann’s features, data practices, or legal obligations change.
            </Paragraph>
            <Paragraph>
              The latest version will be published at this URL, with the effective or updated date shown at the top.
            </Paragraph>
          </Section>

          <Section id="contact">
            <Paragraph>
              For privacy questions, requests, or concerns about Capann, contact:
            </Paragraph>
            <dl className="pv-dl">
              <dt>Developer</dt>
              <dd className="is-strong">Duowork</dd>
              <dt>Website</dt>
              <dd>
                <TextLink href="https://duowork.tech" external>
                  duowork.tech
                </TextLink>
              </dd>
              <dt>Privacy contact</dt>
              <dd>
                <TextLink href="mailto:reach@duowork.tech">reach@duowork.tech</TextLink>
              </dd>
            </dl>
          </Section>

          <div className="pv-close">
            <p>
              Questions about how Capann handles your information?{' '}
              <TextLink href="mailto:reach@duowork.tech">Email reach@duowork.tech</TextLink>
            </p>
          </div>
        </article>
      </div>
    </main>
  )
}
