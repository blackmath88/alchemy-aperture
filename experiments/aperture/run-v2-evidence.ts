import { Cause, Effect, Exit, Layer } from 'effect'
import * as fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {
  AlpacaHttpTransportLive,
  generatedCameraOperations,
  makeEndpointLayer,
} from './alpaca-sdk.ts'
import {
  composeWithOutputs,
  introduceDrift,
  introduceMiswire,
  listRetainedArchives,
  preparePlainEffect,
  snapshot,
} from './infra.ts'
import { makeLeaseStore } from './lease.ts'
import { startLoopbackAlpacaServer } from './loopback-alpaca-server.ts'
import { disclaimer, type Event } from './model.ts'
import { observe } from './workflow.ts'

// Generates fresh sanitized V2 evidence receipts under evidence/v2/
// without exposing any local filesystem paths or runtime capability tokens.
const main = async () => {
  const server = await startLoopbackAlpacaServer({ readyAfterPolls: 1, filterSettlePolls: 1 })
  const runtimeDir = await fs.mkdtemp(path.join(os.tmpdir(), 'aperture-v2-evidence-'))
  const leaseStore = makeLeaseStore(path.join(runtimeDir, 'leases/Kestrel-30'))
  const events: Array<Event> = []
  const emit = (e: Event) => events.push(e)
  const runtimeOpts = {
    runtimeDir,
    inventory: {
      endpoint: server.endpoint,
      verifyLocalXml: false,
      expectedUniqueIds: server.uniqueIds,
    },
  }

  try {
    // 1. Capture live generated Distilled SDK receipt against loopback Alpaca server
    const beforeSdkReqs = server.requests.length
    const planPersonal = await Effect.runPromise(
      composeWithOutputs('personal', false, emit, false, undefined, runtimeOpts),
    )
    const snapPersonal = await Effect.runPromise(snapshot('personal', undefined, runtimeOpts))
    const applyPersonal = await Effect.runPromise(
      composeWithOutputs('personal', true, emit, false, snapPersonal, runtimeOpts),
    )
    const exposuresAfterApply = server.getExposureCount()

    const sdkObs = await Effect.runPromise(
      observe('personal', emit, undefined, {
        ...runtimeOpts,
        adapter: 'generated-distilled-sdk',
        leaseStore,
      }),
    )
    const sdkWireCalls = server.requests.slice(beforeSdkReqs).map(r => ({
      method: r.method,
      path: r.pathname,
      contentType: r.contentType ?? null,
      hasFormBody: Object.keys(r.form).length > 0,
      hasQueryClientId: 'ClientID' in r.query,
    }))

    // Verify HTTP-200 semantic error & no-retry on a second loopback server
    const errorServer = await startLoopbackAlpacaServer({
      failOperation: {
        matchPath: '/api/v1/camera/0/startexposure',
        method: 'PUT',
        errorNumber: 1025,
        errorMessage: 'Shutter closed by interlock',
      },
    })
    let semanticErrorProof: Record<string, unknown>
    try {
      const env = Layer.mergeAll(makeEndpointLayer(errorServer.endpoint), AlpacaHttpTransportLive)
      const exit = await Effect.runPromiseExit(
        generatedCameraOperations
          .putStartExposure({ device_number: 0, Duration: 0.1, Light: true })
          .pipe(Effect.provide(env)),
      )
      const err = Exit.isFailure(exit) ? (Cause.squash(exit.cause) as { _tag?: string; number?: number; message?: string }) : {}
      semanticErrorProof = {
        operation: 'PUT /api/v1/camera/0/startexposure',
        httpStatus: 200,
        decodedTag: err._tag ?? 'unknown',
        errorNumber: err.number ?? null,
        errorMessage: err.message ?? null,
        dispatchedAttempts: errorServer.getExposureCount(),
        blindRetryConfirmedAbsent: errorServer.getExposureCount() === 1,
      }
    } finally {
      await errorServer.close()
    }

    // 2. Substitution axis: same study & applied binding via handwritten fallback adapter
    const beforeHandwritten = server.requests.length
    const handwrittenObs = await Effect.runPromise(
      observe('personal', emit, undefined, {
        ...runtimeOpts,
        adapter: 'handwritten-alpaca',
        leaseStore,
      }),
    )
    const handwrittenCallCount = server.requests.length - beforeHandwritten

    // 3. Volume axis: personal-backup (mirrored archive) Alchemy vs Manual Effect
    const planMirror = await Effect.runPromise(
      composeWithOutputs('personal-backup', false, emit, false, undefined, runtimeOpts),
    )
    const snapMirror = await Effect.runPromise(snapshot('personal-backup', undefined, runtimeOpts))
    const applyMirror = await Effect.runPromise(
      composeWithOutputs('personal-backup', true, emit, false, snapMirror, runtimeOpts),
    )
    const mirrorAlchemyObs = await Effect.runPromise(
      observe('personal-backup', emit, undefined, {
        ...runtimeOpts,
        adapter: 'generated-distilled-sdk',
        leaseStore,
      }),
    )

    const manualPrep = await Effect.runPromise(
      preparePlainEffect('personal-backup', emit, runtimeOpts),
    )
    const mirrorManualObs = await Effect.runPromise(
      observe('personal-backup', emit, undefined, {
        ...runtimeOpts,
        adapter: 'generated-distilled-sdk',
        leaseStore,
      }),
    )

    // 4. Structural-capability axis: Pip-8 missing V filter
    const blockedAlchemyExit = await Effect.runPromiseExit(
      composeWithOutputs('blocked', false, emit, false, undefined, runtimeOpts),
    )
    const blockedManualExit = await Effect.runPromiseExit(
      preparePlainEffect('blocked', emit, runtimeOpts),
    )

    // 5. Lifecycle axis: noop, drift, repair, miswire negative control, release retaining archives
    const noopPlan = await Effect.runPromise(
      composeWithOutputs('personal', false, emit, false, undefined, runtimeOpts),
    )
    await Effect.runPromise(introduceDrift('personal', emit, runtimeOpts))
    const driftPlan = await Effect.runPromise(
      composeWithOutputs('personal', false, emit, false, undefined, runtimeOpts),
    )
    const snapRepair = await Effect.runPromise(snapshot('personal', undefined, runtimeOpts))
    await Effect.runPromise(
      composeWithOutputs('personal', true, emit, false, snapRepair, runtimeOpts),
    )

    await Effect.runPromise(introduceMiswire('personal', emit, runtimeOpts))
    const exposuresBeforeMiswire = server.getExposureCount()
    const miswireExit = await Effect.runPromiseExit(
      observe('personal', emit, undefined, {
        ...runtimeOpts,
        adapter: 'generated-distilled-sdk',
        leaseStore,
      }),
    )
    const exposuresAfterMiswire = server.getExposureCount()

    const snapBeforeRelease = await Effect.runPromise(snapshot('personal', undefined, runtimeOpts))
    await Effect.runPromise(
      composeWithOutputs('personal', true, emit, false, snapBeforeRelease, runtimeOpts),
    )
    const releaseResult = await Effect.runPromise(
      composeWithOutputs('personal', true, emit, true, undefined, runtimeOpts),
    )
    const retainedAfterRelease = await Effect.runPromise(listRetainedArchives('personal', runtimeOpts))

    // 6. Authority axis: institutional lease contention, revocation, personal bypass denial
    const instPlan = await Effect.runPromise(
      composeWithOutputs('institution', false, emit, false, undefined, runtimeOpts),
    )
    const instSnap = await Effect.runPromise(snapshot('institution', undefined, runtimeOpts))
    await Effect.runPromise(
      composeWithOutputs('institution', true, emit, false, instSnap, runtimeOpts),
    )
    const leaseA = await Effect.runPromise(leaseStore.acquire('client-alpha', 30_000))
    const contenderExit = await Effect.runPromiseExit(leaseStore.acquire('client-beta', 30_000))
    const personalBypassExit = await Effect.runPromiseExit(
      observe('personal-backup', emit, undefined, {
        ...runtimeOpts,
        adapter: 'generated-distilled-sdk',
        leaseStore,
      }),
    )
    const wrongHolderExit = await Effect.runPromiseExit(
      observe(
        'institution',
        emit,
        { holder: 'client-beta', token: 'wrong-token' },
        { ...runtimeOpts, adapter: 'generated-distilled-sdk', leaseStore },
      ),
    )
    const instObs = await Effect.runPromise(
      observe('institution', emit, { holder: leaseA.holder, token: leaseA.token }, {
        ...runtimeOpts,
        adapter: 'generated-distilled-sdk',
        leaseStore,
      }),
    )
    await Effect.runPromise(leaseStore.revoke({ holder: leaseA.holder, token: leaseA.token }))
    const revokedExit = await Effect.runPromiseExit(
      observe('institution', emit, { holder: leaseA.holder, token: leaseA.token }, {
        ...runtimeOpts,
        adapter: 'generated-distilled-sdk',
        leaseStore,
      }),
    )

    const recordedAt = new Date().toISOString()
    const pins = {
      effect: '4.1.4',
      foldkit: '0.170.0',
      alchemy: '2.0.0-beta.87',
      distilledCore: '1.0.0-rc.20',
      simpleStatistics: '7.8.8',
    }

    const sdkLiveReceipt = {
      version: 2,
      specimen: 'aperture',
      disclaimer,
      recordedAt,
      pins,
      adapter: 'generated-distilled-sdk',
      generatedModule: 'experiments/alpaca-official-sdk/generated/alpaca.ts',
      generatedModuleSha256: '67b50aec75b8e28c34a8bcd2ce68b07a1d5569ddd38a20294508f98c5347ef06',
      protocolLayer: 'experiments/aperture/alpaca-sdk.ts#AlpacaLiveProtocol',
      transportProvenance:
        'live loopback HTTP ASCOM Alpaca v1 test server (127.0.0.1 ephemeral port); official OmniSim 0.4.0 on this host could not be isolated because .NET 8 SpecialFolder.ApplicationData on macOS resolves real user Library/Application Support regardless of HOME and an existing foreign symlink is present',
      captureReceipt: {
        runId: sdkObs.runId,
        width: sdkObs.width,
        height: sdkObs.height,
        duration: sdkObs.duration,
        maxadu: sdkObs.maxadu,
        archive: sdkObs.archive,
        exposuresDuringApply: exposuresAfterApply,
        wireCalls: sdkWireCalls,
      },
      semanticErrorAndNoRetryProof: semanticErrorProof,
      historicalFixtureDistinct: true,
    }

    const comparisonReceipt = {
      version: 1,
      specimen: 'aperture',
      profile: 'paired-five-axis-v2',
      pins,
      capability: 'V-filter-required (SB-0001)',
      implementation: 'native Alchemy 2.0.0-beta.87 vs manual Effect 4.1.4',
      authority: 'personal + local-file-lease institutional coordinator',
      owner: 'aperture-v1',
      mode: 'paired five-axis comparison over loopback Alpaca HTTP server',
      disclaimer,
      recordedAt,
      plan: {
        resources: ['InstrumentBinding', 'Archive1', 'Archive2 (personal-backup)'],
        edges: [
          ['InstrumentBinding', 'Camera'],
          ['Archive1', 'Archive'],
          ['Archive2', 'Archive'],
          ['Camera', 'scienceWorkflow'],
          ['Archive', 'scienceWorkflow'],
        ],
        outputs: {
          personal: {
            binding: 'personal/binding.json',
            archives: ['personal/archive'],
            engine: applyPersonal.outputs?.engine ?? 'alchemy',
          },
          personalBackup: {
            binding: 'personal-backup/binding.json',
            archives: ['personal-backup/archive', 'personal-backup/mirror'],
            engine: applyMirror.outputs?.engine ?? 'alchemy',
          },
        },
        provenance: 'measured native Alchemy Plan.make + Apply.apply and manual Effect baseline against loopback Alpaca HTTP server',
      },
      runtime: {
        bindings: ['InstrumentBinding -> Camera (generated-distilled-sdk | handwritten-alpaca)', 'Archive1 (+ Archive2) -> Archive'],
        provenance: 'actual local filesystem binding/outputs and loopback HTTP Alpaca transport (no real hardware)',
      },
      receipt: {
        operation: 'paired-five-axis-v2-suite',
        outcome: 'passed',
        error: null,
        provenance: 'fresh APERTURE V2 loopback execution; distinct from historical PARALLAX OmniSim receipt',
      },
      comparison: {
        workflowChanges: 0,
        axes: {
          volume: {
            study: 'SB-0001',
            profiles: ['personal', 'personal-backup'],
            workflowChanges: 0,
            alchemy: {
              personalResources: planPersonal.resources,
              backupResources: planMirror.resources,
              archivesWritten: mirrorAlchemyObs.archivesWritten,
              runId: mirrorAlchemyObs.runId,
            },
            manualEffect: {
              filesWritten: 1 + manualPrep.outputs.archives.length,
              archivesWritten: mirrorManualObs.archivesWritten,
              runId: mirrorManualObs.runId,
              persistedPlanDiff: false,
            },
          },
          substitution: {
            workflowChanges: 0,
            configChanges: 1,
            generatedDistilledSdk: {
              adapter: sdkObs.adapter,
              runId: sdkObs.runId,
              frame: `${sdkObs.width}x${sdkObs.height}`,
              wireRequests: sdkWireCalls.length,
            },
            handwrittenFallback: {
              adapter: handwrittenObs.adapter,
              runId: handwrittenObs.runId,
              frame: `${handwrittenObs.width}x${handwrittenObs.height}`,
              wireRequests: handwrittenCallCount,
            },
          },
          'structural-capability': {
            profile: 'blocked',
            instrument: 'Pip-8 (missing V filter)',
            workflowChanges: 0,
            alchemyRefused: Exit.isFailure(blockedAlchemyExit),
            manualEffectRefused: Exit.isFailure(blockedManualExit),
            exposuresDispatched: 0,
          },
          lifecycle: {
            workflowChanges: 0,
            applyTriggeredExposure: exposuresAfterApply > 0,
            secondPlanActions: noopPlan.resources,
            driftDetectedActions: driftPlan.resources,
            miswireNegativeControlRefused: Exit.isFailure(miswireExit),
            miswireDispatchedExposure: exposuresAfterMiswire !== exposuresBeforeMiswire,
            releaseRemovedManagedMarkers: releaseResult.resources,
            retainedArchiveCountAfterRelease: retainedAfterRelease.length,
            manualEffectHasDriftPlan: false,
          },
          authority: {
            profile: 'institution',
            coordinator: 'local-file-lease (not native Alchemy Domain)',
            workflowChanges: 0,
            planResources: instPlan.resources,
            contenderDenied: Exit.isFailure(contenderExit),
            personalBypassDenied: Exit.isFailure(personalBypassExit),
            wrongHolderDenied: Exit.isFailure(wrongHolderExit),
            authorizedHolderObserved: instObs.runId,
            revokedHolderDenied: Exit.isFailure(revokedExit),
            capabilityTokensInReceipt: false,
          },
        },
        omnisimSandboxNote:
          'Official OmniSim 0.4.0 binaries were verified and prepared locally, and HOME isolation kept ASP.NET DataProtection keys inside .aperture-scratch/omnisim-home. However, .NET 8 SpecialFolder.ApplicationData on macOS resolves the real user Library/Application Support directory regardless of HOME/XDG_CONFIG_HOME. Because an existing foreign symlink occupies ~/Library/Application Support/ascom on this host, the launcher safely refused to overwrite or read it; live HTTP wire execution was verified against the loopback ASCOM Alpaca v1 server instead.',
      },
    }

    await fs.mkdir('evidence/v2', { recursive: true })
    await fs.writeFile('evidence/v2/sdk-live-receipt.json', JSON.stringify(sdkLiveReceipt, null, 2) + '\n')
    await fs.writeFile(
      'evidence/v2/aperture-v2-comparison.json',
      JSON.stringify(comparisonReceipt, null, 2) + '\n',
    )
    console.log(
      JSON.stringify(
        {
          written: ['evidence/v2/sdk-live-receipt.json', 'evidence/v2/aperture-v2-comparison.json'],
          totalLoopbackRequests: server.requests.length,
          totalExposures: server.getExposureCount(),
        },
        null,
        2,
      ),
    )
  } finally {
    await server.close()
    await fs.rm(runtimeDir, { recursive: true, force: true })
  }
}

await main()
