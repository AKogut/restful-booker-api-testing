import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { renderJsonSchemas } from '../src/schemas/export'

const outputDir = fileURLToPath(new URL('../schemas', import.meta.url))
const files = Object.entries(renderJsonSchemas())

rmSync(outputDir, { recursive: true, force: true })
mkdirSync(outputDir, { recursive: true })

for (const [fileName, text] of files) {
  writeFileSync(`${outputDir}/${fileName}`, text)
}

process.stdout.write(`Exported ${files.length} JSON Schemas to schemas/\n`)
