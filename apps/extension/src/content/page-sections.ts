/**
 * page-sections.ts
 *
 * Finds the block of the page's layout under the pointer, for the Spotlight
 * tool's Section mode: the card, panel, or table someone would point at, not
 * the word or button inside it.
 *
 * It only reads the page. The result is a box measured once: a lit section is
 * a mark like any other and doesn't follow later layout changes.
 */

export interface PageSection {
  /** Viewport CSS px. */
  left: number;
  top: number;
  right: number;
  bottom: number;
  /** Corner radius, so the lit area matches the block's shape. */
  radius: number;
}

const CAPANN_HOSTS: ReadonlySet<string> = new Set([
  "capann-host",
  "capann-recording-host",
  "capann-dialog-host",
]);

const SECTION_TAGS: ReadonlySet<string> = new Set([
  "ARTICLE", "ASIDE", "DIALOG", "FIELDSET", "FIGURE", "FOOTER", "FORM", "HEADER",
  "IFRAME", "IMG", "NAV", "PRE", "SECTION", "TABLE", "VIDEO", "CANVAS",
]);
const CONTROLS = 'button, input, select, textarea, a, label, summary, [role="button"]';

const MIN_WIDTH = 96;
const MIN_HEIGHT = 40;
/** A control this tall is a card that happens to be clickable. */
const CONTROL_CARD_HEIGHT = 88;

/** Computed colors: only `rgba(…, 0)` and `… / 0)` have no alpha left. */
function transparent(color: string): boolean {
  return color === "transparent" || /^rgba\(.*,\s*0\)$|\/\s*0%?\)$/.test(color);
}

/** Whether a block stands out from its surroundings. */
function looksLikeSection(element: Element, style: CSSStyleDeclaration): boolean {
  if (SECTION_TAGS.has(element.tagName)) return true;
  if (!transparent(style.backgroundColor) || style.backgroundImage !== "none") return true;
  if (style.boxShadow !== "none") return true;
  // A box, not a divider: borders on opposite sides.
  const side = (width: string, line: string, color: string) =>
    parseFloat(width) > 0 && line !== "none" && !transparent(color);
  return (
    side(style.borderTopWidth, style.borderTopStyle, style.borderTopColor) &&
    side(style.borderBottomWidth, style.borderBottomStyle, style.borderBottomColor)
  );
}

function cornerRadius(style: CSSStyleDeclaration, width: number, height: number): number {
  const value = parseFloat(style.borderTopLeftRadius) || 0;
  const px = style.borderTopLeftRadius.includes("%") ? (value / 100) * width : value;
  return Math.min(px, width / 2, height / 2);
}

export function sectionAt(x: number, y: number): PageSection | null {
  let element: Element | null =
    document.elementsFromPoint(x, y).find((candidate) => !CAPANN_HOSTS.has(candidate.id)) ??
    null;
  let fallback: PageSection | null = null;
  for (
    ;
    element && element !== document.body && element !== document.documentElement;
    element = element.parentElement
  ) {
    const rect = element.getBoundingClientRect();
    if (rect.width < MIN_WIDTH || rect.height < MIN_HEIGHT) continue;
    // Nearly the whole window: lighting it would dim nothing.
    if (rect.width >= window.innerWidth * 0.95 && rect.height >= window.innerHeight * 0.85)
      break;
    if (rect.height < CONTROL_CARD_HEIGHT && element.matches(CONTROLS)) continue;
    const style = getComputedStyle(element);
    const section: PageSection = {
      left: rect.left,
      top: rect.top,
      right: rect.right,
      bottom: rect.bottom,
      radius: cornerRadius(style, rect.width, rect.height),
    };
    if (looksLikeSection(element, style)) return section;
    fallback ??= section;
  }
  return fallback;
}
