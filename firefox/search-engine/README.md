# Linden Search

The service is written in Rust. Its local ranking, API routes and provider calls share the desktop Rust workspace. The crawler is a separate process written in JavaScript while its network and redirect checks are being ported and tested.

Linden Search combines two sources:

1. **Linden Index:** a small first-party crawler and a locally stored index owned by this project.
2. **Independent discovery:** a self-hosted SearXNG service configured to query Qwant and Wikimedia sources, without Google or Bing.

The first-party index is real but deliberately small. It does not represent the whole web. Public discovery currently comes from the configured Qwant and Wikimedia engines; these are search providers, not browser engines.

## What is implemented

- **Web:** local Linden Index matches are merged with Qwant results through SearXNG.
- **Images:** images extracted from indexed pages are merged with Qwant image results.
- **News:** Qwant News and Wikinews through SearXNG.
- **Videos:** Qwant video results through SearXNG.
- **Shopping:** Mercado Libre México listings; Open Food Facts is a fallback limited to food and related products.
- **Maps:** OpenStreetMap/Nominatim search, cache and attribution.
- **No Google or Bing:** SearXNG's `keep_only` list includes Qwant and Wikimedia engines only.
- **Rust gateway:** `desktop-rust/src/bin/search.rs` serves the results page and JSON API at `http://127.0.0.1:8787`. The same binary powers the Docker service.
- **Local access only:** Docker publishes the gateway on `127.0.0.1:8787`, not on the public network.
- **Safe result rendering:** the results page rejects non-HTTP(S) links and image sources, rejects URLs containing embedded credentials, and only permits the exact OpenStreetMap export iframe host and path for map embeds.

## First-party crawler

The crawler is `gateway/crawler.mjs`. It is not part of the Rust gateway container and is not started by `docker compose up`. Its network controls remain in place while that port is being developed. It currently:

- Starts with HTTPS URLs from `gateway/seeds.txt`.
- Checks the domain's `robots.txt` and honors matching Allow/Disallow rules.
- Uses a per-domain delay of at least 1.2 seconds.
- Discovers page URLs from `Sitemap:` directives in `robots.txt`, plus conventional `/sitemap.xml` and `/sitemap_index.xml` locations. It can follow same-origin sitemap indexes with per-run file and URL caps.
- Restricts HTML-discovered links to the exact page origin and one link-following level per run; sitemap-discovered pages are also restricted to the sitemap's final origin.
- Persists a crawl queue at `/data/crawl-queue.json` in the same Docker volume as the index. Visited URLs are remembered across runs, pending work survives restarts, and duplicate URLs are suppressed.
- Rejects non-HTTPS destinations, private IPs, unapproved host redirects, oversized pages and common login/cart/search paths.
- Allows a small, explicit set of host-to-host redirect aliases from `gateway/redirect-hosts.txt`. Every redirect hop is checked separately, DNS/public-IP validation is repeated, and the destination's robots.txt policy is checked before fetching the redirected page.
- Stores title, description, extracted text, canonical URL and a small set of same-host images.
- Skips pages marked `noindex`.
- Saves its index into a persistent Docker volume, so it survives container rebuilds.

### Sitemap queue expansion — crawler remains paused

The last user-observed run increased the pending queue from roughly 10,183 to 20,290 URLs after sitemap discovery. The crawler now keeps a separate sitemap queue capped at 5,000 files, records successfully checked sitemap URLs for 24 hours, and stores a location offset when a sitemap needs more than one batch of 5,000 URLs. The page queue remains capped at 50,000 entries. Regression tests cover batch continuation, persisted offsets, deduplication, origin checks and malformed queue recovery.

The fixture in `firefox/tests/crawl-discovery.test.mjs` calls the production `discoverSitemaps` function with a fake sitemap response and a test robots policy. It uses temporary index and queue files, processes 5,207 unique same-origin URLs plus a duplicate fragment entry in two batches, restores state after each batch, and checks that every URL reaches the index once. The Firefox/search regression job passed this test in GitHub Actions run `47699766493`.

This verifies the sitemap discovery, batch offset and queue persistence code without contacting public hosts. It does not test live DNS, HTTPS, remote robots.txt responses, or the existing `linden-index` volume. **Keep the crawler paused for that volume.** Before a real crawl, test against disposable copies of the current index and queue and compare the queue size and URL uniqueness. Preserve the originals.

The first seed set covers selected Mozilla and MDN pages. Edit `gateway/seeds.txt` only after reviewing the target site's robots policy and crawl load. Robots.txt is a crawler instruction, not a grant of copyright or reuse rights; indexed results link to the original publisher.

## Requirements

- Windows 10/11.
- Docker Desktop installed and running.
- Mozilla Firefox with Linden Start loaded as a temporary add-on.

## Start on Windows

In PowerShell:

```powershell
cd path\to\Linden\firefox\search-engine
powershell -ExecutionPolicy Bypass -File .\start.ps1
```

The script creates a local `.env` file if needed, then builds the Rust gateway image and starts it with SearXNG.

Check the API:

```powershell
Invoke-RestMethod http://127.0.0.1:8787/health
Invoke-RestMethod http://127.0.0.1:8787/api/index/stats
```

### Build Linden's own index

**Still paused for the existing `linden-index` volume.** The isolated fixture test passes; validate against disposable copies of the current index and queue before running a real crawl.

## Automated regression tests

From the repository root:

```powershell
cd desktop-rust
cargo test --all-targets
cargo clippy --all-targets
cd ..
node --test firefox/tests/crawler-safety.test.mjs
node --test firefox/tests/crawl-discovery.test.mjs
node --test firefox/tests/newtab.test.mjs
```

The ranking tests now live with the Rust implementation in `desktop-rust/src/search.rs`.

These tests cover ranking, redirect safety, sitemap parsing/queue behavior and new-tab behavior. They do not replace a live Firefox browser test.

## Manual API checks

After starting the search service:

```powershell
Invoke-RestMethod "http://127.0.0.1:8787/api/search?q=Firefox&category=general"
Invoke-RestMethod "http://127.0.0.1:8787/api/search?q=JavaScript&category=images"
Invoke-RestMethod "http://127.0.0.1:8787/api/search?q=tecnología&category=news"
Invoke-RestMethod "http://127.0.0.1:8787/api/search?q=recetas&category=videos"
Invoke-RestMethod "http://127.0.0.1:8787/api/shopping?q=audífonos"
Invoke-RestMethod "http://127.0.0.1:8787/api/maps?q=Monterrey"
```

Stop the local service with `docker compose down` from `firefox/search-engine`. The named Docker volume `linden-index` preserves the index and crawl queue; do not delete that volume during troubleshooting.

## Sources and limitations

- SearXNG is a metasearch service, not an index built by Linden. Qwant supplies an independent upstream search index; its HTML-based integration may be rate-limited or change.
- The first-party Linden Index contains only pages the crawler has actually visited. Its local ranking uses exact token boundaries, field-aware BM25 scoring, phrase boosts for titles and descriptions, duplicate URL suppression and a relevance cutoff. Up to eight local matches are blended with upstream results. This remains an early ranking model without mature link-authority, freshness or large-scale quality signals.
- Image results from Linden are limited to images the crawler extracted from its indexed pages. Image delivery, copyright and hotlink policies remain with the original sites.
- Mercado Libre can rate-limit or change its public API. If it fails, Open Food Facts is a narrow fallback, not a general electronics/fashion marketplace.
- Nominatim's public instance has a strict maximum of one request per second; Linden queues requests and uses a 15-minute cache. Map attribution is displayed.
- Shopping links to Amazon/Mercado Libre are direct external search links, not product-feed data from Amazon.

## Roadmap for a genuinely independent search engine

1. Test the crawler against disposable copies of the existing index and queue, then add compressed sitemap support and crawl freshness policies.
2. Expand the index format with language, structured data, canonicalization, stronger duplicate detection and freshness.
3. Calibrate ranking with link authority, freshness, language detection and quality signals.
4. Add separate first-party product and media indexes, including permission-aware image indexing.
5. Operate a larger crawler with domain budgets, abuse detection, monitoring and enough storage/compute.

Do not call Linden a full-web independent search engine until its own index has meaningful coverage and the crawler and ranking system have been stress-tested.
