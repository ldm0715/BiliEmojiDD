import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, describe, expect, it } from 'vitest'
import { parseMinidumpSummary, processCrashDumps, summaryToFields } from './crashDumps'

/**
 * 构造最小 minidump：流目录含异常流与模块流，末尾附带 Crashpad 风格注解。
 */
function buildDump(): Buffer {
  const header = Buffer.alloc(32)
  header.writeUInt32LE(0x504d444d, 0)
  header.writeUInt32LE(2, 8)
  header.writeUInt32LE(32, 12)

  const dirSize = 24
  const exceptionRva = 32 + dirSize
  const exception = Buffer.alloc(168)
  exception.writeUInt32LE(0xc0000005, 8)
  exception.writeBigUInt64LE(0x7ff600001234n, 24)
  exception.writeUInt32LE(2, 32)
  exception.writeBigUInt64LE(1n, 40)
  exception.writeBigUInt64LE(0x8n, 48)

  const moduleRva = exceptionRva + exception.length
  const moduleList = Buffer.alloc(4 + 108)
  const nameRva = moduleRva + moduleList.length
  moduleList.writeUInt32LE(1, 0)
  moduleList.writeBigUInt64LE(0x7ff600000000n, 4)
  moduleList.writeUInt32LE(0x10000, 12)
  moduleList.writeUInt32LE(nameRva, 24)

  const nameText = Buffer.from('C:\\app\\electron.exe', 'utf16le')
  const name = Buffer.alloc(4 + nameText.length)
  name.writeUInt32LE(nameText.length, 0)
  nameText.copy(name, 4)

  const dir = Buffer.alloc(dirSize)
  dir.writeUInt32LE(6, 0)
  dir.writeUInt32LE(exception.length, 4)
  dir.writeUInt32LE(exceptionRva, 8)
  dir.writeUInt32LE(4, 12)
  dir.writeUInt32LE(moduleList.length, 16)
  dir.writeUInt32LE(moduleRva, 20)

  const annotation = (key: string, value: string): Buffer => {
    const k = Buffer.alloc((4 + key.length + 1 + 3) & ~3)
    k.writeUInt32LE(key.length, 0)
    k.write(key, 4, 'utf8')
    const v = Buffer.alloc(4 + value.length + 1)
    v.writeUInt32LE(value.length, 0)
    v.write(value, 4, 'utf8')
    return Buffer.concat([k, v])
  }

  const body = Buffer.concat([header, dir, exception, moduleList, name])
  const pad = Buffer.alloc((4 - (body.length % 4)) % 4)
  return Buffer.concat([body, pad, annotation('ptype', 'browser'), annotation('ver', '45.7.0')])
}

describe('parseMinidumpSummary', () => {
  it('extracts exception, module and process annotations', () => {
    const summary = parseMinidumpSummary(buildDump())
    expect(summary).not.toBeNull()
    expect(summaryToFields(summary!)).toEqual({
      ptype: 'browser',
      code: '0xc0000005',
      access: 'write',
      addr: '0x8',
      module: 'electron.exe',
      offset: '0x1234',
      electron: '45.7.0'
    })
  })

  it('returns null for non-minidump data', () => {
    expect(parseMinidumpSummary(Buffer.from('not a dump'))).toBeNull()
  })
})

describe('processCrashDumps', () => {
  let root: string | undefined

  afterEach(() => {
    if (root) rmSync(root, { recursive: true, force: true })
    root = undefined
  })

  function setup(): { dumpRoot: string; stateDir: string } {
    root = mkdtempSync(join(tmpdir(), 'crashdump-'))
    const dumpRoot = join(root, 'Crashpad', 'reports')
    mkdirSync(dumpRoot, { recursive: true })
    return { dumpRoot, stateDir: root }
  }

  function makeLogger(): { errors: unknown[][]; warns: unknown[][]; logger: never } {
    const errors: unknown[][] = []
    const warns: unknown[][] = []
    const logger = {
      error: (...args: unknown[]) => errors.push(args),
      warn: (...args: unknown[]) => warns.push(args)
    }
    return { errors, warns, logger: logger as never }
  }

  it('reports each dump only once', async () => {
    const { dumpRoot, stateDir } = setup()
    writeFileSync(join(dumpRoot, 'a.dmp'), buildDump())
    const first = makeLogger()
    await processCrashDumps({ dumpRoot, stateDir, logger: first.logger })
    expect(first.errors).toHaveLength(1)
    expect(first.errors[0][3]).toMatchObject({ dump: 'a.dmp', module: 'electron.exe' })

    const second = makeLogger()
    await processCrashDumps({ dumpRoot, stateDir, logger: second.logger })
    expect(second.errors).toHaveLength(0)
    expect(JSON.parse(readFileSync(join(stateDir, 'crash_reported.json'), 'utf8'))).toEqual([
      'a.dmp'
    ])
  })

  it('warns on unparseable dumps', async () => {
    const { dumpRoot, stateDir } = setup()
    writeFileSync(join(dumpRoot, 'bad.dmp'), Buffer.from('garbage'))
    const log = makeLogger()
    await processCrashDumps({ dumpRoot, stateDir, logger: log.logger })
    expect(log.errors).toHaveLength(0)
    expect(log.warns).toHaveLength(1)
  })

  it('removes dumps beyond the keep limit or age', async () => {
    const { dumpRoot, stateDir } = setup()
    const now = Date.now()
    const day = 24 * 3600 * 1000
    for (let i = 0; i < 4; i += 1) {
      const file = join(dumpRoot, `d${i}.dmp`)
      writeFileSync(file, Buffer.from('x'))
      const t = new Date(now - i * 1000)
      utimesSync(file, t, t)
    }
    const old = join(dumpRoot, 'old.dmp')
    writeFileSync(old, Buffer.from('x'))
    utimesSync(old, new Date(now - 10 * day), new Date(now - 10 * day))

    const log = makeLogger()
    await processCrashDumps({ dumpRoot, stateDir, logger: log.logger, keepFiles: 2, now: () => now })
    expect(existsSync(join(dumpRoot, 'd0.dmp'))).toBe(true)
    expect(existsSync(join(dumpRoot, 'd1.dmp'))).toBe(true)
    expect(existsSync(join(dumpRoot, 'd2.dmp'))).toBe(false)
    expect(existsSync(join(dumpRoot, 'd3.dmp'))).toBe(false)
    expect(existsSync(old)).toBe(false)
    expect(log.warns).toHaveLength(2)
  })
})
