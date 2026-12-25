import { lazy, Suspense, useEffect, useRef } from "react";
import { BrowserRouter, Route, Routes, useLocation } from "react-router";
import { UPGRADED_PATH, WEBSITE_PATHS } from "@capann/contract";
import { BASENAME } from "./basename.js";
import SiteFrame from "./components/frame/SiteFrame.jsx";
import { USE_CASES, toUseCase } from "./components/frame/links.js";
import LandingPage from "./pages/LandingPage.jsx";
import PlaygroundPage from "./pages/PlaygroundPage.jsx";
import PrivacyPage from "./pages/PrivacyPage.jsx";
import SamplesPage from "./pages/SamplesPage.jsx";
import UseCasePage from "./pages/UseCasePage.jsx";
import UpgradedPage from "./pages/UpgradedPage.jsx";
import VerifyPage from "./pages/VerifyPage.jsx";
import ViewMyLinksPage from "./pages/ViewMyLinksPage.jsx";

// The redesign's reference sheets (the tokens, the components), in dev only:
// the production build leaves them out.
const FoundationsPage = import.meta.env.DEV
  ? lazy(() => import("./pages/FoundationsPage.jsx"))
  : null;
const ComponentsPage = import.meta.env.DEV
  ? lazy(() => import("./pages/ComponentsPage.jsx"))
  : null;

/**
 * A new page starts at the top. `keepFirst`: the first page was pre-rendered
 * and could be scrolled before it hydrated, so it stays where the visitor is.
 */
function ScrollToTop({ keepFirst }) {
  const { pathname } = useLocation();
  const keep = useRef(keepFirst ? pathname : null);

  useEffect(() => {
    if (keep.current === pathname) return;
    keep.current = null;
    // Leave in-page anchors (e.g. /#pricing) to the browser.
    if (!window.location.hash) window.scrollTo(0, 0);
  }, [pathname]);

  return null;
}

/** `prerendered`: the page arrived as HTML (main.jsx hydrates it). */
export default function App({ prerendered = false }) {
  return (
    <BrowserRouter basename={BASENAME}>
      <SiteRoutes prerendered={prerendered} />
    </BrowserRouter>
  );
}

/**
 * Every page, inside a router: BrowserRouter here, StaticRouter when the use
 * case pages are pre-rendered (entry-server.jsx).
 */
export function SiteRoutes({ prerendered = false }) {
  return (
    <>
      <ScrollToTop keepFirst={prerendered} />
      <Routes>
        {/* Every page sits in the frame (nav, phone menu, footer), except the playground. */}
        <Route element={<SiteFrame />}>
          <Route path="/" element={<LandingPage />} />
          <Route path="/samples" element={<SamplesPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          {/* One page per use case in content/use-cases/; an unknown slug falls through to "*". */}
          {USE_CASES.map(({ slug }) => (
            <Route
              key={slug}
              path={toUseCase(slug)}
              element={<UseCasePage key={slug} slug={slug} />}
            />
          ))}
          <Route path="*" element={<LandingPage />} />
        </Route>

        {/* Capann Premium: emailed sign-in and link-recovery pages and the post-checkout
            page, with the minimal nav. The API sends people to all three, so the paths
            are shared. */}
        <Route element={<SiteFrame minimal />}>
          <Route path={WEBSITE_PATHS.login} element={<VerifyPage />} />
          <Route path={WEBSITE_PATHS.links} element={<ViewMyLinksPage />} />
          <Route path={UPGRADED_PATH} element={<UpgradedPage />} />
        </Route>

        {/* A blank page to draw on: the whole window, no nav or footer. */}
        <Route path="/playground" element={<PlaygroundPage />} />

        {FoundationsPage && (
          <Route
            path="/foundations"
            element={
              <Suspense fallback={null}>
                <FoundationsPage />
              </Suspense>
            }
          />
        )}
        {ComponentsPage && (
          <Route
            path="/foundations/components"
            element={
              <Suspense fallback={null}>
                <ComponentsPage />
              </Suspense>
            }
          />
        )}
      </Routes>
    </>
  );
}
