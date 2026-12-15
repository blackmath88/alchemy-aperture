# APERTURE

[The reservation ends, the observation stays](GENESIS.md) · how the question moved from a photograph to a telescope.

**Infrastructure for discovery.** A working Foldkit research workspace for expressing a scientific workflow, resolving its capabilities, preparing instrument bindings and archives, then inspecting what actually ran. Formerly **PARALLAX**; historical evidence retains that name.

APERTURE uses Effect 4.1.4, Foldkit 0.170.0 and Alchemy 2.0.0-beta.87. It prepares local filesystem resources through the real Alchemy engine and explicitly observes the official ASCOM OmniSim simulator. It never provisions a telescope or operates physical hardware.

## Run the workspace

Use Node 24.12 or later in the Node 24 LTS line and npm. Node 25 can execute the TypeScript scripts but is outside the locked Vitest engine range. Start from a clean checkout:

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run typecheck
npm test
npm run lint
npm run build
npm run dev
```

Open http://127.0.0.1:4320/. The UI and browser simulation work without the backend; actual research actions clearly report an unavailable local service. `npm run preview` serves the production build on the same port. No public hosting is configured.

`npm run test:browser` starts and stops its own strict-port production preview, checks the desktop/mobile UI and writes screenshots. It requires installed Google Chrome (or `BROWSER_CHANNEL=chromium` after `npx playwright install chromium`). Stop other previews first. `python3 scripts/audit-publication.py` verifies the selected publication tree and immutable evidence hashes.

For static hosting, run `npm run build` and serve the contents of `dist/` at
`/playgrounds/aperture/` with `index.html` as the directory entry. Use the trailing
slash. Select **Simulate a resource plan** and check the trace for “create storage”
and “attach binding.” Select **Institutional bench** to inspect the lease controls.
**Preview plan** explains that live actions require the local workbench. The hosted
exhibit sends no API requests. The HQ-format example is
[evidence/v1/aperture.fixture.json](evidence/v1/aperture.fixture.json), an illustrative
denial. The separately labelled historical receipt and SDK fixture are linked in
[specimen.json](specimen.json).

For actual local simulator observations, on **macOS ARM64**, use three terminals from this directory:

```sh
npm run simulator -- prepare
npm run simulator -- start
# Terminal 2
npm run api
# Terminal 3
npm run dev
```

Preparation downloads checksum-pinned official OmniSim 0.4.0 and .NET 8.0.34 archives. The launcher creates an owned ASCOM application-data symlink only when the path is absent, disables discovery and isolates the simulator with the macOS sandbox. It refuses foreign settings or an occupied simulator port. Stop with Ctrl+C; after stopping, `npm run simulator -- cleanup` removes only its owned symlink. Local archives remain. Other operating systems need independently verified simulator isolation; the UI and synthetic tests are portable.

Choose Kestrel-30 → Preview plan → Apply apparatus → Start observation. Apply never takes an exposure. The alternate profile adds an archive mirror without changing the scientific workflow. Pip-8 lacks V and must be refused. Institutional mode adds a 30-second local file-backed lease: a second independent client cannot acquire the reserved simulator; wrong-holder, expired and revoked requests are denied before exposure. This is not production identity or native Alchemy Domain hosting.

Ports: UI 4320, API 4319, simulator 32323; all loopback. Keep one owner per port. `.aperture-runtime` and `.aperture-scratch` are checkout-local and ignored. APERTURE does not migrate or take ownership of old PARALLAX state.

## Three scales

| Scale | What exists | Boundary |
|---|---|---|
| Personal | Typed Camera/Archive workflow, capability check, local or mirrored archive, actual Alchemy plans and simulator acquisition | Fictional rig; no physical control |
| Institutional | Independent-process contention, expiry/revocation guards, durable token-free receipts | Local Effect/file coordination; no scheduler, facility IAM or native Domain lease |
| Global | Observing proposals, allocation and remote networks as a vision | Not implemented; no remote observation requests |

The same scientific intent can require different apparatus and authority. Scaling is more than increasing the instrument count.

## Compare and reproduce

With the owned simulator/API running, `npm run verify:live` exercises capability refusal, missing/stale plan, create/no-op/drift, explicit capture, mirror consistency and uncertain-outcome interlock. It changes test-owned runtime state and writes a new `.aperture-runtime/live-verification.json`; use an isolated checkout, not a shared instrument session.

```sh
npm run cli -- release personal-backup
npm run cli -- plain personal-backup
npm run cli -- observe personal-backup
```

The plain Effect baseline uses the same low-level writes and observation workflow. Alchemy adds persisted lifecycle planning/reconciliation and drift explanation. A five-pair productivity/performance benchmark has **not** been completed; no overall advantage is claimed. Release preserves captured data while removing managed binding/ownership markers.

## SDK reproduction

```sh
npm run sdk:setup
npm ci --prefix experiments/alpaca-official-sdk --ignore-scripts --no-audit --no-fund
npm run sdk:test
```

This independently fetches the public Distilled compiler at `fc948a0d9cc4912e8b029ced81f0531e545dbccc`, generates all 264 operations from the official ASCOM specification twice and compares byte-for-byte with the checked-in generated module. Distilled core rc.20 and Effect 4.1.4 then exercise generated StartExposure against an in-memory transport: form encoding, HTTP-200 success and semantic error. No private sibling checkout or upstream monorepo installation is needed.

**The generated fixture is not the live client.** `experiments/aperture/alpaca.ts` remains the explicitly handwritten live OmniSim adapter. The earlier six-operation fictional model and compiler artifacts remain under `experiments/parallax/sdk` as immutable historical evidence; see [SDK boundaries](docs/SDK.md).

## Evidence and scientific limits

See [specimen manifest](specimen.json), [evidence schema](evidence/v1/schema.json), [handoff](docs/HANDOFF.md), [architecture and recovery](docs/ARCHITECTURE.md) and [publication audit](docs/PUBLICATION-AUDIT.md). Historical receipts describe earlier PARALLAX runs, not a fresh APERTURE simulator acceptance.

Simulator pixels verify acquisition and archiving, not stellar photometry. The separate deterministic SB-0001 curve uses a template fit and residual block bootstrap for illustrative uncertainty. No calibrated coverage study, barycentric conversion, BJD_TDB claim, period-change inference, FITS pipeline or Astropy replacement is provided.

**SYNTHETIC — not for AAVSO/O-C submission.**
