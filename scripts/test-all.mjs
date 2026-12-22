import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const packagesDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'packages')
const names = readdirSync(packagesDir).sort()
const failed = []

for (const name of names) {
  console.log(`\n=== ${name} ===`)
  const home = path.join(packagesDir, name)
  const result = spawnSync(process.execPath, ['--test', 'tests/*.test.mjs'], { cwd: home, stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) failed.push(name)
}

if (failed.length > 0) {
  console.error(`Failed: ${failed.join(', ')}`)
  process.exitCode = 1
} else {
  console.log(`\nAll ${names.length} plugin test suites passed.`)
}
