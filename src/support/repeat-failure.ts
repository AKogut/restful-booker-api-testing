export interface Failure {
  name?: string | undefined
  message: string
  stack?: string | undefined
}

export const repeatFailure = (failure: Failure | undefined, note: string): Error => {
  if (failure === undefined) {
    return new Error(note)
  }
  const repeated = new Error(failure.message, { cause: new Error(note) })
  if (failure.name !== undefined) {
    repeated.name = failure.name
  }
  if (failure.stack !== undefined) {
    repeated.stack = failure.stack
  }
  return repeated
}
