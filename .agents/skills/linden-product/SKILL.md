---
name: linden-product
description: Use before changing Linden's browser UI, browser chrome, product language, application identity, Rust desktop code, Gecko integration or release packaging.
---

# Linden product and interface rules

Read this file before changing a Linden screen, user-facing message, desktop control, product name or release description. Read the relevant reference before editing that surface.

| Surface | Reference |
|---|---|
| Prose and general text | `references/writing.md` |
| README and technical documentation | `references/docs.md` with writing.md |
| Buttons, labels, errors and empty states | `references/ui-copy.md` with writing.md |
| Rust, JavaScript and tests | `references/code.md` and `references/naming.md` |
| Layout, color, typography and interaction | `references/frontend.md` and `references/ui-copy.md` |

Inspect the current source and, for visual changes, a rendered screenshot. Keep rules tied to the actual product rather than applying a fixed visual template.

## Product identity

Linden is a desktop browser built around Mozilla Gecko. The application layer, system integration, settings, storage and search services belong in Rust. Gecko remains the web rendering engine. Firefox WebExtensions remain JavaScript where Mozilla requires that API.

Keep the existing Linden mark, `firefox/branding/linden-drop.svg`, as the source of the product icon. Do not invent a second logo or add decorative brand shapes that compete with it.

The current visual direction is dark graphite with a restrained brass/gold accent drawn from the drop mark. Use the existing palette and assets before adding new colors. A warm accent identifies a selected control or a real action; it is not a background color for every surface.

## Linden's visual character

The start page has a deliberately minimal contract: the Linden mark and one search field. It must not contain slogans, welcome text, marketing language, news feeds, shortcut cards, recent-activity panels, source notes, badges or decorative callouts. Search results appear only after a search. History, bookmarks, downloads and settings remain in their own browser controls, not on the start page.

Use this direction as a starting point, not a component template.

- **Product:** a practical desktop browser for people who want the web, their tools and their privacy controls in one place.
- **Character:** quiet, capable and a little editorial. Avoid startup language and decorative futurism.
- **Material:** solid graphite surfaces, warm paper-like text tones and a small brass accent. Avoid decorative glass, glows, gradients and blurred backgrounds on the start page.
- **Color moments:** let web content and search results carry most of the color. Use brass for the active tab, the primary search action and the small brand mark, not as a wash over the whole page.
- **Signature:** the existing gold drop. Use it sparingly and consistently; do not add a second motif.

A screen should make sense before its decoration is noticed. Start with the browser task, then choose the smallest visual treatment that makes that task clearer. The start page is intentionally just the mark and search field; do not add sections to fill empty space.

## Interface decisions

- Design around actual browser tasks: tabs, navigation, address/search, bookmarks, downloads, history, permissions, settings and a provider side panel. Keep browser controls separate from the minimal start-page content.
- Put controls where browser users expect them. Keep the page visible and give browser chrome enough room to work at normal desktop sizes.
- Use glass only where a surface sits over visible content and translucency helps separate the layers. Keep the rest of the interface opaque or lightly tinted. Do not blur every panel.
- Use spacing, alignment and type hierarchy to organize content. Do not wrap every feature in a card.
- Prefer native platform behavior for window controls, menus, keyboard shortcuts, file dialogs and install/uninstall flows.
- Use the gold-drop asset for the application icon and product identity. Do not use emoji as icons.
- Keep the interface fast on an 8 GB RAM machine with integrated graphics. Avoid decorative WebGL, large canvas effects, animated backgrounds and unnecessary dependencies.
- Support keyboard navigation, visible focus, reduced motion, readable contrast, screen readers and system text scaling.
- Use actual empty, loading, error and disabled states. Do not fill screens with sample activity, fake metrics, invented recent sites or placeholder results.

## Writing and naming

Write like a product team documenting a real tool, not a launch campaign.

- Name controls by the action they perform: "Historial", "Descargas", "Buscar", "Nueva pestaña".
- Prefer concrete nouns and verbs. Remove words such as "revolutionary", "seamless", "powerful", "intelligent", "next-generation" and "experience" when they add no information.
- Do not repeat the product name in every heading or button.
- Do not use fake urgency, celebratory badges, decorative emoji, generic welcome paragraphs or feature claims without an implementation behind them.
- Keep a sentence short when the interface is compact. Explain an error in plain language and give the next useful action.
- Vary sentence structure naturally. Do not force every section into the same three bullets, every heading into a slogan or every description into a two-part contrast.
- Comments should explain a non-obvious reason or constraint, not narrate the next line of code.
- Names should describe the domain concept. Avoid generic names such as `handleThing`, `data2`, `magicHelper` or placeholder labels that survive into production.

## Product language

Spanish is the default language for user-facing copy unless the screen is explicitly localized for another language. Use short labels that name the action. Error messages should say what failed and what the user can do next. Evita titulares promocionales, promesas vacías y textos que describan una función que todavía no existe.

Do not make up capabilities. A launcher is not a browser runtime; an external provider tab is not an embedded assistant; a local crawler index is not a full-web index. Name the behavior that exists today.

## Engineering boundaries

- Put Linden-owned desktop logic in Rust.
- Keep Gecko as the page engine and build the branded runtime from Mozilla's Firefox source.
- Do not substitute Chromium, Electron, CEF or WebView2.
- Do not describe Mozilla's C++ Gecko code or required WebExtension JavaScript as Linden-owned Rust.
- Keep Gecko profile paths separate from normal Firefox profiles. Updates and uninstallers must preserve Linden user data.
- Move Node.js search behavior to Rust in small, tested slices. Keep external network access, provider credentials and untrusted result payloads behind explicit interfaces.
- Do not re-enable the crawler against the existing `linden-index` volume until the disposable-copy test is complete.

## Review before calling work complete

1. Read the affected code and the current audit. Identify the actual control or task before changing its appearance.
2. Keep the patch limited to the behavior being improved. Do not redesign neighboring screens without a reason.
3. Add tests for the contract, including invalid input and failure paths where relevant.
4. Run the Rust tests and lint checks for Rust changes, and the Firefox/search tests for WebExtension or gateway changes.
5. For a visual change, inspect the real browser on Windows, macOS and Linux. A source-only check is not visual QA.
6. Describe exactly what was built and tested. Do not call an artifact a standalone Linden browser until it contains the branded Gecko runtime and launches without a separately installed Firefox.
