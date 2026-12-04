# Fixed design fixture

This directory holds the offline fixture used by `test/design-openpencil.test.ts` and by the design service tests. The assets are committed so CI never needs fontTools, a design desktop app, a CLI, or a network connection.

## Font and license

- `WF-Fixture-Sans.ttf` is a 19,284-byte subset of **LXGW WenKai Regular**, distributed under the SIL Open Font License 1.1. Its retained-name family was changed to `WF Fixture Sans` (PostScript `WFFixtureSans-Regular`) before subsetting, so the reserved `LXGW` name is not carried into this repository.
- `WF-Fixture-Sans-OFL.txt` contains the original copyright lines, the modification note, and the full OFL 1.1 text.
- `fixture-chars.txt` lists the 67 covered characters. Text outside that set is a deliberate negative sample: `缺字探测` is reported as missing `cjk-sc` by `missingGraphFontScripts`, while `中文标题 English` is covered.
- `fixture-verify.mjs` and `fixture-negative-check.mjs` are the research scripts that produced these facts; they are kept as reproducible references.

## Offline and version constraints

- The dependency is pinned to `@open-pencil/core@0.17.0` with the public registry `https://registry.npmjs.org/`. The internal mirror lacks the transitive `whaticon` package.
- Online font providers stay off. The font bytes are loaded through the host font loader; glyph coverage is checked with `collectGraphFontRequirements` plus the default `missingGraphFontScripts`. The strict `treatUnknownCoverageAsMissing` option is not used.
- Node 22 reproduction:

```bash
cd packages/core
node --test test/design-openpencil.test.ts
mise exec node@22 -- node --test test/design-openpencil.test.ts
```

## What the tests assert

`.fig` bytes contain random node ids and timestamps, so byte-for-byte comparison is never asserted. Tests assert graph structure (pages, `COMPONENT`/`INSTANCE` types and `componentId`, empty-state nodes), PNG magic bytes and non-empty size, design-token files, zero network requests, and PATH without `openpencil`.

## Manual evidence still owed

- **AC4 (desktop editing):** after the main session adopts a design, open `ui.fig` in the OpenPencil desktop app, edit a text layer, save, and record the edited screenshot plus the SDK read-back result. This step is manual and is not marked passed by the machine tests.
- **AC11 (archived design):** after archiving, open the archived `design/ui.fig` in the desktop app and record that the file opens and the manifest references resolve. This is likewise manual evidence, not a machine assertion.
