# APERTURE V2 Stack Audit

This audit records every Effect, Foldkit, native Alchemy, and Distilled pattern adopted in APERTURE V2, each remaining plain adapter and why it remains plain, and the automated proofs verified in this repository.

## Pinned Dependencies

- `effect@4.1.4`
- `foldkit@0.170.0`, `@foldkit/ui@0.170.0`, `@foldkit/vite-plugin@0.29.0`, `@foldkit/oxlint-plugin@0.15.4`
- `alchemy@2.0.0-beta.87`
- `@distilled.cloud/core@1.0.0-rc.20` (pinned in root `devDependencies` to match `experiments/alpaca-official-sdk/package.json` with zero transitive dependencies)
- `simple-statistics@7.8.8`

All 26 historical PARALLAX and official SDK probe files tracked in `docs/extraction.json` remain untouched byte-for-byte (`python3 scripts/audit-publication.py` verifies every SHA-256 hash).

## Adopted Stack Patterns

### Effect (`4.1.4`)

- **Typed services (`Context.Service`) & composable `Layer`s**:
  - `experiments/aperture/model.ts`: `Camera` (`aperture/Camera`) and `Archive` (`aperture/Archive`).
  - `experiments/aperture/alpaca-sdk.ts`: `AlpacaEndpoint` (`aperture/AlpacaEndpoint`) and `AlpacaHttpTransport` (`aperture/AlpacaHttpTransport`), composed with `Layer.mergeAll` and swapped in tests without editing `scienceWorkflow`.
  - `experiments/aperture/workflow.ts`: `scienceWorkflow` consumes only `Camera` and `Archive` with **0 workflow changes** across personal, mirrored backup, institutional lease, Alchemy, manual Effect, and both Alpaca adapters.
- **Schema boundaries**:
  - `experiments/aperture/model.ts`: `Profile`, `EngineMode`, `SdkAdapter`, `Action`, `Binding` (loopback URL pattern check), `StackOutputs`.
  - `src/aperture/model.ts`: `WireResponse`, `Snapshot`, `Observation`, `Analysis`, `LeaseStatus`, `ComparisonSummary`, `Model`.
- **Typed errors (`Schema.TaggedError`)**:
  - `experiments/aperture/model.ts`: `LabError`.
  - `experiments/aperture/alpaca-sdk.ts`: `AlpacaError` (HTTP-200 semantic `ErrorNumber !== 0`) and `AlpacaTransportError` (HTTP status, redirect refusal, unreadable JSON, non-loopback rejection).
- **Scoped lifetimes, bounded polling, and `TestClock` proofs**:
  - `experiments/aperture/infra.ts`: `Effect.scoped` around native Alchemy stack evaluation/plan/apply.
  - `experiments/aperture/lease.ts`: `Effect.acquireUseRelease` for atomic directory lock acquisition/release and Effect `Clock.currentTimeMillis` for deterministic lease expiry.
  - `experiments/aperture/alpaca-sdk.ts`: `pollBounded` using `Effect.sleep('100 millis')`.
  - `experiments/aperture/alpaca-sdk.test.ts` and `experiments/aperture/lifecycle.test.ts`: deterministic `TestClock.layer()` + `TestClock.adjust(...)` proofs for bounded readiness/timeout polling and 30-second institutional lease expiry with zero wall-clock sleeps.

### Foldkit (`0.170.0`)

- **Clean module seams & pure runtime separation**:
  - `src/aperture/model.ts`: Schema-backed `Model`, `defineTaggedUnion` `ViewMode` (`ObservingWorkspace | InfrastructureResearch`) and `RequestPhase` (`Idle | Working | Failed`), `Option` fields prefixed `maybe*`, browser-safe deterministic synthetic SB-0001 preview.
  - `src/aperture/message.ts`: `defineMessageUnion` with verb-first past-tense facts (`SelectedViewMode`, `SelectedProfile`, `SelectedEngine`, `SelectedAdapter`, `SelectedGraphNode`, `ClickedAction`, `SucceededRequest`, `FailedRequest`, `TickedLeaseClock`, `ClickedSimulation`, `ClickedSyntheticPreview`); zero `NoOp`.
  - `src/aperture/update.ts`: pure `update` using `Message.match<Update.Return<Model, Message>>` and `modifyFields`; side effects confined to `Command.define('Request', ...)` with total error catching and static-exhibit offline gating.
  - `src/aperture/subscriptions.ts`: keyed `Subscription.make` (`leaseCountdown`) emitting `Message.TickedLeaseClock()` every second only while `model.leaseRemainingSeconds > 0`.
  - `src/aperture/graph.ts`: pure state-projection `apparatusStateOf(model)` driving both the compact horizontal topology strip (`apparatusCompactStripView`) in `Observing Workspace` and the full interactive native SVG **Apparatus & Resource Graph Diagram** with resolved-`Outputs` node inspector (`apparatusGraphView`) in `Infrastructure & Research`.
  - `src/aperture/view.ts`: `HtmlBuilder<Message>` views threading `h`, using `h.empty`, `Array.match`, `Option.match`, `RequestPhase.match`, `ViewMode.match`, keyed lists, and a dark optical-observatory instrumentation palette (`src/aperture/styles.css`) using pure sans-serif and tabular monospace with zero serif fonts.
  - `src/aperture/entry.ts`: strictly `Runtime.makeApplication` + `Runtime.run` (kept out of `main.ts` so Vitest Story and Scene tests run without booting a browser runtime).
- **Automated Story + Scene tests**:
  - `src/aperture/story.test.ts` (13 Story tests): view mode switching without state loss, request lifecycle, duplicate/stale request guards, engine/adapter switching, lease countdown ticks, drift/release graph projections, malformed wire schema refusal, and offline nested exhibit protection.
  - `src/aperture/scene.test.ts` (3 Scene tests): accessible Observing Workspace and Infrastructure & Research flows through `foldkit/scene`, Pip-8 preflight refusal, synthetic curve preview, `Command.resolveAll`, and `Subscription.emit`.

### Native Alchemy (`2.0.0-beta.87`)

- `experiments/aperture/infra.ts`:
  - Uses real `alchemy/Stack`, `alchemy/Resource` (`Aperture.LocalRecord`), `alchemy/Provider`, `alchemy/Plan` (`Plan.make`), `alchemy/Apply` (`Apply.apply`), `alchemy/State` (`localState()`), `alchemy/Events` (`onEvent`), and `alchemy/Artifacts` (`provideFreshArtifactStore`).
  - Reads both `plan.resources` and `plan.deletions` so `release` plans display exact `delete` actions.
  - Captures actual resolved Alchemy `Outputs` returned by `Apply.apply(plan)`, persists them to `<profile>/outputs.json`, and consumes them in `experiments/aperture/workflow.ts` during observation.
  - Exposes full lifecycle: `plan` (preview), `apply` (create, second apply no-op, profile switch), `introduceDrift` (test-owned drift detected as `update` and repaired on re-apply), `introduceMiswire` (negative control refusing observation before `StartExposure`), and `release` (removes managed `InstrumentBinding` and `.aperture-owned.json` markers while retaining captured observation archives).
  - Preserves `preparePlainEffect` as the side-by-side **Manual Effect** baseline on the exact same study and topology.

### Distilled (`@distilled.cloud/core@1.0.0-rc.20`)

- `experiments/aperture/alpaca-sdk.ts`:
  - Implements `AlpacaLiveProtocol: Layer.Layer<API.Protocol>` using `@distilled.cloud/core/api`, `@distilled.cloud/core/annotations` (`getAnn`, `getProps`), and `@distilled.cloud/core/trait` (`httpSymbol`, `labelSymbol`, `querySymbol`).
  - Executes the unmodified official-spec-generated operations from `experiments/alpaca-official-sdk/generated/alpaca.ts` via `bindLiveOperation` (`API.make` with `retry: undefined`).
  - Handles multi-label URI substitution (`/{device_type}/{device_number}/connected`), GET query parameters (`ClientID`, `ClientTransactionID`), PUT `application/x-www-form-urlencoded` body encoding, HTTP-200 semantic Alpaca errors (`ErrorNumber !== 0` → typed `AlpacaError`), non-loopback endpoint refusal, and **zero automatic retry** on `putCameraDeviceNumberStartexposure`.
  - Retains `experiments/aperture/alpaca.ts` as an explicitly labelled fallback (`handwritten-alpaca`).

## Remaining Plain Adapters and Rationale

| File | Adapter | Why it remains plain |
|---|---|---|
| `experiments/aperture/alpaca-sdk.ts` (`AlpacaHttpTransportLive`) | `fetch` with `redirect: 'error'` and `AbortSignal.timeout(10_000)` | Minimal loopback HTTP leaf wrapped behind `AlpacaHttpTransport` Effect service so tests can swap transports cleanly without pulling extra HTTP client layers. |
| `experiments/aperture/generated-alpaca-bridge.mjs` + `.d.mts` | Thin ESM re-export + strict `.d.mts` signatures | Imports the unmodified immutable historical `experiments/alpaca-official-sdk/generated/alpaca.ts` at runtime without tripping root `tsc --noEmit` (`exactOptionalPropertyTypes: true`) on historical probe files that must remain byte-for-byte intact. |
| `experiments/aperture/server.ts` | `node:http` loopback API server | Small, zero-dependency loopback JSON bridge validating `Host`/`Origin` allowlists for configured `APERTURE_UI_PORT` / `APERTURE_API_PORT` and delegating all business logic to Effect programs. |
| `experiments/aperture/loopback-alpaca-server.ts` | `node:http` loopback ASCOM Alpaca v1 test server | Test-only real HTTP loopback simulator validating form-encoded PUTs, query params, exposure counts, and injected HTTP-200 semantic errors. |
| `experiments/aperture/lease.ts` (`lock` / `write` / `receipt`) | POSIX `fs.mkdir` atomic lock & atomic `.tmp` rename | Cross-process mutual exclusion on local filesystems without external daemons; explicitly labelled `local-file-lease`, not native Alchemy Domain. |
| `scripts/aperture-simulator.ts` | `node:child_process` + macOS `/usr/bin/sandbox-exec` | OS-level binary checksum verification and Seatbelt network/filesystem sandboxing for official .NET 8 / OmniSim 0.4.0 binaries. |

## Verified Proof & Known Host Boundary

- **Automated tests**:
  - `src/aperture/story.test.ts` (13 tests) + `src/aperture/scene.test.ts` (3 tests)
  - `experiments/aperture/core.test.ts` (9 tests) + `experiments/aperture/alpaca-sdk.test.ts` (6 tests) + `experiments/aperture/lifecycle.test.ts` (3 tests) + `experiments/aperture/lease.test.ts` (3 tests)
- **Paired five-axis V2 evidence**: `evidence/v2/aperture-v2-comparison.json` and `evidence/v2/sdk-live-receipt.json` (generated by `npm run evidence:v2`).
- **Browser check**: `npm run test:browser` verified 1440×900 desktop and 390×844 mobile production previews across both workspace views with zero serif fonts, zero horizontal overflow, zero page errors, and zero off-origin requests (`evidence/aperture/browser.json`, `desktop.png`, `mobile.png`).
- **Official OmniSim macOS/.NET 8 boundary**: Setting `HOME` to `.aperture-scratch/omnisim-home` isolated ASP.NET Core DataProtection keys, but `.NET 8` `Environment.GetFolderPath(SpecialFolder.ApplicationData)` on macOS still resolves the real user `~/Library/Application Support` directory regardless of `HOME` or `XDG_CONFIG_HOME`. Because an existing foreign symlink occupies `~/Library/Application Support/ascom` on the test host, `scripts/aperture-simulator.ts` safely refuses to overwrite or read it, and live wire verification was executed against `experiments/aperture/loopback-alpaca-server.ts` instead.
