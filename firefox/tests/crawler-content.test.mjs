import test from 'node:test';
import assert from 'node:assert/strict';
import { stripNonContentContainers } from '../search-engine/gateway/html-content.mjs';

test('removes nested navigation containers without dropping the article body', () => {
  const html = '<div class="wp-block-navigation"><div class="wp-block-navigation__responsive-container"><ul><li>James Webb Space Telescope</li><li>Suggested searches</li></ul></div></div><main><article><h1>Orion flight tests</h1><p>The spacecraft completed an atmospheric flight test.</p></article></main>';
  const content = stripNonContentContainers(html);
  assert.doesNotMatch(content, /James Webb Space Telescope|Suggested searches/);
  assert.match(content, /Orion flight tests/);
  assert.match(content, /atmospheric flight test/);
});

test('removes navigation and search landmarks expressed through ARIA roles', () => {
  const html = '<div role="navigation" aria-label="Primary navigation"><a>Space Telescope</a></div><form role="search"><input aria-label="Search"></form><main><h1>Marine biology</h1><p>Whales and seals are marine mammals.</p></main>';
  const content = stripNonContentContainers(html);
  assert.doesNotMatch(content, /Primary navigation|Space Telescope|Search/);
  assert.match(content, /Marine biology/);
  assert.match(content, /marine mammals/);
});

test('removes cookie and related-content blocks but keeps ordinary article sections', () => {
  const html = '<div class="cookie-notice">Privacy settings and cookie preferences</div><section class="related-content"><h2>More stories</h2><a>Unrelated topic</a></section><section class="article-body"><h1>Coastal erosion</h1><p>Waves reshape the shoreline.</p></section>';
  const content = stripNonContentContainers(html);
  assert.doesNotMatch(content, /Privacy settings|cookie preferences|More stories|Unrelated topic/);
  assert.match(content, /Coastal erosion/);
  assert.match(content, /Waves reshape the shoreline/);
});

test('leaves malformed marked containers untouched rather than deleting the rest of the page', () => {
  const html = '<div class="site-navigation"><a>Navigation label</a><main><h1>Article body remains</h1>';
  const content = stripNonContentContainers(html);
  assert.match(content, /Navigation label/);
  assert.match(content, /Article body remains/);
});

test('preserves meaningful social-science sections instead of treating them as social widgets', () => {
  const html = '<section class="social-science"><h1>Social science</h1><p>Researchers study human behavior and institutions.</p></section>';
  const content = stripNonContentContainers(html);
  assert.match(content, /Social science/);
  assert.match(content, /human behavior and institutions/);
});
