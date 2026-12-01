import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const coverage = process.argv.includes('--coverage')
const args = ['run', '--reporter=verbose']
if (coverage) args.push('--coverage')

const vitestBin = fileURLToPath(
  new URL(
    `../node_modules/.bin/${process.platform === 'win32' ? 'vitest.cmd' : 'vitest'}`,
    import.meta.url,
  ),
)

const started = Date.now()
const result = spawnSync(vitestBin, args, { stdio: 'inherit' })
const durationMs = Date.now() - started
console.log(`test-suite-duration-ms ${durationMs}`)
process.exit(result.status ?? 1)
