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
