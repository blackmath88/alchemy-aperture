import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

// Public source only; do not install the upstream monorepo or run its scripts.
const revision = 'fc948a0d9cc4912e8b029ced81f0531e545dbccc'
const directory = resolve('.aperture-scratch/distilled/upstream')
const git = args => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim()
if (!existsSync(directory)) {
  mkdirSync(directory, { recursive: true })
  git(['init', directory])
  git(['-C', directory, 'remote', 'add', 'origin', 'https://github.com/alchemy-run/distilled.git'])
  git(['-C', directory, 'fetch', '--depth=1', 'origin', revision])
  git(['-C', directory, 'checkout', '--detach', 'FETCH_HEAD'])
}
assert.equal(git(['-C', directory, 'rev-parse', 'HEAD']), revision, 'Unexpected generator revision')
assert.equal(git(['-C', directory, 'status', '--porcelain']), '', 'Generator checkout must be clean')
console.log(`Pinned Distilled compiler ready at ${revision}. Dependencies resolve from this application install.`)
