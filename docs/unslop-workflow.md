# Revisión Unslop en Linden

Unslop is included in `.agents/skills/unslop/`. It is a set of review rules for coding agents, not a desktop application, a formatter, or an automatic scanner. It does not install into Windows, macOS or Linux and it does not change other applications on the computer.

## Use it while developing

1. Open the Linden repository in an agent or editor that can read `.agents/skills/`.
2. Read `.agents/skills/unslop/SKILL.md`.
3. Read every reference that matches the files being changed. Code uses `references/code.md`; names also use `references/naming.md`; UI styling uses `references/frontend.md`; interface text uses `references/writing.md` and `references/ui-copy.md`; documentation uses `references/writing.md` and `references/docs.md`; messages use `references/writing.md` and `references/messages.md`.
4. For new work, apply the Prevent rules before writing. For existing work, search the relevant ban lists and apply the Detect rules across the full files being reviewed.
5. Review the diff and run the tests for the affected part of Linden. Unslop does not replace security review, accessibility checks, or functional tests.

## Open the repository on each operating system

### Windows

Open PowerShell in the cloned repository:

```powershell
cd C:\path\to\Linden
Get-ChildItem -Force .agents\skills\unslop
git status --short
git diff --check
```

If ripgrep (`rg`) is installed, search a phrase from a reference file with `rg -n -i "phrase" desktop-rust firefox packaging`. PowerShell's `Select-String` can search text when ripgrep is unavailable.

### macOS

Open Terminal:

```sh
cd /path/to/Linden
find .agents/skills/unslop -maxdepth 2 -type f -print
git status --short
git diff --check
```

Use `rg -n -i 'phrase' desktop-rust firefox packaging` to find a rule or phrase in the project.

### Linux

Open a terminal:

```sh
cd /path/to/Linden
find .agents/skills/unslop -maxdepth 2 -type f -print
git status --short
git diff --check
```

Use `rg -n -i 'phrase' desktop-rust firefox packaging` to search the project.

## Scope

The current Unslop rules cover prose, documentation, UI copy, frontend design, code and naming. The rules are applied to Linden source and assets when those files are changed. They do not automatically audit every installed program, inspect binaries, or certify an application as safe. A full visual review still requires opening Linden on Windows, macOS and Linux and checking its real screens.

## Linden's current review status

The skill and its reference files are committed in this repository. The new launcher packaging files have been written with those rules in mind, but no automated Unslop scanner exists in this repository and no complete visual review of a standalone Linden browser has been completed. The current platform packages still contain the Rust launcher and expect Mozilla Firefox to be installed separately.
