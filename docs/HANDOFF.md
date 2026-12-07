# APERTURE extraction handoff

## Implemented

Standalone publication candidate at version 0.1.0, formerly PARALLAX. Extracted from source revision `6b5d947ba49999027ab990ef7bc0fac444c6be5c`, with product checkpoint `bd17a44b57baa2eec8c97b375b07353b47755725`. The source checkout was read-only and remained clean. No private Git history was copied, no source commit was rewritten, no public push or deployment occurred.

Active UI, API routes, CLI messages, Alchemy resource/service identifiers, ownership markers, session-storage keys and scratch/runtime directories now use APERTURE. The tagline is “Infrastructure for discovery”; an original optical aperture SVG replaces the prior crosshair. Existing layout, palette, typography and Foldkit interactions remain intact. Runtime state is intentionally fresh rather than migrated from PARALLAX.

Retained scientific workflow, capability rejection, handwritten official OmniSim client, real Alchemy lifecycle/local state, local/mirror archive, independent-process institutional file leases, expiry/revocation at dispatch, uncertainty latch and receipts, synthetic analysis and ordinary Effect comparison. Personal/institution/global scales retain their implementation/vision labels. The official SDK probe and historical six-operation compiler specimen remain separate from the live client.

Root package and lockfile include only the standalone UI/backend tooling, preserving resolved source versions and pinning all direct dependencies. Cloud provider wrappers, deployment scripts, unrelated Lab/gallery source and private narrative documents were omitted. Added Playwright 1.56.1 solely for reproducible local browser validation. Application versions remain Effect 4.1.4, Foldkit 0.170.0, Alchemy 2.0.0-beta.87, simple-statistics 7.8.8, Vite 8.3.8 and Vitest 5.1.1.

## Verified on 2026-12-07

- Fresh root `npm ci --ignore-scripts --no-audit --no-fund`; `npm ls --depth=0` resolved the pinned dependency tree.
- `npm run typecheck`, `npm test` (6 UI + 12 backend tests), `npm run lint`, `npm run build` passed. Backend tests include independent Node process contention, wrong-holder/revocation/expiry/personal-bypass denial and transport-fixture dispatch guards. UI tests cover request lifecycle, duplicate work, stale responses and malformed data.
- `npm run sdk:setup` fetched the public Distilled compiler at `fc948a0d9cc4912e8b029ced81f0531e545dbccc` into a fresh ignored checkout. The separate SDK `npm ci` and `npm run sdk:test` passed: 264 operations generated twice, exact checked-in bytes/hash, generated StartExposure form serialization and HTTP-200 success/semantic-error fixture outcomes. No private sibling checkout was used. This is in-memory transport evidence, not a live generated client.
- The historical six-operation generator also ran against that compiler, reproducing both checked-in outputs without byte changes.
- `npm run test:browser` passed against a run-owned strict-port production preview using Google Chrome 158.0.8127.108. Desktop 1440px and mobile 390px screenshots were visually inspected. Identity/logo, simulation, institutional controls, backend-unavailable failure/recovery, reload, keyboard focus, no horizontal overflow, no page errors and no off-origin requests passed. The preview/browser were stopped.
- `python3 scripts/audit-publication.py` passed: all 26 retained historical files match their source hashes, evidence fixtures satisfy the retained schema's required fields, no flagged local paths/credential patterns/private dependencies. Selected text, local imports, lockfiles, third-party notices and PNGs were inspected. See PUBLICATION-AUDIT.md for scope.

The local verification runtime was Node 25.8.2/npm 11.11.1. Commands passed, but Vitest's supported engine range excludes Node 25. The package requires Node 24.12+ in the 24 line or Node 26+; a supported-Node rerun remains a useful release check rather than a claimed result.

## Evidence boundaries and remaining decisions

No fresh APERTURE OmniSim acquisition was performed: the existing ASCOM application-data symlink belongs to another checkout. The launcher must refuse it; this extraction did not replace or clean up another instance's state. The retained historical institutional receipt records a real official simulator observation, wrong-holder refusal and revoked refusal under PARALLAX. It is not relabelled as a new run. A fresh isolated simulator acceptance remains outstanding.

The file-based lease is not native Alchemy Domain hosting or production IAM. Global scheduling, a three-instrument pool, calibrated uncertainty coverage and the five-pair comparative advantage benchmark remain unimplemented. Simulator science is synthetic and not for AAVSO/O-C submission. No physical hardware or external observation service was contacted.

The root source did not specify a project-wide license. Required third-party notices are retained; the publication owner must choose a license before claiming open-source licensing. Parent publication/visual review remains pending. Build artifacts and dependency/simulator/compiler caches are reproducible and excluded from the publication tree; specimen.json describes their paths and commands.

## Parent verification

Independent selected-tree installs, typecheck, all exported tests and production build passed on Node 26.14.0. FRAME: seven tests. APERTURE: eighteen tests plus lint. No fresh hardware or OmniSim acquisition is claimed. Publication contains selected files and fresh history only; no project-wide open-source license is granted. Third-party notices retain their original terms.

Dependency audit at migration: happy-dom high; oxfmt/tinypool critical (development dependencies). Versions retained for reproducibility; do not process untrusted HTML or worker options with this tooling.

## Independent review of the published baseline and nested-hosting candidate

Reviewed published revision `e66253f97a340f43e58ba1454cf8f54935a6e55c` from a fresh selected-tree export. On Node 24.16.0 and npm 11.11.1, the root locked install, typecheck, 6 UI and 12 backend tests, lint and production build passed. The separately locked SDK replay generated all 264 operations twice at the recorded hash and exercised both HTTP-200 fixture outcomes. The earlier six-operation artifacts regenerated with their recorded hashes. The audit verified 26 immutable historical files and both HQ-format evidence examples.

The baseline produced relative HTML assets, while its rendered wordmark requested the root SVG and live buttons targeted the containing site's API path. The candidate resolves the wordmark relative to the exhibit and gates live requests to the root of the documented local Vite origin. Three command tests cover public and loopback nested hosts and the local API path. Typecheck, 9 UI and 12 backend tests, lint, build and publication audit passed. Static artifact inspection resolved the icon, bundle and stylesheet under `/playgrounds/aperture/`. Raw transcripts from optional future simulator runs go under ignored `.aperture-runtime/`. The publication audit skips checkout metadata and continues to flag nested history or symlinks.

Artifact entry is `dist/index.html` from `npm run build`. Publish the bytes under the slash-terminated `/playgrounds/aperture/` path. The previous browser screenshots and live PARALLAX receipt retain their original provenance. Independent browser acceptance and a fresh live simulator acquisition were outside this review. No push or deployment occurred.

## APERTURE V2 Playground upgrade (2026-12-07)

### Implemented
- **Distilled live HTTP Alpaca protocol (`experiments/aperture/alpaca-sdk.ts`)**: Pinned `@distilled.cloud/core@1.0.0-rc.20` in root `devDependencies` (zero extra transitive dependencies) and implemented a general Effect-native Distilled `Protocol` Layer (`AlpacaLiveProtocol`) executing the unmodified generated operations from `experiments/alpaca-official-sdk/generated/alpaca.ts` via `experiments/aperture/generated-alpaca-bridge.mjs` + `.d.mts`. Supports multi-label URI substitution, GET query params, PUT `application/x-www-form-urlencoded` bodies, loopback-only enforcement, HTTP-200 semantic `AlpacaError` decoding, Effect `TestClock`-tested bounded polling, and zero blind retry on `putCameraDeviceNumberStartexposure`. Retained `experiments/aperture/alpaca.ts` as explicitly labelled `handwritten-alpaca` fallback.
- **Native Alchemy lifecycle, resolved `Outputs`, and Manual Effect comparison (`experiments/aperture/infra.ts`, `workflow.ts`, `server.ts`, `cli.ts`, `lease.ts`)**: Captured actual resolved Alchemy `Outputs` from `Apply.apply(plan)` and consumed them at runtime; included `plan.deletions` in plan results; added interactive and tested `drift` injection, drift detection/repair, `miswire` negative control (refused before exposure), archive-retaining `release`, token-free `leaseStatus`, Effect `Clock`-backed lease store for `TestClock` expiry proofs, and side-by-side Manual Effect comparison.
- **Configurable loopback ports (`experiments/aperture/config.ts`, `vite.config.ts`, `server.ts`, `scripts/aperture-simulator.ts`)**: Honored `APERTURE_UI_PORT` (default `4320`), `APERTURE_API_PORT` (default `4319`), and `APERTURE_SIM_PORT` (default `32323`) across Vite dev/preview proxy, API Host/Origin allowlist, and simulator launcher.
- **Foldkit V2 workspace (`src/aperture/model.ts`, `message.ts`, `graph.ts`, `subscriptions.ts`, `update.ts`, `view.ts`, `main.ts`, `entry.ts`, `styles.css`)**: Split pure definitions cleanly from `entry.ts`; added `RequestPhase` tagged union, keyed `Subscription.make` institutional lease countdown, pure `apparatusStateOf(model)` driving an interactive native SVG Apparatus & Resource Graph Diagram, engine/adapter selectors, five-axis comparison matrix, and browser-safe offline synthetic SB-0001 curve preview while keeping `/playgrounds/aperture/` 100% offline with zero API calls.
- **Paired five-axis V2 evidence & stack audit**: Generated `evidence/v2/aperture-v2-comparison.json`, `evidence/v2/sdk-live-receipt.json` (`npm run evidence:v2`), and wrote `docs/STACK-AUDIT.md`.

### Official OmniSim isolation finding
- Downloaded and checksum-verified official OmniSim `0.4.0` and `.NET 8.0.34` locally via `npm run simulator -- prepare`.
- Tested isolating both `HOME` (`.aperture-scratch/omnisim-home`) and `XDG_CONFIG_HOME` with distinct sentinel filter names and `UniqueID`s. `.NET 8` respected `HOME` for ASP.NET Core DataProtection keys, **but** `.NET 8` `Environment.GetFolderPath(SpecialFolder.ApplicationData)` on macOS still resolved the real user `~/Library/Application Support` directory regardless of `HOME` or `XDG_CONFIG_HOME`.
- Because a foreign symlink already occupies `~/Library/Application Support/ascom` on this host, `scripts/aperture-simulator.ts` continues to refuse replacing or reading it, while keeping `HOME` isolated for DataProtection keys and supporting `APERTURE_SIM_PORT`. Live wire proof of the generated Distilled SDK was therefore verified against the real loopback HTTP ASCOM Alpaca v1 server (`experiments/aperture/loopback-alpaca-server.ts`) and recorded with explicit provenance in `evidence/v2/`.

### Verified on 2026-12-07
- `npm ci --ignore-scripts --no-audit --no-fund`, `npm run typecheck`, `npm run lint` (0 warnings, 0 errors), `npm test` (15 UI Story/Scene tests + 21 backend tests including loopback HTTP Distilled SDK, Effect `TestClock` polling & lease expiry, full Alchemy lifecycle, and multi-process lease contention), `npm run build`, `npm run test:browser` (Chrome 158 desktop 1440px + mobile 390px, zero overflow/errors/off-origin calls), and `python3 scripts/audit-publication.py` (all 26 immutable historical files verified, 0 findings).

## APERTURE V2 Scientific Research Workspace redesign (2026-12-07)

### Implemented
- **Research-first workspace architecture (`src/aperture/model.ts`, `message.ts`, `update.ts`, `view.ts`, `graph.ts`, `styles.css`)**: Added Foldkit `ViewMode` union (`ObservingWorkspace` default, `InfrastructureResearch` secondary view) and `SelectedViewMode` message preserving live apparatus state across view switches.
  - **Observing Workspace (default)**: Compact instrument top bar (`APERTURE`, `SB-0001 · Eclipsing Binary Timing`, `Synthetic Study`, workspace switcher), study question + three-slot live protocol preflight strip (`Instrument`, `Filter`, `Archive`, with immediate crimson `Missing V filter · Blocked` state on `Pip-8`), 2-column scientific console (segmented apparatus selector, inline institutional lease strip with live tabular-nums countdown, 1/2/3 observing run bar, live status/delta strip, exposure receipt, and inline SB-0001 synthetic light curve & timing residual plot), and compact horizontal apparatus topology strip.
  - **Infrastructure & Research (secondary view)**: Composition engine & Alpaca transport adapter selectors, full interactive SVG topology graph paired with live resolved-`Outputs` node inspector, lifecycle & negative controls (`drift`, `miswire`, `release`, `compare`, `state`, `reset`), paired five-axis comparison matrix, execution notebook, offline browser simulation, and future scales.
- **Visual instrumentation system**: Deep obsidian `#0A0E12`, instrument panel `#11161C`, crisp hairline rules `#1E2730`, cool white `#EFF3F5`, muted slate `#8C9AA6`, optical teal `#4ECDC4`, restrained amber `#E6B35A`, and crimson `#E5534B`. Zero serif fonts anywhere in `src/aperture/`, zero uppercase eyebrow kickers, zero left-side accent stripes, and tabular monospace for metrics and countdowns.
- **Offline safety & browser verification**: Static `/playgrounds/aperture/` offline `Request` command guard remains untouched. Updated `src/aperture/story.test.ts` (13 tests), `src/aperture/scene.test.ts` (3 tests), and `scripts/browser-check.mjs` (`1440×900` desktop and `390×844` mobile screenshots and computed-font zero-serif check).


