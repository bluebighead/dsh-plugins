import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const packagesDir = path.join(root, 'packages')
const dist = path.join(root, 'dist')
const names = readdirSync(packagesDir).sort()
const projectVersion = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).version
assert.match(projectVersion, /^\d+\.\d+\.\d+$/)
const readmes = [path.join(root, 'README.md'), ...names.map(name => path.join(packagesDir, name, 'README.md'))]
for (const readme of readmes) {
  for (const match of readFileSync(readme, 'utf8').matchAll(/releases\/download\/(v\d+\.\d+\.\d+)\/(dsh-[a-z-]+-\d+\.\d+\.\d+\.tgz)/g)) {
    assert.equal(match[1], `v${projectVersion}`, `${path.relative(root, readme)} links to the current release`)
    if (existsSync(dist)) {
      const asset = path.join(dist, match[2])
      assert.ok(existsSync(asset), `README link names a built asset: ${match[2]}`)
    }
  }
}
const expand = (dir, entry) => {
  const pattern = entry.replace(/^\.\//, '')
  if (!pattern.includes('*')) return [pattern]
  const match = /^([^*]+)\*([^*]*)$/.exec(pattern)
  assert.ok(match, `supported package pattern: ${pattern}`)
  const slash = match[1].lastIndexOf('/')
  const folder = slash < 0 ? '' : match[1].slice(0, slash + 1)
  const prefix = match[1].slice(slash + 1)
  return readdirSync(path.join(dir, folder))
    .filter(name => name.startsWith(prefix) && name.endsWith(match[2]))
    .map(name => folder + name)
}

for (const folder of names) {
  const dir = path.join(packagesDir, folder)
  const pkg = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8'))
  assert.equal(pkg.name, folder, 'folder and package name agree')
  assert.equal(pkg.type, 'module')
  assert.equal(pkg.private, true, 'npm publication is disabled')
  assert.equal(pkg.license, 'MIT')
  assert.equal(pkg.engines.dsh, '^0.3.0-rc.4')
  assert.equal('dependencies' in pkg, false, 'plugin runs without third-party runtime dependencies')
  assert.equal(pkg.repository.url, 'git+https://github.com/bluebighead/dsh-plugins.git')
  assert.equal(pkg.repository.directory, `packages/${folder}`)
  assert.ok(existsSync(path.join(dir, 'index.js')), 'host entry exists')
  assert.ok(existsSync(path.join(dir, 'client.js')), 'client entry exists')
  assert.equal(pkg.main, './index.js')
  assert.equal(pkg.exports['.'], './index.js')
  assert.equal(pkg.exports['./package.json'], './package.json')
  for (const [key, value] of Object.entries(pkg.exports)) {
    const files = expand(dir, value)
    assert.ok(files.length > 0, `export ${key} exists`)
    for (const file of files) assert.ok(statSync(path.join(dir, file)).isFile(), `export ${key}: ${file}`)
  }
  for (const entry of pkg.files) {
    for (const file of expand(dir, entry)) {
      const target = path.join(dir, file)
      assert.ok(existsSync(target) && statSync(target).isFile(), `${folder}/${entry} exists in the package`)
    }
  }
  const zh = JSON.parse(readFileSync(path.join(dir, 'locale/zh.json'), 'utf8')).meta
  const en = JSON.parse(readFileSync(path.join(dir, 'locale/en.json'), 'utf8')).meta
  for (const [locale, meta] of Object.entries({ zh, en })) {
    assert.ok(meta.title.trim() && meta.description.trim(), `${locale} display metadata exists`)
    assert.equal(meta.detail, undefined, 'README is the detail document')
  }
  const svg = readFileSync(path.join(dir, pkg.exports['./icon']), 'utf8')
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/)
  assert.ok(Buffer.byteLength(svg) <= 256 * 1024)
  assert.equal(/<script|<style|<image|<foreignObject|\son\w+=|<text/i.test(svg), false)
}

if (existsSync(dist)) {
  const sums = readFileSync(path.join(dist, 'SHA256SUMS.txt'), 'utf8').trim().split(/\r?\n/)
  assert.equal(sums.length, names.length)
  for (const line of sums) {
    const match = /^([0-9a-f]{64}) {2}((?:dsh-[a-z0-9-]+)-(\d+\.\d+\.\d+)\.tgz)$/.exec(line)
    assert.ok(match, `valid SHA256SUMS line: ${line}`)
    const bytes = readFileSync(path.join(dist, match[2]))
    assert.equal(createHash('sha256').update(bytes).digest('hex'), match[1])
    const name = match[2].slice(0, match[2].indexOf(`-${match[3]}.tgz`))
    const pkg = JSON.parse(readFileSync(path.join(packagesDir, name, 'package.json'), 'utf8'))
    assert.equal(pkg.version, match[3])
  }
}

console.log(`Checked ${names.length} packages${existsSync(dist) ? ' and built archives' : ''}: ${names.join(', ')}`)
