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

test("standalone iOS home renders the Linden news structure without browser-extension APIs", () => {
  const mobileRust = fs.readFileSync(path.join(root, "mobile", "rust", "src", "lib.rs"), "utf8");
  const mobileSwift = fs.readFileSync(path.join(root, "mobile", "ios", "Linden", "BrowserScreen.swift"), "utf8");
  assert.match(mobileRust, /Noticias más recientes/);
  assert.match(mobileRust, /Visitados recientemente/);
  assert.match(mobileRust, /footer-brand/);
  assert.match(mobileRust, /news-attribution/);
  assert.match(mobileSwift, /feeds\.bbci\.co\.uk/);
  assert.match(mobileSwift, /URLSession\.shared\.data\(for:/);
  assert.match(mobileSwift, /private func loadHome\(\)/);
  const extensionAPIs = ["browser.history", "browser.storage", "browser.favicons", "bookmarklets"];
  assert.ok(extensionAPIs.every(api => !mobileRust.includes(api) && !mobileSwift.includes(api)));
  assert.doesNotMatch(mobileRust + mobileSwift, /browser\\.(history|storage|favicons)/i);
});

test("GitHub Pages home provides the same news categories and published news data", () => {
  const pages = fs.readFileSync(path.join(root, "web-demo", "index.html"), "utf8");
  const script = fs.readFileSync(path.join(root, "web-demo", "app.js"), "utf8");
  const workflow = fs.readFileSync(path.join(root, ".github", "workflows", "pages-preview.yml"), "utf8");
  const feed = JSON.parse(fs.readFileSync(path.join(root, "web-demo", "news.json"), "utf8"));
  for (const category of ["all", "sport", "business", "entertainment", "technology", "world"]) {
    assert.match(pages, new RegExp('data-category="' + category + '"'));
  }
  assert.match(script, /async function loadNews\(\)/);
  assert.match(script, /fetch\("\.\/news\.json"/);
  assert.match(pages, /news-attribution/);
  assert.match(pages, /BBC News/);
  assert.match(workflow, /Generate static Linden news feed from BBC RSS/);
  assert.ok(Array.isArray(feed.stories));
  assert.doesNotMatch(pages, /Firefox|Brave/);
});

test("Firefox WebExtension manifest is valid and overrides new tabs", () => {
  assert.equal(manifest.manifest_version, 2);
  assert.equal(manifest.version, "0.3.0");
  assert.equal(manifest.chrome_url_overrides.newtab, "index.html");
  assert.equal(manifest.chrome_settings_overrides.homepage, "index.html");
  assert.ok(manifest.permissions.includes("https://feeds.bbci.co.uk/*"));
  assert.ok(manifest.permissions.includes("http://127.0.0.1:8787/*"));
  assert.ok(manifest.permissions.includes("history"));
  assert.ok(manifest.permissions.includes("storage"));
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

test("new tab exposes all requested Linden Search categories", () => {
  for (const label of ["Todos", "Imágenes", "Noticias", "Vídeos", "Compras", "Mapas"]) {
    assert.ok(html.includes(label), "Missing search category: " + label);
  }
  assert.match(html, /id="query"/);
  assert.match(html, /id="results-grid"/);
  assert.match(html, /Noticias más recientes/);
});

test("new-tab script parses and routes searches through the local Linden gateway", () => {
  assert.doesNotThrow(() => new vm.Script(js, { filename: "app.js" }));
  assert.match(js, /127\.0\.0\.1:8787/);
  assert.match(js, /\/api\/shopping/);
  assert.match(js, /\/api\/maps/);
  assert.match(js, /category=images/);
  assert.match(js, /category=news/);
  assert.match(js, /category=videos/);
  assert.doesNotMatch(js, /google\.com|duckduckgo\.com|bing\.com/i);
  assert.match(js, /noopener noreferrer/);
});

test("visual results include web, image, shopping, video and map layouts", () => {
  assert.match(css, /\.results-tabs/);
  assert.match(css, /\.image-results/);
  assert.match(css, /\.shopping-results/);
  assert.match(css, /\.map-results/);
  assert.match(css, /\.video-thumb/);
  assert.match(css, /@media\s*\(max-width:\s*760px\)/);
  assert.match(css, /prefers-reduced-motion/);
  assert.doesNotMatch(css, /#(?:00ff|ff00ff|00ffff)/i);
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
  assert.match(extractor, /Firefox-named executable is not an accepted substitute/);
});

test("Linden Search uses Qwant and Wikimedia while excluding Brave, DuckDuckGo, Google and Bing", () => {
  const config = fs.readFileSync(path.join(root, "firefox", "search-engine", "searxng", "settings.yml"), "utf8");
  assert.match(config, /keep_only:/);
  for (const engine of ["qwant", "qwant news", "qwant images", "qwant videos", "wikipedia", "wikinews"]) {
    assert.ok(config.includes("- " + engine), "Missing configured engine: " + engine);
  }
  assert.doesNotMatch(config, /brave|duckduckgo|google|bing/i);
  assert.match(config, /formats:\s*\n\s*- html\s*\n\s*- json/);
});

test("Linden Search gateway is bound to loopback on the host", () => {
  const compose = fs.readFileSync(path.join(root, "firefox", "search-engine", "docker-compose.yml"), "utf8");
  assert.match(compose, /127\.0\.0\.1:8787:8787/);
  assert.match(compose, /HOST: 0\.0\.0\.0/);
  assert.match(compose, /SEARXNG_URL: http:\/\/searxng:8080\//);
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

test("Rust gateway blends local index matches with upstream search", () => {
  const gateway = fs.readFileSync(path.join(root, "desktop-rust", "src", "bin", "search.rs"), "utf8");
  assert.match(gateway, /rank_local_documents/);
  assert.match(gateway, /search_local/);
  assert.ok(gateway.includes("merge_results(&local, &remote_results"));
  assert.ok(gateway.includes("/api/index/stats"));
  for (const route of ["/api/search", "/api/shopping", "/api/maps", "/health"]) {
    assert.ok(gateway.includes(route), "Missing Rust route " + route);
  }
});


test("bookmarklet manager stores user scripts without executing them in the extension", () => {
  assert.match(html, /id="bookmarklets-dialog"/);
  assert.match(html, /id="bookmarklet-form"/);
  assert.match(js, /browser\.storage\.local/);
  assert.match(js, /href = "javascript:" \+ item\.code/);
  assert.match(js, /Arrastra el enlace a la barra de marcadores/);
  assert.match(js, /items\.slice\(-40\)/);
  assert.match(css, /\.bookmarklet-item/);
});

test("Linden Start uses a matte dark palette and a quiet brass accent", () => {
  assert.match(css, /color-scheme:\s*dark/);
  assert.doesNotMatch(css, /backdrop-filter\s*:/);
  assert.doesNotMatch(css, /radial-gradient|linear-gradient/);
  assert.match(css, /--gold:\s*#b69a61/);
  assert.match(css, /#101113/);
  assert.match(css, /#191a1c/);
});


test("recent visits render with Firefox-provided favicons", () => {
  assert.match(html, /id="recent-grid"/);
  assert.match(js, /browser\.history\.search/);
  assert.match(js, /browser\.favicons\?\.getFaviconURL/);
  assert.match(js, /recent-site/);
});

test("Firefox sidebar exposes provider selection and safe page-context sharing", () => {
  const sidebarHtml = fs.readFileSync(path.join(base, "sidebar.html"), "utf8");
  const sidebarJs = fs.readFileSync(path.join(base, "sidebar.js"), "utf8");
  assert.ok(manifest.permissions.includes("tabs"));
  assert.ok(manifest.permissions.includes("clipboardWrite"));
  assert.equal(manifest.sidebar_action.default_panel, "sidebar.html");
  for (const provider of ["chatgpt.com", "claude.ai", "gemini.google.com", "perplexity.ai"]) assert.ok(sidebarHtml.includes(provider));
  assert.doesNotThrow(() => new vm.Script(sidebarJs, { filename: "sidebar.js" }));
  assert.match(sidebarJs, /browser\.tabs\.create/);
  assert.match(sidebarJs, /navigator\.clipboard\.writeText/);
});

test("Linden Start keeps surfaces flat and avoids decorative glow effects", () => {
  assert.doesNotMatch(css, /backdrop-filter\s*:/);
  assert.doesNotMatch(css, /radial-gradient|linear-gradient|#[0-9a-f]*(?:ff00ff|00ffff|39ff14)/i);
  assert.match(css, /#101113/);
  assert.match(css, /border-bottom:\s*1px solid #303238/);
});


test("standalone search page exposes all six verticals and their gateway routes", () => {
  const page = fs.readFileSync(path.join(root, "firefox", "search-engine", "gateway", "search.html"), "utf8");
  for (const category of ["general", "images", "videos", "news", "shopping", "maps"]) {
    assert.ok(page.includes('data-category="' + category + '"'), "Missing category " + category);
  }
  assert.match(page, /\/api\/shopping/);
  assert.match(page, /\/api\/maps/);
  assert.match(page, /createElement/);
  assert.match(page, /image-grid/);
  assert.ok(page.includes('item.img_src||item.thumbnail'));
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
  assert.match(readme, /Project implementation notes:\s*\[\.agents\/skills\/linden-product\/SKILL\.md\]\(\.agents\/skills\/linden-product\/SKILL\.md\)/);
  for (const file of guideFiles) {
    assert.ok(fs.existsSync(path.join(root, ".agents", "skills", "linden-product", "references", file)));
  }
});

test("Linden Start omits the unfinished assistant entry and labels browser history accurately", () => {
  const page = fs.readFileSync(path.join(base, "index.html"), "utf8");
  const script = fs.readFileSync(path.join(base, "app.js"), "utf8");
  const manifest = JSON.parse(fs.readFileSync(path.join(base, "manifest.json"), "utf8"));

  assert.doesNotMatch(page, /Linden AI|ai-button|ai-dialog/);
  assert.doesNotMatch(script, /aiDialog|#ai-button|#ai-dialog/);
  assert.match(page, /<h2>Historial<\/h2>/);
  assert.equal(manifest.sidebar_action.default_title, "Panel de proveedores");
});

test("external result links are disabled when their URL is not HTTP or HTTPS", () => {
  const helperStart = js.indexOf("function safeUrl(");
  const helperEnd = js.indexOf("function safeMapEmbed", helperStart);
  assert.ok(helperStart >= 0);
  assert.ok(helperEnd > helperStart);

  const helpers = js.slice(helperStart, helperEnd);
  const linkAttributes = new Function(
    "escapeHTML",
    helpers + "\nreturn externalLinkAttributes;"
  )(value => value);

  assert.equal(
    linkAttributes("https://example.org/path"),
    'href="https://example.org/path" target="_blank" rel="noopener noreferrer"'
  );
  assert.equal(
    linkAttributes("javascript:alert(1)"),
    'aria-disabled="true" tabindex="-1"'
  );
  assert.equal(
    linkAttributes("https://user:password@example.org/"),
    'aria-disabled="true" tabindex="-1"'
  );
});

test("Linden Start uses its dark graphite palette with restrained brass accents", () => {
  assert.match(css, /--gold:\s*#b69a61/);
  assert.match(css, /#101113/);
  assert.match(css, /#b69a61/);
  assert.doesNotMatch(css, /#8b5cf6|#00ffff|#ff00ff/i);
});

test("sidebar copies page context only after an explicit user action", () => {
  const sidebar = fs.readFileSync(path.join(base, "sidebar.js"), "utf8");
  const sidebarHtml = fs.readFileSync(path.join(base, "sidebar.html"), "utf8");
  assert.match(sidebar, /navigator\.clipboard\.writeText/);
  assert.match(sidebar, /browser\.tabs\.create/);
  assert.match(sidebar, /addEventListener\("click"/);
  assert.match(sidebarHtml, /El proveedor se abre en una pestaña normal/);
  assert.match(sidebarHtml, /id="status" class="status" role="status" aria-live="polite"/);
});

test("sidebar opens a provider even when clipboard access is rejected", async () => {
  const sidebar = fs.readFileSync(path.join(base, "sidebar.js"), "utf8");
  const elements = new Map();
  for (const selector of ["#provider", "#provider-name", "#page-title", "#page-url", "#status", "#open", "#copy", "#close"]) {
    elements.set(selector, {
      value: selector === "#provider" ? "https://chatgpt.com/" : "",
      selectedOptions: [{ textContent: "ChatGPT" }],
      textContent: "",
      handlers: new Map(),
      addEventListener(name, handler) {
        this.handlers.set(name, handler);
      }
    });
  }

  const openedTabs = [];
  let clipboardWrites = 0;
  const context = {
    document: {
      querySelector(selector) {
        return elements.get(selector);
      }
    },
    browser: {
      tabs: {
        async query() {
          return [{ id: 12, title: "Página actual", url: "https://example.org/article" }];
        },
        async create(tab) {
          openedTabs.push(tab);
        },
        onActivated: { addListener() {} },
        onUpdated: { addListener() {} }
      },
      sidebarAction: { close() {} }
    },
    navigator: {
      clipboard: {
        async writeText() {
          clipboardWrites++;
          throw new Error("Clipboard blocked");
        }
      }
    },
    console: { error() {} }
  };

  vm.runInNewContext(sidebar, context);
  assert.equal(clipboardWrites, 0);
  await elements.get("#open").handlers.get("click")();

  assert.equal(clipboardWrites, 1);
  assert.equal(openedTabs.length, 1);
  assert.equal(openedTabs[0].url, "https://chatgpt.com/");
  assert.match(elements.get("#status").textContent, /se abrió en una pestaña nueva, sin el contexto/);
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
    assert.match(config, /^ac_add_options --with-app-name=linden$/m);
    assert.match(config, /^ac_add_options --with-app-basename=Linden$/m);
    assert.doesNotMatch(config, /^export MOZ_APP_ID=/m);
    assert.doesNotMatch(config, /^export MOZ_APP_VENDOR=/m);
    assert.match(config, /^export MOZ_APP_PROFILE=linden$/m);
    assert.doesNotMatch(config, /--enable-application=browser/);
    assert.equal(
      config.split(/\r?\n/).filter(line => /^ac_add_options\b/.test(line)).length,
      6
    );
  }
});

test("Gecko source preparation scripts use Mozilla bootstrap and preserve existing checkouts", () => {
  const buildDirectory = path.join(root, "firefox", "build");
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
    assert.match(browserConfigure, /imply_option\\("MOZ_APP_VENDOR", "Linden"\\)/);
    assert.match(browserConfigure, /imply_option\\("MOZ_APP_ID", "\\{4d2c9e62-8f41-4ad3-a2b7-1d8c6a7f90b3\\}"\\)/);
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
test("RSS news cards escape feed content and ignore invalid publication dates", () => {
  const helperStart = js.indexOf("function safeDate(");
  const helperEnd = js.indexOf("\nasync function loadFeed", helperStart);
  assert.ok(helperStart >= 0);
  assert.ok(helperEnd > helperStart);

  const renderSource = js.slice(helperStart, helperEnd) + "\nrenderNews();";
  const grid = { innerHTML: "" };
  const context = {
    Date,
    Intl,
    escapeHTML: value => String(value).replace(/[&<>"']/g, character => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[character]),
    stories: [{
      category: "world",
      label: '<img src=x onerror="alert(1)">',
      title: '<script>alert("title")</script>',
      description: '<svg onload="alert(2)">headline</svg>',
      date: "not-a-valid-date",
      image: "",
      link: "https://news.example/story"
    }],
    selected: "all",
    grid,
    safeUrl: value => String(value).startsWith("https://") ? value : "",
    externalLinkAttributes: value => {
      const url = String(value).startsWith("https://") ? value : "";
      return url
        ? 'href="' + url + '" target="_blank" rel="noopener noreferrer"'
        : 'aria-disabled="true" tabindex="-1"';
    }
  };

  vm.runInNewContext(renderSource, context);

  assert.match(grid.innerHTML, /&lt;img src=x onerror=/);
  assert.match(grid.innerHTML, /&lt;script&gt;/);
  assert.match(grid.innerHTML, /&lt;svg onload=/);
  assert.doesNotMatch(grid.innerHTML, /<script|<img src=x onerror|Invalid Date/);
  assert.match(grid.innerHTML, /<time><\/time>/);
});

test("Linden Search rejects unsafe external URLs, image sources and map embeds", () => {
  const searchPage = fs.readFileSync(
    path.join(root, "firefox", "search-engine", "gateway", "search.html"),
    "utf8"
  );
  const script = searchPage.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(script, "Search page must contain its client script");

  const helperStart = script.indexOf("function safeExternalUrl(");
  const helperEnd = script.indexOf("function node(", helperStart);
  assert.ok(helperStart >= 0);
  assert.ok(helperEnd > helperStart);

  const helperSource = script.slice(helperStart, helperEnd);
  const helpers = new Function(
    helperSource + "\nreturn { safeExternalUrl, safeImageUrl, safeMapEmbed };"
  )();

  assert.equal(helpers.safeExternalUrl("javascript:alert(1)"), "");
  assert.equal(helpers.safeExternalUrl("data:text/html,<script>alert(1)</script>"), "");
  assert.equal(helpers.safeExternalUrl("file:///etc/passwd"), "");
  assert.equal(helpers.safeExternalUrl("https://user:pass@example.com/"), "");
  assert.equal(helpers.safeExternalUrl("https://example.org/article"), "https://example.org/article");

  assert.equal(
    helpers.safeImageUrl("data:image/svg+xml,<svg onload=alert(1)>"),
    ""
  );
  assert.equal(
    helpers.safeImageUrl("https://images.example.org/result.png"),
    "https://images.example.org/result.png"
  );

  assert.equal(
    helpers.safeMapEmbed("https://maps.example.org/export/embed.html?bbox=1"),
    ""
  );
  assert.equal(
    helpers.safeMapEmbed("https://www.openstreetmap.org.evil.example/export/embed.html?bbox=1"),
    ""
  );
  assert.equal(
    helpers.safeMapEmbed("https://www.openstreetmap.org/export/embed.html?bbox=1"),
    "https://www.openstreetmap.org/export/embed.html?bbox=1"
  );
});

test("Linden Start restricts map frames to OpenStreetMap embed URLs", () => {
  const helperStart = js.indexOf("function safeMapEmbed(");
  const helperEnd = js.indexOf("\nfunction hostOf", helperStart);
  assert.ok(helperStart >= 0);
  assert.ok(helperEnd > helperStart);

  const helperSource = js.slice(helperStart, helperEnd);
  const safeMapEmbed = new Function(
    helperSource + "\nreturn safeMapEmbed;"
  )();

  assert.equal(
    safeMapEmbed("https://www.openstreetmap.org/export/embed.html?bbox=1"),
    "https://www.openstreetmap.org/export/embed.html?bbox=1"
  );
  assert.equal(
    safeMapEmbed("https://www.openstreetmap.org.evil.example/export/embed.html?bbox=1"),
    ""
  );
  assert.equal(
    safeMapEmbed("https://maps.example.org/export/embed.html?bbox=1"),
    ""
  );
  assert.equal(
    safeMapEmbed("http://www.openstreetmap.org/export/embed.html?bbox=1"),
    ""
  );
  assert.equal(
    safeMapEmbed("https://www.openstreetmap.org/"),
    ""
  );
  assert.equal(
    safeMapEmbed("javascript:alert(1)"),
    ""
  );
  assert.ok(js.includes("const firstMap = items.find(item => safeMapEmbed(item.embed));"));
  assert.ok(js.includes("escapeHTML(safeMapEmbed(firstMap.embed))"));
});

test("Linden Start rejects unsafe and credential-bearing external links", () => {
  const helperStart = js.indexOf("function safeUrl(");
  const helperEnd = js.indexOf("function safeMapEmbed", helperStart);
  assert.ok(helperStart >= 0);
  assert.ok(helperEnd > helperStart);

  const safeUrlSource = js.slice(helperStart, helperEnd);
  const safeUrl = new Function(
    "escapeHTML",
    safeUrlSource + "\nreturn safeUrl;"
  )(value => value);

  assert.equal(safeUrl("javascript:alert(1)"), "");
  assert.equal(safeUrl("data:text/html,content"), "");
  assert.equal(safeUrl("file:///etc/passwd"), "");
  assert.equal(safeUrl("https://user:secret@example.org/"), "");
  assert.equal(safeUrl("https://example.org/"), "https://example.org/");
  assert.equal(safeUrl("http://example.org/"), "http://example.org/");
});

// Tests above pin the browser to Linden-named Gecko binaries.
