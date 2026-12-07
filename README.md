# APERTURE

**Infrastructure for discovery.** A Foldkit research workspace (V2) for expressing a scientific workflow (`SB-0001`), resolving its capabilities, composing instrument bindings and archives via native Alchemy or manual Effect, driving the official ASCOM Alpaca specification through a live Effect-native Distilled HTTP protocol, and inspecting what actually ran. Formerly **PARALLAX**; historical evidence retains that name byte-for-byte.

APERTURE V2 uses Effect 4.1.4, Foldkit 0.170.0, Alchemy 2.0.0-beta.87, and Distilled core 1.0.0-rc.20. It prepares local filesystem resources and resolved `Outputs` through the real Alchemy engine and explicitly observes a loopback ASCOM Alpaca v1 simulator. It never provisions a telescope or operates physical hardware.

## Run the workspace

Use Node 24.12 or later in the Node 24 LTS line (or Node 26+) and npm. Start from a clean checkout:

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run typecheck
npm test
npm run lint
npm run build
npm run dev
```

Open `http://127.0.0.1:4320/`. The UI, interactive SVG apparatus & resource graph, five-axis comparison matrix, browser resource-plan simulation, and deterministic synthetic SB-0001 eclipse curve work completely offline without the backend; live research actions clearly report an unavailable local service. `npm run preview` serves the production build on the same port.

### Configurable loopback ports & coordinated start/stop

Defaults are UI `4320`, API `4319`, simulator `32323` (all loopback `127.0.0.1` only). Override any port cleanly with environment variables across all processes:

```sh
# Terminal 1 — official OmniSim (macOS ARM64, when ~/Library/Application Support/ascom is absent or APERTURE-owned)
APERTURE_SIM_PORT=32323 npm run simulator -- prepare
APERTURE_SIM_PORT=32323 npm run simulator -- start

# Terminal 2 — loopback API server (honors UI/API/SIM ports in allowlist & simulator endpoint)
APERTURE_UI_PORT=4320 APERTURE_API_PORT=4319 APERTURE_SIM_PORT=32323 npm run api

# Terminal 3 — Foldkit UI (Vite dev or preview; proxies /api/aperture to APERTURE_API_PORT)
APERTURE_UI_PORT=4320 APERTURE_API_PORT=4319 npm run dev
```

Stop order: press `Ctrl+C` in Terminal 3 (UI), Terminal 2 (API), then Terminal 1 (simulator). If you started OmniSim and want to remove only APERTURE's owned app-data symlink (never touching foreign paths), run `npm run simulator -- cleanup`.

### Static nested exhibit (`/playgrounds/aperture/`)

Run `npm run build` and serve `dist/` at `/playgrounds/aperture/` with `index.html` as the directory entry (use the trailing slash). The nested exhibit stays **100% offline** with zero API calls or `sessionStorage` access while allowing visitors to switch profiles, composition engines, and Alpaca adapters, inspect the interactive SVG apparatus graph, run **Simulate a resource plan**, toggle **Inspect synthetic SB-0001 curve**, and explore institutional lease controls.

## Native Alchemy lifecycle & Manual Effect comparison

Choose **Kestrel-30** → **1 Preview plan** → **2 Apply apparatus** → **3 Start observation**. Apply never takes an exposure and records resolved Alchemy `Outputs` consumed at observation time.

- **Kestrel-30 / alternate (`personal-backup`)**: adds `Archive2` mirror with **0** changes to `scienceWorkflow`.
- **Pip-8 (`blocked`)**: lacks the required `V` filter and is refused before planning or device dispatch.
- **Institutional bench (`institution`)**: enforces a 30-second local file-backed lease with live Foldkit `Subscription` countdown, holder/revocation/expiry checks right before `StartExposure`, and token-free durable receipts (local Effect file coordinator, not native Alchemy Domain hosting or facility IAM).
- **Lifecycle controls**: **Inject drift** (test-owned drift detected as `update` on next plan and repaired on apply), **Miswire binding** (negative control refusing observation before exposure), **Release stack** (removes managed `InstrumentBinding` and `.aperture-owned.json` markers while retaining captured observation archives), and **Compare engines** (side-by-side native Alchemy vs Manual Effect baseline).

Reproduce the paired five-axis V2 evidence receipts (`volume`, `substitution`, `structural-capability`, `lifecycle`, `authority`) against the real loopback HTTP Alpaca test server:

```sh
npm run evidence:v2
```

This writes sanitized receipts to [evidence/v2/aperture-v2-comparison.json](evidence/v2/aperture-v2-comparison.json) and [evidence/v2/sdk-live-receipt.json](evidence/v2/sdk-live-receipt.json).

## Generated Distilled Alpaca SDK & OmniSim sandbox boundary

`experiments/aperture/alpaca-sdk.ts` implements an Effect-native Distilled `Protocol` Layer (`AlpacaLiveProtocol`) that executes the unmodified official-spec-generated operations in `experiments/alpaca-official-sdk/generated/alpaca.ts` over real loopback HTTP:

- Reads Distilled `Http`, `Label`, and `Query` traits directly from the generated operation ASTs.
- Encodes GET query parameters and PUT `application/x-www-form-urlencoded` bodies.
- Maps HTTP-200 semantic Alpaca errors (`ErrorNumber !== 0`) into typed `AlpacaError` failures.
- Bounds filter/readiness polling (proven with Effect `TestClock`) and enforces **zero automatic retry** on `putCameraDeviceNumberStartexposure`.
- Retains `experiments/aperture/alpaca.ts` as an explicitly labelled fallback (`handwritten-alpaca`).

To independently verify historical byte-for-byte codegen reproduction of all 264 operations:

```sh
npm run sdk:setup
npm ci --prefix experiments/alpaca-official-sdk --ignore-scripts --no-audit --no-fund
npm run sdk:test
```

**macOS / .NET 8 OmniSim isolation note**: `scripts/aperture-simulator.ts` isolates `HOME` to `.aperture-scratch/omnisim-home` (keeping ASP.NET Core DataProtection keys inside scratch) and supports `APERTURE_SIM_PORT`. However, on macOS `.NET 8` `Environment.GetFolderPath(SpecialFolder.ApplicationData)` resolves the real user `~/Library/Application Support` directory regardless of `HOME` or `XDG_CONFIG_HOME`. The launcher therefore refuses to overwrite, delete, or read any foreign `~/Library/Application Support/ascom` path.

## Verification & evidence

```sh
npm run typecheck
npm test
npm run lint
npm run build
npm run test:browser
python3 scripts/audit-publication.py
```

See [stack audit](docs/STACK-AUDIT.md), [specimen manifest](specimen.json), [evidence schema](evidence/v1/schema.json), [architecture and recovery](docs/ARCHITECTURE.md), [SDK boundaries](docs/SDK.md), and [handoff](docs/HANDOFF.md).

Simulator pixels verify acquisition and archiving, not stellar photometry. The separate deterministic SB-0001 curve uses a template fit and residual block bootstrap for illustrative uncertainty.

**SYNTHETIC — not for AAVSO/O-C submission.**
