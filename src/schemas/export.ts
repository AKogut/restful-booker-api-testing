import { z } from 'zod'
import { schemaRegistry } from './registry'

export const renderJsonSchemas = (): Record<string, string> =>
  Object.fromEntries(
    Object.entries(schemaRegistry).map(([name, schema]): [string, string] => [
      `${name}.json`,
      `${JSON.stringify(z.toJSONSchema(schema, { target: 'draft-07' }), null, 2)}\n`,
    ]),
  )
