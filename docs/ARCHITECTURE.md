# APERTURE architecture

The research question is whether a typed scientific workflow is easier to move between compatible apparatus when its resource needs and runtime dependencies remain explicit. This is a comparative experiment, not a novelty or productivity claim.

The Foldkit workspace preserves Model → Message → update → view. Commands call the loopback API and decode Effect Schema responses. Pure notebook state and browser-only resource-plan simulation are separate from the backend. The optical hexagonal aperture mark uses the same restrained geometric, single-stroke approach as the FRAME family; typography, palette, layout and interaction remain the original workspace's.

`experiments/aperture/model.ts` declares Camera and Archive services, fixed fictional study requirements and the capability resolver. `workflow.ts` consumes those services without knowing the archive profile. The implemented resolver checks the V requirement and verified simulator inventory; it does not interpret arbitrary research prose or certify physical scientific suitability.

`infra.ts` uses actual Alchemy beta.87 Stack, Resource, Provider, Plan, Apply and localState APIs. InstrumentBinding and owned archive markers are local filesystem resources. Plan/apply is distinct from runtime observation. Reviewed inventory/state fingerprints reject stale applies. The handwritten `alpaca.ts` adapter verifies the exact local simulator identity, uses the official protocol and rejects redirects/semantic errors. It captures one bounded 32×32, 0.1-second simulator exposure. No telescope slew or tracking is commanded.

`lease.ts` uses an atomic directory lock and atomically renamed lease record across independent processes. It checks holder/token, revocation and expiry at entry and at actual StartExposure dispatch. Dispatch holds the lock; revocation linearizes before or after it and cannot retract a request already sent. Personal mode cannot bypass an institutional reservation. Receipts omit capability tokens. This is Effect plus a local file coordinator, not native Alchemy Domain, distributed consensus or authenticated institutional identity.

The UI retains all three scales: personal execution; institutional shared access demonstrated locally; global observing proposals and networks as a vision. The latter requires different authority, scheduling and adapters, not merely another endpoint. The three-instrument pool and production scheduling remain unimplemented.

## Recovery

An exclusive `.aperture-runtime/uncertain.json` latch prevents another observation if exposure dispatch or archive completion becomes uncertain. There is no automatic exposure retry. Stop the API, inspect the reason and simulator state, stop/restart the fictional simulator, retain failure evidence, and manually remove that test-owned latch only after reconciliation. Never apply this procedure to physical hardware.

A crashed lease-lock holder fails closed. Stop every local client and reconcile the simulator before manually recovering its stale lock. There is no automatic stale-lock stealing. Archive release removes only owned markers/binding and retains captured JSON/digests. APERTURE's renamed owner and runtime namespace deliberately avoid silently adopting PARALLAX state.

## Science and comparison

Simulator pixels are transport evidence. A separate deterministic synthetic eclipse curve is analyzed using simple-statistics 7.8.8, a known-template least-squares grid and a five-sample residual block bootstrap. Tests check zero/shift injection, correlated noise, partial coverage refusal and out-of-range refusal. Uncertainty coverage is not calibrated; no barycentric conversion or period change is inferred.

The ordinary Effect baseline prepares the same files and uses the same observation workflow. Alchemy adds lifecycle plans, persisted no-op reconciliation and drift explanation. A comparative five-pair timing/productivity study remains outstanding.
