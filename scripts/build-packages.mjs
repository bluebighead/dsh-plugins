import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const packagesDir = path.join(root, 'packages')
const dist = path.join(root, 'dist')
const names = readdirSync(packagesDir).sort()
rmSync(dist, { recursive: true, force: true })
mkdirSync(dist, { recursive: true })

// Prefer the npm CLI belonging to the running Node runtime; allow an explicit
// override when Node is installed without its bundled npm.
function npmArgs() {
  const bundled = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js')
  if (existsSync(bundled)) return { binary: process.execPath, prefix: [bundled] }
  const fromNpm = process.env.npm_execpath
  if (fromNpm && /npm-cli\.js$/.test(fromNpm) && existsSync(fromNpm)) return { binary: process.execPath, prefix: [fromNpm] }
  if (process.env.NPM_CLI_JS && existsSync(process.env.NPM_CLI_JS)) {
    return { binary: process.execPath, prefix: [process.env.NPM_CLI_JS] }
  }
  if (process.platform === 'win32') return { binary: 'npm.cmd', prefix: [], shell: true }
  return { binary: 'npm', prefix: [] }
}

const npm = npmArgs()
const tarballs = []
for (const folder of names) {
  const dir = path.join(packagesDir, folder)
  const pkg = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8'))
  const args = [...npm.prefix, 'pack', '--ignore-scripts', '--json', '--pack-destination', dist]
  const result = spawnSync(npm.binary, args, { cwd: dir, encoding: 'utf8', shell: npm.shell ?? false })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`npm pack failed for ${folder}:\n${result.stderr || result.stdout}`)
  const [report] = JSON.parse(result.stdout)
  if (!report || report.name !== pkg.name || report.version !== pkg.version) {
    throw new Error(`Unexpected pack report for ${folder}`)
  }
  if (!Array.isArray(report.files) || report.files.length === 0) throw new Error(`Empty archive for ${folder}`)
  const packed = report.files.map(file => file.path)
  for (const required of ['package.json', 'index.js', 'client.js', 'cordis.patch.yml', 'icon.svg', 'locale/en.json', 'locale/zh.json', 'README.md']) {
    if (!packed.includes(required)) throw new Error(`${folder}: packed file list is missing ${required}`)
  }
  for (const file of packed) {
    if (file.startsWith('/') || file.startsWith('../') || file.includes('\\') || /(^|\/)(tests?|\.env|\.git|node_modules)(\/|$)/.test(file)) {
      throw new Error(`${folder}: unexpected file in archive: ${file}`)
    }
  }
  const target = path.join(dist, report.filename)
  if (!existsSync(target)) throw new Error(`Missing archive: ${target}`)
  const hash = createHash('sha256').update(readFileSync(target)).digest('hex')
  tarballs.push({ name: report.name, version: report.version, file: report.filename, bytes: report.size, hash, packed })
  console.log(`${report.filename}  ${report.size} bytes  ${report.entryCount} entries`)
  console.log(`  ${packed.join(', ')}`)
}

writeFileSync(path.join(dist, 'SHA256SUMS.txt'), tarballs.map(entry => `${entry.hash}  ${entry.file}`).join('\n') + '\n')
console.log(`Built ${tarballs.length} packages in ${dist}`)
