import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const isWin = process.platform === 'win32'
const children = []
let shuttingDown = false

function start(command, args, name) {
  const child = spawn(command, args, {
    cwd: root,
    stdio: 'inherit',
    shell: isWin,
    env: process.env,
  })
  child.on('exit', (code) => {
    if (!shuttingDown) console.log(`${name} exited with code ${code ?? 0}`)
  })
  children.push(child)
}

function shutdown() {
  if (shuttingDown) return
  shuttingDown = true
  for (const child of children) {
    try {
      child.kill()
    } catch {}
  }
  process.exit(0)
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)

start(process.execPath, [path.join('server', 'index.js')], 'api')
start(isWin ? 'npm.cmd' : 'npm', ['exec', '--', 'vite'], 'vite')
