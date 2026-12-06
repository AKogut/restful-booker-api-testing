import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { renderJsonSchemas } from '@schemas/export'
import { schemaRegistry } from '@schemas/registry'

const repoRoot = fileURLToPath(new URL('../..', import.meta.url))
const schemasDir = join(repoRoot, 'schemas')
const rendered = Object.entries(renderJsonSchemas())

const committedText = (fileName: string): string | undefined => {
  const path = join(schemasDir, fileName)
  return existsSync(path) ? readFileSync(path, 'utf8') : undefined
}

const staleMessage = (fileName: string): string =>
  `schemas/${fileName} is stale: run \`npm run schema:export\` and commit the result`

describe('renderJsonSchemas', () => {
  it('renders one file per registry entry', () => {
    const expected = Object.keys(schemaRegistry).map((name) => `${name}.json`)

    expect(rendered.map(([fileName]) => fileName)).toEqual(expected)
  })

  it.each(rendered)('renders %s as a draft-07 schema ending with a newline', (_fileName, text) => {
    const schema: unknown = JSON.parse(text)

    expect(text.endsWith('\n')).toBe(true)
    expect(schema).toMatchObject({ $schema: 'http://json-schema.org/draft-07/schema#' })
  })
})

describe('schema export parity', () => {
  it.each(rendered)('keeps schemas/%s in step with its Zod schema', (fileName, text) => {
    expect(committedText(fileName), staleMessage(fileName)).toBe(text)
  })

  it('has a registry entry for every exported file', () => {
    const renderedNames = rendered.map(([fileName]) => fileName)
    const orphans = readdirSync(schemasDir)
      .filter((name) => name.endsWith('.json'))
      .filter((name) => !renderedNames.includes(name))

    expect(orphans).toEqual([])
  })
})
