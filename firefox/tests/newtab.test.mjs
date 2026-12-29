import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import os from "node:os";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const base = path.join(root, "firefox", "newtab");
const read = (name) => fs.readFileSync(path.join(base, name), "utf8");
const html = read("index.html");
const css = read("style.css");
const js = read("app.js");
const manifest = JSON.parse(read("manifest.json"));
const searchPage = fs.readFileSync(path.join(root, "firefox", "search-engine", "gateway", "search.html"), "utf8");

test("standalone iOS home renders only Linden branding and search", () => {
  const mobileRust = fs.readFileSync(path.join(root, "mobile", "rust", "src", "lib.rs"), "utf8");
  const mobileSwift = fs.readFileSync(path.join(root, "mobile", "ios", "Linden", "BrowserScreen.swift"), "utf8");
  assert.match(mobileRust, /placeholder="Buscar"/);
  assert.match(mobileRust, /id="search-form"/);
  const mobileRustProduction = mobileRust.split("#[cfg(test)]", 1)[0];
  assert.doesNotMatch(mobileRustProduction, /Noticias más recientes|Visitados recientemente|news-attribution|recent-sites/i);
  assert.match(mobileSwift, /private func loadHome\(\)/);
  assert.doesNotMatch(mobileSwift, /LindenNewsStory|feeds\.bbci\.co\.uk|fetchNewsStories|RSSParser/i);
  assert.doesNotMatch(mobileRustProduction + mobileSwift, /browser\.(history|storage|favicons)/i);
});

test("GitHub Pages is a minimal Linden search home backed by its own index", () => {
  const pages = fs.readFileSync(path.join(root, "web-demo", "index.html"), "utf8");
  const searchPage = fs.readFileSync(path.join(root, "web-demo", "search", "index.html"), "utf8");
  const script = fs.readFileSync(path.join(root, "web-demo", "app.js"), "utf8");
  const styles = fs.readFileSync(path.join(root, "web-demo", "styles.css"), "utf8");
  const workflow = fs.readFileSync(path.join(root, ".github", "workflows", "pages-preview.yml"), "utf8");
  assert.match(pages, /<h1>Linden<\/h1>/);
  assert.match(pages, /id="query"/);
  assert.match(pages, /data-category="general"/);
  assert.match(pages, /data-category="images"/);
  assert.ok(searchPage.includes('src="../app.js"'));
  assert.ok(searchPage.includes('href="../styles.css"'));
  assert.match(script, /fetch\(assetRoot\+"search-index\.json"/);
  assert.doesNotMatch(script, /fetch\(\s*["\x27](?:https?:\/\/)?(?:127\.0\.0\.1|localhost)|fetch\(\s*["\x27]\/api\//i);
  assert.match(script, /rank\(query,documents/);
  assert.match(pages, /news-heading/);
  assert.match(searchPage, /news-list/);
  assert.match(script, /news\.json/);
  assert.match(script, /loadNews/);
  assert.match(styles, /\.news-list/);
  assert.match(workflow, /web-demo\/news\.json/);
  assert.match(styles, /\.result-tabs/);
  assert.match(workflow, /crawler\.mjs/);
  assert.match(workflow, /web-demo\/search-index\.json/);
  const serviceWorker = fs.readFileSync(path.join(root, "web-demo", "sw.js"), "utf8");
  assert.match(serviceWorker, /CACHE_NAME = "linden-pages-shell-v11"/);
  const settings = fs.readFileSync(path.join(root, "desktop-rust", "src", "settings.rs"), "utf8");
  assert.ok(settings.includes("Linden/web-demo/search/?q={query}"));
  assert.doesNotMatch(pages + script, /mojeek|qwant|searxng|search\.brave\.com|google\.com\/search|bing\.com\/search/i);
  assert.doesNotMatch(pages, /Firefox|Brave/);
});

test("Linden's native search gateway queries only the first-party index", () => {
  const gateway = fs.readFileSync(path.join(root, "desktop-rust", "src", "bin", "search.rs"), "utf8");
  const searchPage = fs.readFileSync(path.join(root, "firefox", "search-engine", "gateway", "search.html"), "utf8");
  const compose = fs.readFileSync(path.join(root, "firefox", "search-engine", "docker-compose.yml"), "utf8");
  assert.match(gateway, /"source": "Linden Index"/);
  assert.match(gateway, /rank_local_documents/);
  assert.doesNotMatch(gateway, /searxng_url|SEARXNG_URL|Qwant vía SearXNG|Mojeek/);
  assert.match(searchPage, /\/api\/search\?category=/);
  assert.doesNotMatch(searchPage, /mojeek|qwant|searxng|search\.brave\.com|google\.com\/search|bing\.com\/search/i);
  assert.doesNotMatch(compose, /searxng/i);
});

test("mobile browser search routes to Linden Pages, not a third-party engine", () => {
  const android = fs.readFileSync(path.join(root, "mobile", "android", "app", "src", "main", "java", "io", "linden", "browser", "MainActivity.kt"), "utf8");
  const ios = fs.readFileSync(path.join(root, "mobile", "ios", "Linden", "BrowserScreen.swift"), "utf8");
  assert.match(android, /ftrevino739-ctrl\.github\.io\/Linden/);
  assert.match(ios, /ftrevino739-ctrl\.github\.io\/Linden/);
  assert.doesNotMatch(android + ios, /mojeek\.com|qwant|searxng/i);
});

test("Linden Start manifest overrides new tabs without AI or local-service permissions", () => {
  assert.equal(manifest.manifest_version, 2);
  assert.equal(manifest.version, "0.4.0");
  assert.equal(manifest.chrome_url_overrides.newtab, "index.html");
  assert.equal(manifest.chrome_settings_overrides.homepage, "index.html");
  assert.deepEqual(manifest.permissions, []);
  assert.equal(manifest.sidebar_action, undefined);
  assert.equal(manifest.browser_specific_settings.gecko.id, "linden-start@linden.browser");
});

test("search label and page color scheme match the dark interface", () => {
  assert.match(html, /<meta name="color-scheme" content="dark">/);
  assert.match(html, /<label class="visually-hidden" for="query">/);
  assert.match(css, /\.visually-hidden\s*\{/);
  assert.doesNotMatch(css, /Final visual direction|Linden dark palette/);
  assert.doesNotMatch(js, /start\.ps1/);
});

test("all local assets referenced by the start page exist", () => {
  for (const [, asset] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    if (/^(https?:|data:|#)/i.test(asset)) continue;
    assert.ok(fs.existsSync(path.join(base, asset)), "Missing local asset: " + asset);
  }
});

test("new tab exposes only the Linden logo and search field", () => {
  assert.match(html, /class="mark"/);
  assert.match(html, /id="search-form"/);
  assert.match(html, /id="query"/);
  assert.match(html, /id="results"/);
  assert.doesNotMatch(html, /recent|news|history|bookmarklet|results-tab|filter/i);
});

test("new-tab search sends text to Linden Pages, not a local service", () => {
  assert.doesNotThrow(() => new vm.Script(js, { filename: "app.js" }));
  assert.match(js, /searchBase/);
  assert.match(js, /ftrevino739-ctrl\.github\.io\/Linden\/web-demo\/search\//);
  assert.match(js, /searchParams\.set\("q"/);
  assert.match(js, /location\.assign/);
  assert.doesNotMatch(js, /127\.0\.0\.1|browser\.tabs|chatgpt|claude|gemini|perplexity/i);
  const start = js.indexOf("function searchUrl(");
  const end = js.indexOf("form.addEventListener", start);
  const buildSearchUrl = new Function(
    'const searchBase = "https://ftrevino739-ctrl.github.io/Linden/web-demo/search/";\n' +
    js.slice(start, end) +
    "\nreturn searchUrl;"
  )();
  const result = new URL(buildSearchUrl("cómo instalar VS Code"));
  assert.equal(result.pathname, "/Linden/web-demo/search/");
  assert.equal(result.searchParams.get("q"), "cómo instalar VS Code");
});

test("search-only new tab uses restrained responsive styling", () => {
  assert.match(css, /color-scheme:\s*dark/);
  assert.match(css, /#101113/);
  assert.match(css, /#191a1c/);
  assert.match(css, /@media/);
  assert.doesNotMatch(css, /radial-gradient|linear-gradient|backdrop-filter/);
  assert.doesNotMatch(css, /news|recent|quick-actions|results-tabs|bookmarklet/i);
});

test("Firefox layer does not bundle a Chromium or Electron runtime", () => {
  const files = [
    path.join(base, "manifest.json"),
    path.join(base, "index.html"),
    path.join(base, "app.js"),
    path.join(root, "firefox", "build", "mozconfig.win")
  ];
  const source = files.map(file => fs.readFileSync(file, "utf8")).join("\n");
  assert.doesNotMatch(source, /(?:from\s*['"](?:electron|playwright|puppeteer)|require\(['"](?:electron|playwright|puppeteer)|webview2)/i);
});


test("desktop Gecko runtime accepts only source-built Linden executable names", () => {
  const runtime = fs.readFileSync(path.join(root, "desktop-rust", "src", "gecko.rs"), "utf8");
  assert.match(runtime, /&\["linden\.exe"\]/);
  assert.match(runtime, /&\["linden"\]/);
  assert.match(runtime, /is_linden_gecko_executable/);
  assert.match(runtime, /LINDEN_GECKO_BIN debe apuntar al ejecutable Gecko de Linden/);
  assert.match(runtime, /explicit_runtime_override_rejects_firefox_named_binaries/);
  assert.doesNotMatch(runtime, /firefox\.exe|firefox-bin|Firefox\.app|\/firefox/);
});

test("bundled Gecko uses Linden Pages as its native default search engine", () => {
  const policy = JSON.parse(fs.readFileSync(path.join(root, "firefox", "distribution", "policies.json"), "utf8"));
  const distribution = fs.readFileSync(path.join(root, "firefox", "distribution", "distribution.ini"), "utf8");
  const autoconfig = fs.readFileSync(path.join(root, "firefox", "distribution", "linden.cfg"), "utf8");
  const extractor = fs.readFileSync(path.join(root, "firefox", "build", "extract-gecko-runtime.py"), "utf8");
  const gecko = fs.readFileSync(path.join(root, "desktop-rust", "src", "gecko.rs"), "utf8");
  const engine = policy.policies.SearchEngines.Add.find(item => item.Name === "Linden");
  assert.equal(policy.policies.SearchEngines.Default, "Linden");
  assert.equal(engine.URLTemplate, "https://ftrevino739-ctrl.github.io/Linden/web-demo/search/?q={searchTerms}");
  assert.equal(engine.Method, "GET");
  assert.match(distribution, /browser\.search\.defaultenginename=Linden/);
  assert.match(autoconfig, /pref\("browser\.search\.defaultenginename", "Linden"\)/);
  assert.match(extractor, /pref\("browser\.search\.defaultenginename", "Linden"\)/);
  assert.match(gecko, /user_pref\("browser\.search\.defaultenginename", "Linden"\)/);
  assert.match(gecko, /user_pref\("browser\.search\.order\.1", "Linden"\)/);
  const buildScript = fs.readFileSync(path.join(root, "firefox", "build", "build-gecko.sh"), "utf8");
  assert.match(buildScript, /stage-distribution\.sh/);
  assert.match(buildScript, /No signed Linden Start XPI supplied/);
  const unixStage = fs.readFileSync(path.join(root, "firefox", "build", "stage-distribution.sh"), "utf8");
  const windowsStage = fs.readFileSync(path.join(root, "firefox", "build", "stage-distribution.ps1"), "utf8");
  assert.ok(unixStage.includes("distribution/policies.json"));
  assert.ok(windowsStage.includes('$distributionDirectory = Join-Path $resourceDirectory "distribution"'));
  assert.ok(windowsStage.includes('Join-Path $distributionDirectory "policies.json"'));
  const pagesApp = fs.readFileSync(path.join(root, "web-demo", "app.js"), "utf8");
  const resultCard = pagesApp.slice(pagesApp.indexOf("function resultCard("), pagesApp.indexOf("function formatDate("));
  assert.ok(resultCard.includes('const link=document.createElement("a");link.href=href'));
  assert.ok(resultCard.includes("article.append(domain,link)"));
  assert.ok(!resultCard.includes("link.target"));
});

test("desktop browser no longer starts a localhost search gateway", () => {
  const launcher = fs.readFileSync(path.join(root, "desktop-rust", "src", "main.rs"), "utf8");
  assert.doesNotMatch(launcher, /service::ensure_started/);
});

test("macOS Finder launch opens Linden Pages without a local server", () => {
  const launcher = fs.readFileSync(path.join(root, "desktop-rust", "packaging", "macos", "LindenLaunch.swift"), "utf8");
  assert.match(launcher, /dispatch\(\["https:\/\/ftrevino739-ctrl\.github\.io\/Linden\/"]\)/);
  assert.doesNotMatch(launcher, /127\.0\.0\.1|localhost/);
});

test("Windows installer smoke test exercises the Rust launcher with bundled Linden Gecko", () => {
  const workflow = fs.readFileSync(path.join(root, ".github", "workflows", "desktop-build.yml"), "utf8");
  assert.match(workflow, /linden-windows-launch-smoke/);
  assert.match(workflow, /Get-CimInstance Win32_Process/);
  assert.match(workflow, /Rust launcher did not start the bundled Gecko process/);
  assert.match(workflow, /Rust launcher did not prepare Linden's Gecko profile/);
});

test("desktop packages build Gecko from the pinned Mozilla source, not an installed Firefox", () => {
  const workflow = fs.readFileSync(path.join(root, ".github", "workflows", "desktop-build.yml"), "utf8");
  const sourceBuild = fs.readFileSync(path.join(root, "firefox", "build", "build-gecko.sh"), "utf8");
  const extractor = fs.readFileSync(path.join(root, "firefox", "build", "extract-gecko-runtime.py"), "utf8");
  assert.match(workflow, /build-gecko\.sh --package/);
  assert.match(workflow, /build-gecko\.ps1/);
  assert.match(workflow, /extract-gecko-runtime\.py/);
  assert.match(sourceBuild, /\.\/mach package/);
  assert.doesNotMatch(workflow, /download\.mozilla\.org.*product=firefox|choco install[^\n]*firefox/i);
  assert.match(extractor, /rename_artifact_executable/);
  assert.match(extractor, /CFBundleIdentifier/);
});

test("Linden new-tab configuration is bundled at build time, not written into installed apps", () => {
  const extractor = fs.readFileSync(path.join(root, "firefox", "build", "extract-gecko-runtime.py"), "utf8");
  const gecko = fs.readFileSync(path.join(root, "desktop-rust", "src", "gecko.rs"), "utf8");
  assert.match(extractor, /install_new_tab_override\(output, args\.platform\)/);
  assert.match(extractor, /AboutNewTab\.newTabURL =/);
  assert.doesNotMatch(gecko, /install_new_tab_override/);
});

test("Gecko runtime extractor normalizes Windows, Linux and macOS launchers", () => {
  const buildDirectory = path.join(root, "firefox", "build");
  const extractor = path.join(buildDirectory, "extract-gecko-runtime.py");
  const python = process.platform === "win32" ? "py" : "python3";
  const pythonPrefix = process.platform === "win32" ? ["-3"] : [];

  function prepareSource(label) {
    const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "linden-gecko-extractor-"));
    const source = path.join(temporary, label);
    const distribution = path.join(source, "obj-linden", "dist");
    const staged = path.join(distribution, "bin");
    fs.mkdirSync(staged, { recursive: true });
    fs.writeFileSync(path.join(staged, "application.ini"), "[App]\nName=Firefox\nVendor=Mozilla\n", "utf8");
    return { temporary, source, distribution, staged, output: path.join(temporary, "runtime") };
  }

  function run(source, platform, output) {
    const result = spawnSync(
      python,
      [...pythonPrefix, extractor, "--source", source, "--platform", platform, "--output", output],
      { encoding: "utf8", timeout: 30000 }
    );
    assert.equal(result.error, undefined, result.error?.message);
    assert.equal(result.status, 0, result.stderr || result.stdout || platform + " extraction failed");
  }

  const windows = prepareSource("windows");
  try {
    fs.writeFileSync(path.join(windows.staged, "firefox.exe"), "windows launcher", "utf8");
    run(windows.source, "windows", windows.output);
    assert.ok(fs.existsSync(path.join(windows.output, "linden.exe")));
    assert.equal(fs.existsSync(path.join(windows.output, "firefox.exe")), false);
    const application = fs.readFileSync(path.join(windows.output, "application.ini"), "utf8");
    assert.match(application, /Name=Linden/);
    assert.match(application, /Vendor=Linden/);
    const windowsAutoconfig = fs.readFileSync(path.join(windows.output, "defaults", "pref", "autoconfig.js"), "utf8");
    const windowsNewTab = fs.readFileSync(path.join(windows.output, "linden.cfg"), "utf8");
    assert.match(windowsAutoconfig, /general.config.filename/);
    assert.match(windowsNewTab, /AboutNewTab\.newTabURL = "https:\/\/ftrevino739-ctrl\.github\.io\/Linden\//);
  } finally {
    fs.rmSync(windows.temporary, { recursive: true, force: true });
  }

  if (process.platform !== "win32") {
    const linux = prepareSource("linux");
    try {
      fs.writeFileSync(path.join(linux.staged, "firefox-bin"), "#!/bin/sh\nexit 0\n", "utf8");
      fs.chmodSync(path.join(linux.staged, "firefox-bin"), 0o755);
      fs.symlinkSync("firefox-bin", path.join(linux.staged, "firefox"));
      run(linux.source, "linux", linux.output);
      assert.ok(fs.existsSync(path.join(linux.output, "linden-bin")));
      assert.equal(fs.readlinkSync(path.join(linux.output, "linden")), "linden-bin");
      assert.equal(fs.existsSync(path.join(linux.output, "firefox-bin")), false);
      assert.ok(fs.existsSync(path.join(linux.output, "defaults", "pref", "autoconfig.js")));
      assert.ok(fs.existsSync(path.join(linux.output, "linden.cfg")));
    } finally {
      fs.rmSync(linux.temporary, { recursive: true, force: true });
    }
  }

  const macos = prepareSource("macos");
  try {
    const contents = path.join(macos.distribution, "Linden.app", "Contents");
    const macosDirectory = path.join(contents, "MacOS");
    const resources = path.join(contents, "Resources");
    fs.mkdirSync(macosDirectory, { recursive: true });
    fs.mkdirSync(resources, { recursive: true });
    fs.writeFileSync(path.join(macosDirectory, "firefox"), "#!/bin/sh\nexit 0\n", "utf8");
    fs.chmodSync(path.join(macosDirectory, "firefox"), 0o755);
    fs.writeFileSync(path.join(resources, "firefox.icns"), "icon", "utf8");
    fs.writeFileSync(
      path.join(contents, "Info.plist"),
      '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n' +
      '<plist version="1.0"><dict>' +
      '<key>CFBundleExecutable</key><string>firefox</string>' +
      '<key>CFBundleIdentifier</key><string>org.mozilla.firefox</string>' +
      '<key>CFBundleName</key><string>Firefox</string>' +
      '</dict></plist>',
      "utf8"
    );
    run(macos.source, "macos", macos.output);
    assert.ok(fs.existsSync(path.join(macos.output, "MacOS", "linden")));
    const macosBuilder = fs.readFileSync(path.join(root, "desktop-rust", "packaging", "macos", "build-app.sh"), "utf8");
    const macosRuntime = fs.readFileSync(path.join(root, "desktop-rust", "src", "gecko.rs"), "utf8");
    assert.match(macosBuilder, /gecko_directory\/MacOS\/linden/);
    assert.match(macosBuilder, /gecko_directory\/Contents\/MacOS\/linden/);
    assert.match(macosRuntime, /Resources\/Gecko/);
    assert.match(macosRuntime, /MacOS\/linden/);
    assert.equal(fs.existsSync(path.join(macos.output, "MacOS", "firefox")), false);
    assert.ok(fs.existsSync(path.join(macos.output, "Resources", "linden.icns")));
    assert.ok(fs.existsSync(path.join(macos.output, "Resources", "defaults", "pref", "autoconfig.js")));
    const macosNewTab = fs.readFileSync(path.join(macos.output, "Resources", "linden.cfg"), "utf8");
    assert.match(macosNewTab, /AboutNewTab\.newTabURL = "https:\/\/ftrevino739-ctrl\.github\.io\/Linden\//);
    const info = fs.readFileSync(path.join(macos.output, "Info.plist"));
    assert.ok(info.includes(Buffer.from("io.linden.browser")));
    assert.ok(info.includes(Buffer.from("CFBundleExecutable")));
    assert.ok(info.includes(Buffer.from("linden")));
    assert.ok(info.includes(Buffer.from("CFBundleIconFile")));
  } finally {
    fs.rmSync(macos.temporary, { recursive: true, force: true });
  }
});

test("Android GeckoView connects history and bookmarks to the shared Rust store", () => {
  const androidBase = path.join(root, "mobile", "android", "app", "src", "main", "java", "io", "linden", "browser");
  const activity = fs.readFileSync(path.join(androidBase, "MainActivity.kt"), "utf8");
  const bridge = fs.readFileSync(path.join(androidBase, "NativeBridge.kt"), "utf8");
  const storage = fs.readFileSync(path.join(androidBase, "BrowserStorage.kt"), "utf8");
  const rust = fs.readFileSync(path.join(root, "mobile", "rust", "src", "lib.rs"), "utf8");

  for (const action of ["historyRecordNative", "historyListNative", "historyClearNative", "bookmarkAddNative", "bookmarkListNative", "bookmarkRemoveNative"]) {
    assert.match(bridge, new RegExp("external fun " + action + "\\("));
    assert.match(rust, new RegExp("Java_io_linden_browser_NativeBridge_" + action));
  }
  for (const action of ["saveCurrentBookmark", "showBookmarks", "showHistory", "clearHistory", "recordVisit"]) {
    assert.match(activity, new RegExp("fun " + action + "\\("));
  }
  assert.match(storage, /File\(context\.filesDir, "Linden"\)/);
  assert.match(storage, /NativeBridge\.historyRecordNative/);
  assert.match(storage, /NativeBridge\.bookmarkAddNative/);
  assert.match(activity, /controlButton\("Marc\."/);
  assert.match(activity, /controlButton\("Hist\."/);
});

test("Mobile search opens Linden's own /search route in the platform browser engine", () => {
  const android = fs.readFileSync(path.join(root, "mobile", "android", "app", "src", "main", "java", "io", "linden", "browser", "MainActivity.kt"), "utf8");
  const bridge = fs.readFileSync(path.join(root, "mobile", "android", "app", "src", "main", "java", "io", "linden", "browser", "NativeBridge.kt"), "utf8");
  const ios = fs.readFileSync(path.join(root, "mobile", "ios", "Linden", "BrowserScreen.swift"), "utf8");
  const rust = fs.readFileSync(path.join(root, "mobile", "rust", "src", "lib.rs"), "utf8");
  const mobileReadme = fs.readFileSync(path.join(root, "mobile", "README.md"), "utf8");
  assert.match(android, /ftrevino739-ctrl\.github\.io\/Linden\/web-demo\/search/);
  assert.match(android, /session\.loadUri\(searchUrl\)/);
  assert.match(android, /SEARCH_PROVIDER=Linden/);
  assert.match(bridge, /external fun renderHomeNative\(\)/);
  assert.match(rust, /Java_io_linden_browser_NativeBridge_renderHomeNative/);
  assert.match(ios, /ftrevino739-ctrl\.github\.io\/Linden\/web-demo\/search/);
  assert.match(ios, /webView\.load\(URLRequest\(url: url/);
  assert.doesNotMatch(android + ios, /mojeek\.com|qwant|searxng/i);
  assert.doesNotMatch(android + ios + rust, /wikipedia\.org|es\.wikipedia/);
  assert.match(mobileReadme, /Linden Pages at `\/web-demo\/search\/\?q=`/);
});
test("Linden Search uses only its first-party index", () => {
  const compose = fs.readFileSync(path.join(root, "firefox", "search-engine", "docker-compose.yml"), "utf8");
  const gateway = fs.readFileSync(path.join(root, "desktop-rust", "src", "bin", "search.rs"), "utf8");
  const configPath = path.join(root, "firefox", "search-engine", "searxng", "settings.yml");
  assert.equal(fs.existsSync(configPath), false);
  assert.doesNotMatch(compose, /searxng/i);
  assert.doesNotMatch(gateway, /SEARXNG_URL|searxng_url|Mojeek|Qwant/i);
  assert.match(gateway, /"source": "Linden Index"/);
  assert.match(gateway, /rank_local_documents/);
});
test("Linden Search gateway is bound to loopback on the host", () => {
  const compose = fs.readFileSync(path.join(root, "firefox", "search-engine", "docker-compose.yml"), "utf8");
  assert.match(compose, /127\.0\.0\.1:8787:8787/);
  assert.match(compose, /HOST: 0\.0\.0\.0/);
  assert.match(compose, /LINDEN_INDEX_PATH/);
  assert.doesNotMatch(compose, /SEARXNG_URL|searxng/i);
  assert.match(compose, /MELI_SITE_ID: MLM/);
});
test("Rust search gateway only accepts the configured extension and local origins", () => {
  const gateway = fs.readFileSync(path.join(root, "desktop-rust", "src", "bin", "search.rs"), "utf8");
  assert.match(gateway, /LINDEN_EXTENSION_ORIGIN/);
  assert.match(gateway, /127\.0\.0\.1:\{port\}/);
  assert.match(gateway, /AllowOrigin::predicate/);
  assert.doesNotMatch(gateway, /origin\.starts_with\("moz-extension:\/\/"\)/);
  assert.doesNotMatch(gateway, /Access-Control-Allow-Origin.*\*/);
});


test("Linden first-party crawler is present and respects crawl boundaries", () => {
  const crawler = fs.readFileSync(path.join(root, "firefox", "search-engine", "gateway", "crawler.mjs"), "utf8");
  assert.ok(crawler.includes("robots.txt"));
  assert.match(crawler, /allowedByRobots/);
  assert.match(crawler, /resolvePublicAddress/);
  assert.ok(crawler.includes('lookup: createPinnedLookup(address)'));
  assert.match(crawler, /MAX_PAGES/);
  assert.match(crawler, /noindex/);
  assert.match(crawler, /INDEX_PATH/);
  assert.match(crawler, /images/);
  assert.match(crawler, /visited < MAX_PAGES/);
});

test("Rust gateway ranks results exclusively from the Linden index", () => {
  const gateway = fs.readFileSync(path.join(root, "desktop-rust", "src", "bin", "search.rs"), "utf8");
  assert.match(gateway, /rank_local_documents/);
  assert.match(gateway, /search_local/);
  assert.match(gateway, /"source": "Linden Index"/);
  assert.doesNotMatch(gateway, /merge_results\(&local, &remote_results/);
  assert.ok(gateway.includes("/api/index/stats"));
  for (const route of ["/api/search", "/api/shopping", "/api/maps", "/health"]) {
    assert.ok(gateway.includes(route), "Missing Rust route " + route);
  }
});
test("new tab keeps history, bookmarklets and news off the start screen", () => {
  assert.doesNotMatch(html, /history-dialog|bookmarklets-dialog|recent-grid|news-grid|quick-actions/i);
  assert.doesNotMatch(js, /browser\.history|browser\.favicons|bookmarklet/i);
});

test("Linden Start uses a matte dark palette and a quiet brass accent", () => {
  assert.match(css, /color-scheme:\s*dark/);
  assert.doesNotMatch(css, /backdrop-filter\s*:/);
  assert.doesNotMatch(css, /radial-gradient|linear-gradient|backdrop-filter/);
  assert.match(css, /#d3bd91/);
  assert.match(css, /#101113/);
  assert.match(css, /#191a1c/);
});


test("Linden Start has no AI-provider panel or provider references", () => {
  assert.doesNotMatch(html + js + JSON.stringify(manifest), /chatgpt|claude\.ai|gemini\.google|perplexity|copilot|sidebar_action/i);
});

test("tabs, history and bookmarks are native Gecko browser controls", () => {
  assert.deepEqual(manifest.permissions, []);
  assert.equal(manifest.sidebar_action, undefined);
  assert.doesNotMatch(js, /browser\.tabs|browser\.history|browser\.bookmarks|provider/i);
});

test("Linden Start keeps surfaces flat and avoids decorative glow effects", () => {
  assert.doesNotMatch(css, /backdrop-filter\s*:/);
  assert.doesNotMatch(css, /radial-gradient|linear-gradient|#[0-9a-f]*(?:ff00ff|00ffff|39ff14)/i);
  assert.match(css, /#101113/);
  assert.match(css, /border:\s*1px solid #3b3c3e/);
});


test("standalone search page exposes Linden Web and Images verticals only", () => {
  const page = fs.readFileSync(path.join(root, "firefox", "search-engine", "gateway", "search.html"), "utf8");
  assert.ok(page.includes('data-category="general"'));
  assert.ok(page.includes('data-category="images"'));
  assert.match(page, /\/api\/search\?category=/);
  assert.match(page, /image-grid/);
  assert.doesNotMatch(page, /data-category="(?:videos|news|shopping|maps)"/);
  assert.doesNotMatch(page, /innerHTML\s*=\s*['"`]/);
});
test("Linden product guidance records the current interface and runtime boundaries", () => {
  const skillPath = path.join(root, ".agents", "skills", "linden-product", "SKILL.md");
  const skill = fs.readFileSync(skillPath, "utf8");
  const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
  const guideFiles = [
    "writing.md",
    "docs.md",
    "ui-copy.md",
    "code.md",
    "naming.md",
    "frontend.md"
  ];

  assert.match(skill, /dark graphite/);
  assert.match(skill, /linden-drop\.svg/);
  assert.match(skill, /Put controls where browser users expect them/);
  assert.match(skill, /Linden-owned desktop logic in Rust/);
  assert.match(skill, /Gecko remains the web rendering engine/);
  assert.match(readme, /\.agents\/skills\/linden-product\/SKILL\.md/);
  assert.match(readme, /Linden product guidance:\s*\[\.agents\/skills\/linden-product\/SKILL\.md\]\(\.agents\/skills\/linden-product\/SKILL\.md\)/);
  for (const file of guideFiles) {
    assert.ok(fs.existsSync(path.join(root, ".agents", "skills", "linden-product", "references", file)));
  }
});

test("Linden start page contains no promotional labels or extra panels", () => {
  assert.match(html, /id="search-form"/);
  assert.doesNotMatch(html, /UN NUEVO PUNTO DE PARTIDA|Explora con Linden|Búsqueda disponible|recent|news|historial|bookmarklets/i);
  assert.doesNotMatch(js, /browser\\.history|browser\\.storage|loadFeed|renderNews/);
});

test("new-tab search URL encoding preserves spaces, accents and punctuation", () => {
  const start = js.indexOf("function searchUrl(");
  const end = js.indexOf("form.addEventListener", start);
  assert.ok(start >= 0 && end > start);
  const buildSearchUrl = new Function(
    'const searchBase = "https://ftrevino739-ctrl.github.io/Linden/web-demo/search/";\n' +
    js.slice(start, end) +
    "\nreturn searchUrl;"
  )();
  const result = new URL(buildSearchUrl("hola mundo & Linden"));
  assert.equal(result.origin, "https://ftrevino739-ctrl.github.io");
  assert.equal(result.pathname, "/Linden/web-demo/search/");
  assert.equal(result.searchParams.get("q"), "hola mundo & Linden");
});

test("Linden Start uses its dark graphite palette with restrained brass accents", () => {
  assert.match(css, /#d3bd91/);
  assert.match(css, /#101113/);
  assert.match(css, /#d3bd91/);
  assert.doesNotMatch(css, /#8b5cf6|#00ffff|#ff00ff/i);
});

test("Linden Start does not ship AI-provider sidebar files", () => {
  for (const file of ["sidebar.html", "sidebar.js", "sidebar.css"]) {
    assert.equal(fs.existsSync(path.join(base, file)), false);
  }
  assert.equal(manifest.sidebar_action, undefined);
  assert.deepEqual(manifest.permissions, []);
});

test("Gecko build configs select Linden Firefox Desktop and enable artifact builds", () => {
  const buildDirectory = path.join(root, "firefox", "build");
  const brandingScript = fs.readFileSync(path.join(buildDirectory, "prepare-branding.py"), "utf8");

  assert.match(brandingScript, /patch_browser_app_identity\(source_directory\)/);
  assert.match(brandingScript, /imply_option\("MOZ_APP_VENDOR", "Linden"\)/);
  assert.match(brandingScript, /imply_option\("MOZ_APP_ID", "\{4d2c9e62-8f41-4ad3-a2b7-1d8c6a7f90b3\}"\)/);

  for (const platform of ["win", "linux", "macos"]) {
    const config = fs.readFileSync(
      path.join(buildDirectory, "mozconfig." + platform),
      "utf8"
    );
    assert.match(config, /^ac_add_options --enable-project=browser$/m);
    assert.match(config, /^ac_add_options --enable-release$/m);
    assert.match(config, /^ac_add_options --enable-artifact-builds$/m);
    assert.match(config, /^ac_add_options --with-branding=browser\/branding\/linden$/m);
    assert.match(config, /^ac_add_options --with-app-name=firefox$/m);
    assert.match(config, /^ac_add_options --with-app-basename=Linden$/m);
    assert.doesNotMatch(config, /^export MOZ_APP_ID=/m);
    assert.match(config, /^export MOZ_APP_VENDOR=Linden$/m);
    assert.doesNotMatch(config, /^export MOZ_APP_PROFILE=/m);
    assert.doesNotMatch(config, /--enable-application=browser/);
    assert.equal(
      config.split(/\r?\n/).filter(line => /^ac_add_options\b/.test(line)).length,
      6
    );
  }
});

test("Gecko source preparation scripts use Mozilla bootstrap and preserve existing checkouts", () => {
  const buildDirectory = path.join(root, "firefox", "build");
  const windowsBuildScript = fs.readFileSync(
    path.join(buildDirectory, "build-gecko.ps1"),
    "utf8"
  );
  const unixBuildScript = fs.readFileSync(
    path.join(buildDirectory, "build-gecko.sh"),
    "utf8"
  );
  const extractorScript = fs.readFileSync(
    path.join(buildDirectory, "extract-gecko-runtime.py"),
    "utf8"
  );
  const windowsScript = fs.readFileSync(
    path.join(buildDirectory, "prepare-source.ps1"),
    "utf8"
  );
  const windowsSyncScript = fs.readFileSync(
    path.join(buildDirectory, "sync-source.ps1"),
    "utf8"
  );
  const unixScript = fs.readFileSync(
    path.join(buildDirectory, "prepare-source.sh"),
    "utf8"
  );
  const unixSyncScript = fs.readFileSync(
    path.join(buildDirectory, "sync-source.sh"),
    "utf8"
  );
  const buildReadme = fs.readFileSync(
    path.join(buildDirectory, "README.md"),
    "utf8"
  );

  assert.match(windowsBuildScript, /MOZ_SOURCE_GIT_REPO/);
  assert.match(windowsBuildScript, /MOZ_SOURCE_GIT_CHANGESET/);
  assert.match(unixBuildScript, /MOZ_SOURCE_GIT_REPO/);
  assert.match(unixBuildScript, /MOZ_SOURCE_GIT_CHANGESET/);
  assert.ok(
    unixBuildScript.indexOf("export MOZ_SOURCE_GIT_REPO") < unixBuildScript.indexOf("./mach build"),
    "Linux/macOS must export the artifact source before mach build."
  );
  assert.ok(
    windowsBuildScript.indexOf("$env:MOZ_SOURCE_GIT_REPO") < windowsBuildScript.indexOf('"mach" "build"'),
    "Windows must export the artifact source before mach build."
  );
  assert.match(extractorScript, /rename_artifact_executable/);
  assert.match(extractorScript, /CFBundleIdentifier/);
  assert.match(extractorScript, /linden-bin/);
  assert.match(windowsScript, /mozilla-firefox\/firefox\/refs\/heads\/main\/python\/mozboot\/bin\/bootstrap\.py/);
  assert.match(windowsScript, /python3/);
  assert.match(windowsScript, /--no-interactive --no-system-changes --application-choice browser_artifact_mode/);
  assert.match(windowsScript, /Test-Path \(Join-Path \$SourceDirectory "mach"\)/);
  assert.match(windowsScript, /Copy-Item -LiteralPath \$mozconfigSource/);
  assert.match(windowsScript, /prepare-branding\.py/);
  assert.match(windowsSyncScript, /generated app identity patch/i);
  assert.match(windowsSyncScript, /4d2c9e62-8f41-4ad3-a2b7-1d8c6a7f90b3/);
  assert.match(unixSyncScript, /generated Linden branding/i);
  assert.match(unixSyncScript, /4d2c9e62-8f41-4ad3-a2b7-1d8c6a7f90b3/);
  assert.doesNotMatch(windowsScript, /hg clone|git clone/i);

  assert.match(unixScript, /BASH_SOURCE\[0\]/);
  assert.match(unixScript, /uname -s/);
  assert.match(unixScript, /Linux\).*linux/);
  assert.match(unixScript, /Darwin\).*macos/);
  assert.match(unixScript, /cp -- "\$\{config_source\}"/);
  assert.match(unixScript, /prepare-branding\.py/);
  assert.match(buildReadme, /python3 bootstrap\.py --no-interactive --application-choice browser_artifact_mode/);
  assert.match(buildReadme, /python3\.13 bootstrap\.py --no-interactive --application-choice browser_artifact_mode/);

});

test("the bundled desktop browser opens Linden Pages and not Firefox's stock new-tab content", () => {
  const settings = fs.readFileSync(path.join(root, "desktop-rust", "src", "settings.rs"), "utf8");
  const main = fs.readFileSync(path.join(root, "desktop-rust", "src", "main.rs"), "utf8");
  const distribution = fs.readFileSync(path.join(root, "firefox", "distribution", "distribution.ini"), "utf8");
  const gecko = fs.readFileSync(path.join(root, "desktop-rust", "src", "gecko.rs"), "utf8");

  assert.match(settings, /homepage: "https:\/\/ftrevino739-ctrl\.github\.io\/Linden\/"\.into\(\)/);
  assert.match(main, /settings\.homepage == "about:newtab"/);
  assert.match(distribution, /browser\.startup\.homepage=https:\/\/ftrevino739-ctrl\.github\.io\/Linden\//);
  assert.match(distribution, /browser\.newtabpage\.enabled=true/);
  assert.match(gecko, /user_pref\("browser\.newtabpage\.enabled", true\)/);
  assert.match(gecko, /browser\.toolbars\.bookmarks\.visibility", "always"/);
  assert.match(gecko, /browser\.tabs\.inTitlebar", 0/);
});

test("Gecko packaging builds an unsigned XPI and requires Mozilla signature metadata for staging", () => {
  const buildDirectory = path.join(root, "firefox", "build");
  const packageScript = fs.readFileSync(
    path.join(buildDirectory, "package-extension.py"),
    "utf8"
  );
  const unixStageScript = fs.readFileSync(
    path.join(buildDirectory, "stage-distribution.sh"),
    "utf8"
  );
  const windowsStageScript = fs.readFileSync(
    path.join(buildDirectory, "stage-distribution.ps1"),
    "utf8"
  );

  assert.match(packageScript, /zipfile\.ZipFile/);
  assert.match(packageScript, /linden-start@linden\.browser/);
  assert.match(packageScript, /linden-start-unsigned\.xpi/);
  assert.match(packageScript, /Upload this file to addons\.mozilla\.org/);

  for (const stageScript of [unixStageScript, windowsStageScript]) {
    assert.match(stageScript, /linden-start@linden\.browser/);
    assert.match(stageScript, /META-INF\/manifest\.mf/);
    assert.match(stageScript, /META-INF\/mozilla\.sf/);
    assert.match(stageScript, /META-INF\/mozilla\.rsa/);
    assert.match(stageScript, /distribution/);
    assert.match(stageScript, /userChrome\.css/);
    assert.match(stageScript, /dedicated Linden profile/);
    assert.match(stageScript, /linden\.cfg/);
    assert.doesNotMatch(stageScript, /xpinstall\.signatures\.required\s*=\s*false/);
  }

  assert.match(unixStageScript, /browser\/defaults\/profile\/chrome/);
  assert.match(windowsStageScript, /browser\\defaults\\profile\\chrome/);
  assert.match(fs.readFileSync(path.join(root, "firefox", "distribution", "distribution.ini"), "utf8"), /toolkit\.legacyUserProfileCustomizations\.stylesheets=true/);
});

test("Linden Start packer creates a valid unsigned XPI from the current extension", () => {
  const buildDirectory = path.join(root, "firefox", "build");
  const temporaryDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), "linden-extension-package-")
  );
  const outputPath = path.join(temporaryDirectory, "linden-start-unsigned.xpi");
  const scriptPath = path.join(buildDirectory, "package-extension.py");
  const pythonCommand = process.platform === "win32" ? "py" : "python3";
  const pythonArguments = process.platform === "win32"
    ? ["-3", scriptPath, "--output", outputPath]
    : [scriptPath, "--output", outputPath];

  try {
    const execution = spawnSync(pythonCommand, pythonArguments, {
      encoding: "utf8",
      timeout: 30000
    });

    assert.equal(execution.error, undefined, execution.error?.message);
    assert.equal(
      execution.status,
      0,
      execution.stderr || execution.stdout || "XPI packaging failed."
    );
    assert.ok(fs.statSync(outputPath).size > 0);
    assert.deepEqual(
      [...fs.readFileSync(outputPath).subarray(0, 4)],
      [0x50, 0x4b, 0x03, 0x04]
    );
    assert.match(execution.stdout, /Created unsigned XPI/);
  } finally {
    fs.rmSync(temporaryDirectory, { recursive: true, force: true });
  }
});

test("Gecko branding preparation copies Mozilla assets and applies Linden identity", () => {
  const buildDirectory = path.join(root, "firefox", "build");
  const temporaryDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), "linden-branding-fixture-")
  );
  const sourceDirectory = path.join(temporaryDirectory, "firefox");
  const upstreamBranding = path.join(
    sourceDirectory,
    "browser",
    "branding",
    "unofficial"
  );
  const targetBranding = path.join(
    sourceDirectory,
    "browser",
    "branding",
    "linden"
  );
  const pythonCommand = process.platform === "win32" ? "py" : "python3";
  const scriptPath = path.join(buildDirectory, "prepare-branding.py");
  const pythonArguments = [
    ...(process.platform === "win32" ? ["-3"] : []),
    scriptPath,
    "--source",
    sourceDirectory,
    ...(process.platform === "darwin" ? [] : ["--skip-icon-rendering"])
  ];

  try {
    fs.mkdirSync(path.join(upstreamBranding, "content"), { recursive: true });
    fs.mkdirSync(path.join(upstreamBranding, "pref"), { recursive: true });
    fs.mkdirSync(path.join(upstreamBranding, "locales", "en-US"), { recursive: true });
    fs.writeFileSync(path.join(sourceDirectory, "mach"), "", "utf8");
    fs.writeFileSync(
      path.join(sourceDirectory, "browser", "moz.configure"),
      'imply_option("MOZ_APP_VENDOR", "Mozilla")\nimply_option("MOZ_APP_ID", "{ec8030f7-c20a-464f-9b0e-13a3a9e97384}")\n',
      "utf8"
    );
    fs.writeFileSync(
      path.join(upstreamBranding, "moz.build"),
      "DIRS += [\"content\", \"locales\"]\n",
      "utf8"
    );
    fs.writeFileSync(
      path.join(upstreamBranding, "configure.sh"),
      "MOZ_APP_DISPLAYNAME=Nightly\nMOZ_MACBUNDLE_ID=nightlyunofficial\n",
      "utf8"
    );
    fs.writeFileSync(
      path.join(upstreamBranding, "locales", "en-US", "brand.properties"),
      "brandShorterName=Nightly\nbrandShortName=Nightly\nbrandFullName=Nightly\n",
      "utf8"
    );
    fs.writeFileSync(
      path.join(upstreamBranding, "locales", "en-US", "brand.dtd"),
      '<!ENTITY brandShortName "Nightly">\n<!ENTITY brandFullName "Firefox Nightly">\n',
      "utf8"
    );
    fs.writeFileSync(
      path.join(upstreamBranding, "content", "about-logo.svg"),
      "<svg>old artwork</svg>\n",
      "utf8"
    );
    fs.writeFileSync(
      path.join(upstreamBranding, "content", "aboutDialog.css"),
      "#aboutDialogContainer { background-color: #130829; }\\n#bottomBox { background-color: hsla(235, 43%, 10%, 0.5); }\\n",
      "utf8"
    );
    fs.writeFileSync(
      path.join(upstreamBranding, "pref", "firefox-branding.js"),
      'pref("app.update.url.manual", "https://nightly.mozilla.org");\\npref("app.update.url.details", "https://nightly.mozilla.org");\\n',
      "utf8"
    );
    fs.writeFileSync(
      path.join(upstreamBranding, "firefox.VisualElementsManifest.xml"),
      "<Application><VisualElements BackgroundColor='#14171a'/></Application>\\n",
      "utf8"
    );
    fs.writeFileSync(
      path.join(upstreamBranding, "private_browsing.VisualElementsManifest.xml"),
      "<Application><VisualElements BackgroundColor='#14171a'/></Application>\\n",
      "utf8"
    );

    const execution = spawnSync(pythonCommand, pythonArguments, {
      encoding: "utf8",
      timeout: 30000
    });

    assert.equal(execution.error, undefined, execution.error?.message);
    assert.equal(
      execution.status,
      0,
      execution.stderr || execution.stdout || "Linden branding preparation failed."
    );
    assert.ok(fs.existsSync(path.join(targetBranding, "moz.build")));
    const browserConfigure = fs.readFileSync(path.join(sourceDirectory, "browser", "moz.configure"), "utf8");
    assert.ok(browserConfigure.includes('imply_option("MOZ_APP_VENDOR", "Linden")'));
    assert.ok(browserConfigure.includes('imply_option("MOZ_APP_ID", "{4d2c9e62-8f41-4ad3-a2b7-1d8c6a7f90b3}")'));
    assert.match(
      fs.readFileSync(path.join(targetBranding, "configure.sh"), "utf8"),
      /MOZ_APP_DISPLAYNAME=Linden/
    );
    assert.match(
      fs.readFileSync(path.join(targetBranding, "configure.sh"), "utf8"),
      /MOZ_MACBUNDLE_ID=io\.linden\.browser/
    );
    assert.doesNotMatch(
      fs.readFileSync(path.join(targetBranding, "locales", "en-US", "brand.properties"), "utf8"),
      /Nightly/
    );
    assert.match(
      fs.readFileSync(path.join(targetBranding, "locales", "en-US", "brand.dtd"), "utf8"),
      /brandFullName "Linden"/
    );
    assert.equal(
      fs.readFileSync(path.join(targetBranding, "content", "about-logo.svg"), "utf8"),
      fs.readFileSync(path.join(root, "firefox", "branding", "linden-drop.svg"), "utf8")
    );
    assert.match(
      fs.readFileSync(path.join(targetBranding, "content", "about-wordmark.svg"), "utf8"),
      /Linden/
    );
    const brandingPreferences = fs.readFileSync(
      path.join(targetBranding, "pref", "firefox-branding.js"),
      "utf8"
    );
    assert.equal(brandingPreferences.includes("nightly.mozilla.org"), false);
    assert.equal(brandingPreferences.includes("https://github.com/ftrevino739-ctrl/Linden/releases"), true);
    const aboutStylesheet = fs.readFileSync(
      path.join(targetBranding, "content", "aboutDialog.css"),
      "utf8"
    );
    assert.match(aboutStylesheet, /#101113/);
    assert.doesNotMatch(aboutStylesheet, /#130829|235, 43%, 10%/);
    for (const manifestName of [
      "firefox.VisualElementsManifest.xml",
      "private_browsing.VisualElementsManifest.xml"
    ]) {
      assert.match(
        fs.readFileSync(path.join(targetBranding, manifestName), "utf8"),
        /BackgroundColor='#101113'/
      );
    }
    const brandingMarker = JSON.parse(
      fs.readFileSync(path.join(targetBranding, ".linden-branding.json"), "utf8")
    );
    assert.equal(
      brandingMarker.icon_rendering,
      process.platform === "darwin" ? "ImageMagick 7" : "skipped"
    );

    if (process.platform === "darwin") {
      for (const iconPath of [
        "default16.png",
        "default32.png",
        "default48.png",
        "default64.png",
        "default128.png",
        "firefox.ico",
        "firefox64.ico",
        "document.ico",
        "newwindow.ico",
        "newtab.ico",
        "pbmode.ico",
        "document_pdf.ico",
        "firefox.icns",
        "document.icns",
        "Assets.car",
        "content/about.png",
        "content/about-logo.png",
        "content/about-logo@2x.png",
        "content/about-logo-private.png",
        "content/about-logo-private@2x.png"
      ]) {
        assert.ok(
          fs.statSync(path.join(targetBranding, iconPath)).size > 0,
          "Generated branding asset is empty: " + iconPath
        );
      }
    }
  } finally {
    fs.rmSync(temporaryDirectory, { recursive: true, force: true });
  }
});
test("Gecko package instructions stage dist bin before creating platform installers", () => {
  const buildReadme = fs.readFileSync(
    path.join(root, "firefox", "build", "README.md"),
    "utf8"
  );
  const stagingSection = buildReadme.indexOf("## Building and staging Linden Start");
  const firstPackageCommand = buildReadme.indexOf(
    "After staging, run `./mach package`",
    stagingSection
  );
  const firstStageCommand = buildReadme.indexOf("stage-distribution.", stagingSection);
  const prePackageInstructions = buildReadme.slice(0, stagingSection);

  assert.ok(stagingSection >= 0);
  assert.ok(firstStageCommand > stagingSection);
  assert.ok(firstPackageCommand > firstStageCommand);
  assert.doesNotMatch(prePackageInstructions, /^\s*\.\/mach package\s*$/m);
  assert.match(buildReadme, /obj-<target>\\dist\\bin/);
  assert.match(buildReadme, /obj-<target>\/dist\/bin/);
  assert.match(buildReadme, /export LINDEN_REPO=/);
  assert.match(buildReadme, /\$LINDEN_REPO = "C:/);
});
test("new-tab code routes every text search through the first-party Pages index", () => {
  assert.match(js, /searchBase/);
  assert.match(js, /location\.assign/);
  assert.doesNotMatch(js, /127\.0\.0\.1|innerHTML|search\.brave\.com|duckduckgo|mojeek|chatgpt|claude|gemini/i);
});

test("Linden Search result links reject unsafe URLs and credentials", () => {
  const page = fs.readFileSync(path.join(root, "firefox", "search-engine", "gateway", "search.html"), "utf8");
  const script = page.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(script);
  const start = script.indexOf("function safeUrl(");
  const end = script.indexOf("async function search(", start);
  assert.ok(start >= 0 && end > start);
  const safeUrl = new Function(script.slice(start, end) + "\nreturn safeUrl;")();
  assert.equal(safeUrl("javascript:alert(1)"), "");
  assert.equal(safeUrl("data:text/html,content"), "");
  assert.equal(safeUrl("file:///etc/passwd"), "");
  assert.equal(safeUrl("https://user:secret@example.org/"), "");
  assert.equal(safeUrl("https://example.org/article"), "https://example.org/article");
  assert.match(page, /noopener noreferrer/);
});
test("Linden Pages safely renders the first-party static index", () => {
  const app = fs.readFileSync(path.join(root, "web-demo", "app.js"), "utf8");
  assert.match(app, /fetch\(assetRoot\+"search-index\.json"/);
  assert.match(app, /function safeUrl/);
  assert.match(app, /!u\.username&&!u\.password/);
  assert.doesNotMatch(app, /mojeek\.com|qwant|searxng|search\.brave\.com|google\.com\/search|bing\.com\/search/i);
});
test("Linden Pages uses its own /search route for every web query", () => {
  const app = fs.readFileSync(path.join(root, "web-demo", "app.js"), "utf8");
  const settings = fs.readFileSync(path.join(root, "desktop-rust", "src", "settings.rs"), "utf8");
  const android = fs.readFileSync(path.join(root, "mobile", "android", "app", "src", "main", "java", "io", "linden", "browser", "MainActivity.kt"), "utf8");
  const ios = fs.readFileSync(path.join(root, "mobile", "ios", "Linden", "BrowserScreen.swift"), "utf8");
  assert.match(app, /new URL\(assetRoot\+"search\/"/);
  assert.match(app, /destination\.searchParams\.set\("q",query\)/);
  assert.ok(settings.includes("Linden/web-demo/search/?q={query}"));
  assert.match(android, /Linden\/search/);
  assert.match(ios, /Linden\/search/);
});
test("Pages address bar opens hosts and searches ordinary words", () => {
  const app = fs.readFileSync(path.join(root, "web-demo", "app.js"), "utf8");
  const start = app.indexOf("function safeUrl(");
  const end = app.indexOf("function rank(", start);
  assert.ok(start >= 0 && end > start);
  const { directWebUrl } = new Function(app.slice(start, end) + "\nreturn { directWebUrl };")();
  assert.equal(directWebUrl("youtube.com"), "https://youtube.com/");
  assert.equal(directWebUrl("https://github.com"), "https://github.com/");
  assert.equal(directWebUrl("www.wikipedia.org"), "https://www.wikipedia.org/");
  assert.equal(directWebUrl("https://example.com"), "https://example.com/");
  assert.equal(directWebUrl("http://localhost:3000"), "");
  assert.equal(directWebUrl("localhost:3000"), "");
  assert.equal(directWebUrl("127.0.0.1:8080"), "");
  assert.equal(directWebUrl("youtube"), "");
  assert.equal(directWebUrl("perro"), "");
  assert.equal(directWebUrl("mejores navegadores para Linux"), "");
  assert.equal(directWebUrl("cómo instalar VS Code"), "");
});
// Tests above pin the browser to Linden-named Gecko binaries.
test("multi-word Linden queries keep partial pages out of the main results", () => {
  const app = fs.readFileSync(path.join(root, "web-demo", "app.js"), "utf8");
  const start = app.indexOf("const normalize=");
  const end = app.indexOf("function resultCard(", start);
  const { rank } = new Function(app.slice(start, end) + "\nreturn { rank };")();
  const documents = [
    { title: "Inteligencia artificial", url: "https://example.test/ciencia/2024/10/inteligencia-artificial", description: "Un artículo", content: "La inteligencia artificial cambia la investigación científica.", images: [] },
    { title: "Portada de noticias", url: "https://example.test/", description: "Menú", content: "En el menú aparece la palabra inteligencia.", images: [] },
    { title: "Partido de fútbol", url: "https://example.test/deportes/2024/10/partido", description: "Deportes", content: "La historia del partido fue intensa y artificial no aparece.", images: [] }
  ];
  const ranked = rank("inteligencia artificial", documents, false);
  const primary = ranked.filter(item => !item.partial);
  assert.equal(primary.length, 1);
  assert.equal(primary[0].document.url, "https://example.test/ciencia/2024/10/inteligencia-artificial");
  const single = rank("historia", documents, false);
  assert.ok(!single.some(item => item.document.url.includes("/partido")));
  const index = JSON.parse(fs.readFileSync(path.join(root, "web-demo", "search-index.json"), "utf8"));
  for (const query of ["inteligencia artificial", "historia", "YouTube", "Linux", "hola", "Minecraft"]) {
    const matches = rank(query, index.documents, false);
    const main = matches.filter(item => !item.partial);
    console.log(query, main.slice(0, 3).map(item => item.document.title));
    const terms = query.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es-MX").split(/\s+/).filter(term => term.length > 2);
    for (const item of main) {
      const blob = `${item.document.title} ${item.document.content}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es-MX");
      assert.ok(terms.every(term => blob.includes(term)), query + " promoted a partial page: " + item.document.url);
    }
  }
});

test("desktop packages smoke-test real Gecko navigation and Linden Pages search results", () => {
  const workflow = fs.readFileSync(path.join(root, ".github", "workflows", "desktop-build.yml"), "utf8");
  const linuxPackageTest = fs.readFileSync(path.join(root, "desktop-rust", "packaging", "linux", "test-packages.sh"), "utf8");
  assert.match(workflow, /Bundled Linden Gecko failed to render the smoke-test page/);
  assert.match(workflow, /Bundled Linden Gecko did not render the Linden search-results page/);
  assert.ok(workflow.includes("https://ftrevino739-ctrl.github.io/Linden/web-demo/search/?q=linden%20browser%20integration%20smoke"));
  assert.match(workflow, /Gecko\/MacOS\/linden.*--headless/);
  assert.match(linuxPackageTest, /ftrevino739-ctrl\.github\.io\/Linden\//);
  assert.ok(linuxPackageTest.includes("https://ftrevino739-ctrl.github.io/Linden/web-demo/search/?q=linden%20browser%20integration%20smoke"));
  assert.match(linuxPackageTest, /did not render the Linden search-results page/);
});
