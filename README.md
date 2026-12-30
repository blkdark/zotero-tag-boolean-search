# Quick Search Tag Boolean (Zotero 10 & 11)

Lightweight **Zotero 10 / 11** plugin that adds boolean tag exclusion directly from the **Tag Selector** (the bottom-left panel below your libraries and collections).

## Features

1. **Right-click** any tag in the left Tag Selector panel (`#zotero-tag-selector`) and select **`no tag`** — or simply **middle-click** the tag directly.
2. The tag turns **red** and the center item list shows all items from the current view (preserving the selected collection, quick search, advanced search, or other active tags) that **do NOT** have that tag.
3. You can exclude multiple tags sequentially (`no tag` on one tag, then another, and so on). To remove an exclusion, **left-click** or **middle-click** the red tag, uncheck **`no tag`** from the right-click menu, or use **Deselect All**.

- **Read-only** on your library: never modifies `zotero.sqlite`, tags, or attachments.
- Works across libraries, collections, multi-selected collections, saved searches, and trash.

## Installation in Zotero 10 / 11 (Windows)

1. Download `zotero-tag-boolean-search.xpi` from [Releases](../../releases) (or build it with `.\build.ps1`).
2. In Zotero 10 / 11, open **Settings → Advanced → Config Editor**, search for `xpinstall.signatures.required`, and set it to `false`.
3. Open **Tools → Add-ons** → gear icon (`⚙`) → **Install Add-on From File...** and select `zotero-tag-boolean-search.xpi`.

## Building and Releasing New Versions (Check for Updates)

This repository includes [update.json](update.json) on `main`, referenced by `update_url` in `manifest.json`, so Zotero can automatically detect new releases via **Tools → Add-ons → `⚙` → Check for Updates**.

To publish a new version:

1. Bump `"version"` in `manifest.json` (for example, `"1.2.0"`).
2. Run the build script, which packages `zotero-tag-boolean-search.xpi` and automatically updates `update.json` with the new version, download link, and `sha256` hash:

```powershell
powershell -ExecutionPolicy Bypass -File .\build.ps1
```

3. Commit, push to `main`, and publish the `v<version>` GitHub release with `zotero-tag-boolean-search.xpi` attached:

```powershell
git add manifest.json bootstrap.js update.json README.md
git commit -m "chore: release v1.2.0"
git push origin main
gh release create v1.2.0 .\zotero-tag-boolean-search.xpi --title "v1.2.0" --notes "Release notes"
```
