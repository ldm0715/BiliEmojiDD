import { readFileSync, writeFileSync, mkdirSync } from 'fs'
import { dirname, resolve } from 'path'

const DEFAULT_CHANGELOG_PATH = resolve(process.cwd(), 'CHANGES.md')
const HEADING_RE = /^##\s+/

function normalizeVersion(text) {
  return String(text || '')
    .trim()
    .replace(/^\[|\]$/g, '')
    .replace(/^[vV]/, '')
    .trim()
}

function headingVersion(line) {
  const body = line.replace(HEADING_RE, '').trim()
  if (!body) return ''
  const token = body.split(' - ')[0].split(/\s+/)[0]
  const ver = normalizeVersion(token)
  return ver && /^\d/.test(ver) ? ver : ''
}

export function extractChangelog(version, changelogPath = DEFAULT_CHANGELOG_PATH) {
  const target = normalizeVersion(version)
  if (!target) {
    throw new Error('版本号不能为空。')
  }

  const lines = readFileSync(changelogPath, 'utf8').split(/\r?\n/)
  const body = []
  let collecting = false

  for (const line of lines) {
    if (HEADING_RE.test(line)) {
      if (collecting) break
      collecting = headingVersion(line) === target
      continue
    }
    if (collecting) {
      body.push(line)
    }
  }

  const text = body.join('\n').trim()
  if (!text) {
    throw new Error(
      `CHANGES.md 中未找到版本 ${version} 的更新说明（或该小节为空）。发版前请先补充对应小节。`
    )
  }
  return text
}

// CLI: node scripts/extract-changelog.mjs <version> [outputPath]
const args = process.argv.slice(2)
if (args.length >= 1) {
  const [version, outputPath] = args
  const notes = extractChangelog(version)
  if (outputPath) {
    const absOut = resolve(process.cwd(), outputPath)
    mkdirSync(dirname(absOut), { recursive: true })
    writeFileSync(absOut, `${notes}\n`, 'utf8')
  } else {
    process.stdout.write(`${notes}\n`)
  }
} else {
  console.error('用法: node scripts/extract-changelog.mjs <版本号> [输出文件路径]')
  process.exit(2)
}
