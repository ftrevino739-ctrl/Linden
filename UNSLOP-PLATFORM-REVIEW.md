# Unslop review for Linden on Windows, macOS and Linux

## What Unslop does

The repository includes the `nattergabriel/unslop` agent skill at `.agents/skills/unslop/`. It is a set of instructions for reviewing and improving copy, documentation, code, naming and frontend design. It is not a Windows/macOS/Linux executable, installer, linter or automatic screenshot tester.

Run it against the shared source first. Then verify the actual app on each operating system. The source review is shared; native visual and interaction QA is platform-specific.

## Review sequence

1. Start from a clean branch and inspect the actual screen, source files and existing tests. Keep the audit separate from the fixes.
2. Ask the coding agent to read `.agents/skills/unslop/SKILL.md` and the relevant references: `frontend.md` and `ui-copy.md` for interface work, `code.md` for Rust/JavaScript/tests, `docs.md` for documentation, and `naming.md` for identifiers.
3. Ask for a file-by-file list of concrete issues, each tied to a source file or screenshot. Do not request a wholesale redesign just because something is not fashionable.
4. Fix the highest-impact issues while preserving Linden's dark, restrained visual identity, existing behavior, accessibility and privacy boundaries.
5. Run Rust tests, Clippy, Node regression tests and package builds. Inspect fresh screenshots from each supported OS before calling a visual change complete.
6. Record what was inspected, which tests passed, and anything that could not be checked. Do not call a text-only review a completed visual audit.

## Windows review

- Check Windows 10/11 at 100%, 125%, 150% and 200% display scaling.
- Check title bar/window controls, taskbar/start menu shortcuts, installer and uninstaller behavior, keyboard navigation, focus visibility, high-contrast mode and dark/light system preference.
- Confirm the installer is x64, the shortcut points to Linden, and the app explains that Firefox/Gecko must be installed.
- Test a clean user profile and an existing Linden profile separately. Do not overwrite Firefox's normal profile.

## macOS review

- Test Apple Silicon and Intel builds separately; a universal binary must contain both architectures (`lipo -archs`).
- Check `.app` launch through Finder, DMG drag/copy behavior, Dock icon, menu-bar conventions, keyboard shortcuts, Retina scaling, dark mode and VoiceOver.
- A public download needs Developer ID signing and notarization. The current CI artifact is unsigned and unnotarized.
- Test the app on a clean macOS user account and confirm the normal Firefox profile remains untouched.

## Linux review

- Test `.deb` on Ubuntu/Debian and `.rpm` on Fedora; also test the portable archive on a clean distro.
- Check desktop menu entry, application icon, XDG data paths, Wayland and X11, fractional scaling, keyboard navigation and dark desktop theme.
- Check installation, upgrade and removal. Preserve the user's Linden data directory when uninstalling.
- Verify that the package does not delete or modify Firefox profiles or the `linden-index` development volume.

## Shared UI checks

- Remove generic gradients, glowing accents, gratuitous cards, repetitive headings, emoji-as-icons and decorative labels that do not help users.
- Use consistent spacing, restrained colors, clear hierarchy and real platform-appropriate controls.
- Check empty, loading, error, disabled, hover, focus and success states.
- Verify keyboard-only operation, readable contrast, screen-reader labels, reduced motion and text scaling.
- Do not use provider login pages in embedded frames if their CSP/X-Frame-Options disallow it; never collect provider passwords.

## Current Linden limitations

The current Rust executable is a launcher/profile controller. It starts an installed Firefox binary using a separate Linden profile. It is not yet a self-contained browser and the packages do not contain Gecko. The new OS packages must be described as launcher packages until a branded Gecko runtime and Linden-owned browser UI are actually shipped.
