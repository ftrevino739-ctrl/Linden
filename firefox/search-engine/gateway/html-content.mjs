const CONTAINER_TAGS = new Set(['div', 'section', 'aside', 'nav', 'header', 'footer', 'ul', 'form']);
const DROP_ROLES = new Set(['navigation', 'menubar', 'complementary', 'search', 'banner', 'contentinfo']);
const DROP_MARKER = /nav(?:igation)?|menu|breadcrumbs?|sidebar|cookie|social|related|toolbar|modal|overlay|site[-_ ]header|global[-_ ]header|site[-_ ]footer|masthead|topbar|utility[-_ ]bar/i;

function attribute(tag, name) {
  const pattern = new RegExp("\\\\b" + name + "\\\\s*=\\\\s*(?:\\"([^\\"]*)\\"|'([^']*)'|([^\\\\s>]+))", 'i');
  const match = String(tag).match(pattern);
  return match ? (match[1] ?? match[2] ?? match[3] ?? '') : '';
}

function matchingElementEnd(html, tagName, offset) {
  const pattern = new RegExp('<(/?)' + tagName + '(?=[\\\\s>])[^>]*>', 'gi');
  pattern.lastIndex = offset;
  let depth = 1;
  let match;
  while ((match = pattern.exec(html))) {
    if (match[1] === '/') {
      depth -= 1;
    } else if (!match[0].trimEnd().endsWith('/>')) {
      depth += 1;
    }
    if (depth === 0) return pattern.lastIndex;
  }
  return -1;
}

/**
 * Removes layout-only containers before indexing visible text. It balances
 * nested tags of the same name so a marked navigation wrapper cannot leak its
 * child menu labels into the document's searchable content.
 */
export function stripNonContentContainers(value) {
  const html = String(value || '');
  const opener = /<(div|section|aside|nav|header|footer|ul|form)\\b[^>]*>/gi;
  let output = '';
  let cursor = 0;
  let match;

  while ((match = opener.exec(html))) {
    const tagName = match[1].toLowerCase();
    if (!CONTAINER_TAGS.has(tagName)) continue;

    const tag = match[0];
    const role = attribute(tag, 'role').toLowerCase().trim();
    const markers = [
      attribute(tag, 'id'),
      attribute(tag, 'class'),
      attribute(tag, 'aria-label'),
      attribute(tag, 'data-testid')
    ].join(' ');
    const remove = ['nav', 'aside', 'header', 'footer'].includes(tagName) ||
      DROP_ROLES.has(role) || DROP_MARKER.test(markers);
    if (!remove) continue;

    const end = matchingElementEnd(html, tagName, opener.lastIndex);
    if (end < 0) continue;

    output += html.slice(cursor, match.index) + ' ';
    cursor = end;
    opener.lastIndex = end;
  }

  return output + html.slice(cursor);
}
