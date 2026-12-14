import { Outlet } from 'react-router'
import SiteFooter from './SiteFooter.jsx'
import SiteNav from './SiteNav.jsx'

/**
 * The frame every page sits in, once, as a layout route (App.jsx): the nav
 * (with the phone menu), the page, the footer. Pages render only their own
 * <main>. `minimal` is the Premium pages' nav; their column's bottom padding
 * is the space above the footer, so the footer drops its own gap there.
 */
export default function SiteFrame({ minimal = false }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteNav minimal={minimal} />
      <div className="flex-1">
        <Outlet />
      </div>
      <SiteFooter gap={!minimal} />
    </div>
  )
}
