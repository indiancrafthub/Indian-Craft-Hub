/* Minimal typing for the node-postgres pool that @payloadcms/db-postgres already owns. */
export type QueryResult<R> = { rows: R[]; rowCount: number | null }
export type Queryable = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  query: <R = any>(text: string, params?: unknown[]) => Promise<QueryResult<R>>
}
type PoolLike = Queryable & { connect: () => Promise<Queryable & { release: () => void }> }

async function pool(): Promise<PoolLike> {
  // Imported lazily: payload.config imports the auth strategy, which imports this file.
  const { getPayloadClient } = await import('@/lib/payload')
  const payload = await getPayloadClient()
  return (payload.db as unknown as { pool: PoolLike }).pool
}

/** Parameterised query on the shared pool. Never interpolate values into `text`. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function q<R = any>(text: string, params: unknown[] = []): Promise<QueryResult<R>> {
  return (await pool()).query<R>(text, params)
}

/** Run `fn` in one PostgreSQL transaction (SERIALIZABLE-safe callers use row locks). */
export async function tx<T>(fn: (db: Queryable) => Promise<T>): Promise<T> {
  const client = await (await pool()).connect()
  try {
    await client.query('BEGIN')
    const result = await fn(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}
