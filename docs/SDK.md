# Generated SDK evidence

## Historical probe (retained byte-for-byte)

The independently locked `experiments/alpaca-official-sdk` probe uses Distilled core `1.0.0-rc.20`, Effect `4.1.4`, and yaml `2.9.1`. All files under `experiments/alpaca-official-sdk/` and `experiments/parallax/sdk/` are immutable historical artifacts verified by `python3 scripts/audit-publication.py`.

Running the three root SDK commands (`npm run sdk:setup`, `npm ci --prefix experiments/alpaca-official-sdk --ignore-scripts`, `npm run sdk:test`) fetches public compiler source at `fc948a0d9cc4912e8b029ced81f0531e545dbccc`, generates all 264 official ASCOM operations twice, asserts exact SHA-256 `67b50aec75b8e28c34a8bcd2ce68b07a1d5569ddd38a20294508f98c5347ef06` against `experiments/alpaca-official-sdk/generated/alpaca.ts`, and runs the historical in-memory `StartExposure` fixture in `experiments/alpaca-official-sdk/protocol.ts`.

## V2 live Effect-native Distilled HTTP protocol (`experiments/aperture/alpaca-sdk.ts`)

APERTURE V2 closes the transport gap without editing a single byte of `experiments/alpaca-official-sdk/generated/alpaca.ts` or `protocol.ts`:

- Root `package.json` pins `@distilled.cloud/core@1.0.0-rc.20` (matching the probe lockfile with zero transitive dependencies).
- `experiments/aperture/generated-alpaca-bridge.mjs` + `.d.mts` cleanly re-export the unmodified generated camera and filterwheel operations (`putDeviceTypeDeviceNumberConnected`, `getFilterwheelDeviceNumberNames`, `putFilterwheelDeviceNumberPosition`, `getFilterwheelDeviceNumberPosition`, `putCameraDeviceNumberNumx`, `putCameraDeviceNumberNumy`, `getCameraDeviceNumberMaxadu`, `putCameraDeviceNumberStartexposure`, `getCameraDeviceNumberImageready`, `getCameraDeviceNumberLastexposurestarttime`, `getCameraDeviceNumberLastexposureduration`, `getCameraDeviceNumberImagearray`).
- `AlpacaLiveProtocol` (`Layer.Layer<API.Protocol>`) reads Distilled `Http`, `Label`, and `Query` traits from each generated operation's input AST, substitutes `{device_type}` and `{device_number}`, encodes GET query params (`ClientID`, `ClientTransactionID`) and PUT `application/x-www-form-urlencoded` bodies, enforces loopback-only endpoints and redirect refusal, decodes HTTP-200 semantic Alpaca errors (`ErrorNumber !== 0`) into typed `AlpacaError` (`Schema.TaggedError`), and binds every operation via `API.make` with `retry: undefined` (**zero automatic retry** on `putCameraDeviceNumberStartexposure`).
- `generatedCameraLayer` executes the full 10-step camera & filterwheel capture sequence with Effect `pollBounded` (proven deterministically with Effect `TestClock` in `experiments/aperture/alpaca-sdk.test.ts`).
- `experiments/aperture/alpaca.ts` remains explicitly available and labelled as the handwritten fallback (`adapter: 'handwritten-alpaca'`).

## Live wire evidence & boundary

- Historical in-memory fixture evidence: `experiments/alpaca-official-sdk/receipt.json` (in-memory only; never relabelled as live HTTP).
- Fresh V2 live loopback HTTP SDK evidence: `evidence/v2/sdk-live-receipt.json` and `experiments/aperture/alpaca-sdk.test.ts` (real `node:http` loopback ASCOM Alpaca v1 server verifying GET query params, PUT form-urlencoded payloads, full 32×32 capture, HTTP-200 semantic error decoding, and zero blind retries).
- Host OmniSim boundary: on macOS, `.NET 8` `Environment.GetFolderPath(SpecialFolder.ApplicationData)` ignores `HOME` and `XDG_CONFIG_HOME`, so when a foreign symlink occupies `~/Library/Application Support/ascom`, `scripts/aperture-simulator.ts` safely refuses to overwrite or read it.
