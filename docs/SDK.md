# Generated SDK evidence

The independently locked `experiments/alpaca-official-sdk` probe uses Distilled core 1.0.0-rc.20, Effect 4.1.4 and yaml 2.9.1. The root `sdk:setup` command fetches public compiler source at `fc948a0d9cc4912e8b029ced81f0531e545dbccc` without installing or running its monorepo scripts. The generator imports only the compiler; its runtime dependency resolves from the root's pinned Effect installation.

Run the three SDK commands in the root README. The probe generates all 264 official ASCOM operations twice, requires exact agreement with the checked-in generated source and asserts SHA-256 `67b50aec75b8e28c34a8bcd2ce68b07a1d5569ddd38a20294508f98c5347ef06`. The YAML input hash is `d08d4bfe1a01da637a9084d6a26043d669f665ecee438f6923d078539e4b8276`; its MIT copyright/license remains embedded.

The generated StartExposure operation uses a **handwritten fixture protocol**. It reads generated route/method annotations, encodes form fields and maps a nonzero Alpaca ErrorNumber under HTTP 200 to a failed Effect. The injected Web Request/Web Response transport is in memory. Only this operation is exercised; the other 263 operations are generation evidence, not verified transports. No real exposure, network request or live simulator client is implied by this fixture.

The live app separately retains its handwritten OmniSim adapter. A failure after dispatch is uncertain and must not trigger an automatic retry.

## Historical six-operation specimen

`experiments/parallax/sdk` preserves the earlier fictional OpenAPI model, driver, generated files and safe evidence byte-for-byte under their original PARALLAX name. It is not the official specification or a complete SDK. Its generated module references deliberately unimplemented provider modules and is excluded from application typecheck/build.

To regenerate it with the already fetched public compiler:

```sh
node experiments/parallax/sdk/generate.ts .aperture-scratch/distilled/upstream
```

The historical provenance records rc.23 refusing exact Effect 4.1.4 (`~4.1.7` peer requirement), while rc.20 installed (`^4.1.2`). The successful official fixture above supersedes the earlier open question only for its tested StartExposure seam. It does not prove all operations or a production integration. Machine-specific install-failure logs are omitted from the public export; the structured historical provenance retains the failure result without local account paths.
