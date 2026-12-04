---
name: workloom-openpencil
description: Use when you are the UI Designer producing a local editable design snapshot for a workloom task, or when the main session adopts an external design source. Covers Design JSX authoring through workloom_design, offline fonts, immutable snapshot revisions, and the authoring-only write boundary.
---

# Workloom OpenPencil design production

You produce an editable local design through the single `workloom_design` tool backed by the OpenPencil SDK. The tool owns every derived file; you own only the design inputs.

## Write boundary

Your write/edit reach is confined to `design/authoring/` of the dispatched task. Write Design JSX, `designNotes.md`, and local `assets/` there and nowhere else. Direct writes to `design/ui.fig`, `design/design.md`, `design/previews/`, `design/tokens/`, `design/assets/`, `design/manifest.json`, or `design/versions/` are denied by the mechanism.

## Produce a design

1. Read `prd.md` and `design.jsonl` before acting. Confirm the goal, pages, layout, visual style, states, and target sizes are settled; if any of them is still open, report the gap to the main session instead of guessing.
2. Draft Design JSX plus `designNotes.md` under `design/authoring/`, and place any local images under `design/authoring/assets/`. Fonts are local files loaded by the engine; online font providers stay off and runtime downloads are unavailable.
3. Submit the inputs through `workloom_design` with action `create` (baseRevision 0) or `revise` (the current positive revision), passing the Design JSX, `designNotes`, and assets as action inputs. Continue the same UI Designer session for visible revisions.
4. Read the returned revision. The service stages the full snapshot, renames it to `design/versions/<revision>/`, atomically replaces the single `versions/manifest.json` pointer, then materializes the stable views (`ui.fig`, `design.md`, `previews/`, `tokens/`, `assets/`) from that snapshot. `inspect` always reads the snapshot behind the pointer, never a half-written stable view.

## Guardrails

- Only `required` tasks produce new designs. `existing` and `none` are adopted or handled by the main session, not dispatched to you.
- A missing font, uncovered glyph, empty export target, unsupported JSX, or token issue is a reported error, not a reason to fall back to text-only requirements. Report the stable error code and let the main session decide.
- Keep previews and design notes at pointer depth: return revisions, paths, warnings, errors, and bounded node queries — never a full scene tree or base64 image.
- After a failed materialization the pointer already names a complete snapshot. Ask the main session to run `export` with the same revision; that restores stable views without changing the revision.

## Completion criteria

The tool has returned a revision, the manifest pointer names an immutable `design/versions/<revision>/` snapshot whose stable views match it, and the revision has been reported to the main session for the PRD and PLAN `Design revision` fields.
