const CONTAINER_TAGS = new Set(['div', 'section', 'aside', 'nav', 'header', 'footer', 'ul', 'form']);
const DROP_ROLES = new Set(['navigation', 'menubar', 'complementary', 'search', 'banner', 'contentinfo']);
const DROP_MARKER = /(?:^|[\\s_-])(?:nav(?:igation|bar)?|menu|breadcrumbs?|sidebar|cookie(?:[-_ ]?(?:notice|banner|consent|settings))?|social[-_ ]?(?:share|sharing|buttons?|links|media)|related(?:[-_ ]?(?:content|stories|links))?|toolbar|modal|overlay|site[-_ ]header|global[-_ ]header|site[-_ ]footer|masthead|topbar|utility[-_ ]bar)(?:$|[\\s_-])/i;

function attribute(tag, name) {
  const source = String(tag);
  const lower = source.toLowerCase();
  const target = String(name).toLowerCase();
  let searchFrom = 0;

  while (searchFrom < source.length) {
    const found = lower.indexOf(target, searchFrom);
    if (found < 0) return '';
    const before = found === 0 ? '' : source[found - 1];
    if (before && /[a-z0-9_-]/i.test(before)) {
      searchFrom = found + target.length;
      continue;
    }

    let cursor = found + target.length;
    while (cursor < source.length && /\s/.test(source[cursor])) cursor += 1;
    if (source[cursor] !== '=') {
      searchFrom = cursor + 1;
      continue;
    }

    cursor += 1;
    while (cursor < source.length && /\s/.test(source[cursor])) cursor += 1;
    const quote = source[cursor] === '"' || source[cursor] === "'" ? source[cursor++] : '';
    const valueStart = cursor;
    if (quote) {
      const valueEnd = source.indexOf(quote, valueStart);
      return valueEnd < 0 ? source.slice(valueStart) : source.slice(valueStart, valueEnd);
    }
    while (cursor < source.length && !/[\s>]/.test(source[cursor])) cursor += 1;
    return source.slice(valueStart, cursor);
  }

  return '';
}

function matchingElementEnd(html, tagName, offset) {
  const pattern = new RegExp('<(/?)' + tagName + '(?=[\\s>])[^>]*>', 'gi');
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
  const opener = /<(div|section|aside|nav|header|footer|ul|form)\b[^>]*>/gi;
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
