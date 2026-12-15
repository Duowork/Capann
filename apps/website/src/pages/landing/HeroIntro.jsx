import Button from "../../components/ui/Button.jsx";
import TextLink from "../../components/ui/TextLink.jsx";
import { BrowserSupport } from "../../components/ui/Content.jsx";
import { TRY_IT_PATH, getCapannLink } from "../../components/frame/links.js";
import HeroReel from "./HeroReel.jsx";
import { MONTHLY_LABEL } from "./prices.js";

/**
 * The top of the home page: the page's only h1 (Big Shoulders, uppercase), one
 * sentence with BrowserSupport under it, the two actions on the right (stacked
 * under 768px), then the reel.
 */
export default function HeroIntro() {
  return (
    <header className="lp-hero" id="top">
      <div className="cp-col">
        <h1 className="type-hero-display lp-hero__title">Show, don’t tell.</h1>
        <div className="lp-hero__row">
          <div className="lp-hero__text">
            <p className="lp-hero__lead" style={{ marginBottom: 10 }}>
              Capann lets you draw, point, highlight, and guide attention
              directly over any webpage. Make your point
              clear, and record walkthroughs when you need more than a
              screenshot. Free to use. Premium is {MONTHLY_LABEL} a month or simply pay per day.
            </p>

            <BrowserSupport />
          </div>
          <div className="lp-actions">
            <Button {...getCapannLink("/")}>Get Capann free</Button>
            <TextLink to={TRY_IT_PATH}>See it on a sample page</TextLink>
          </div>
        </div>
        <HeroReel />
      </div>
    </header>
  );
}
