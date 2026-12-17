import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { neonConfig } from '@neondatabase/serverless'
import { __setNeonUrl, _resetDb, getDb } from '../../server/utils/db'

describe('Neon HTTP transaction adapter', () => {
  const originalFetch = neonConfig.fetchFunction

  beforeEach(() => {
    _resetDb()
    __setNeonUrl('postgresql://user:password@ep-example.neon.tech/db')
  })

  afterAll(() => {
    _resetDb()
    delete (globalThis as any).__DEYU_DATABASE_URL__
    delete (globalThis as any).__DEYU_FORCE_PG__
    neonConfig.fetchFunction = originalFetch
  })

  it('sends a multi-statement transaction through Neon HTTP', async () => {
    const requests: Array<{ url: string; body: any }> = []
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body))
      requests.push({ url: String(input), body })

      const payload = Array.isArray(body.queries)
        ? {
            results: [
              { fields: [], rows: [] },
              {
                fields: [{ name: 'value', dataTypeID: 23 }],
                rows: [['7']],
              },
            ],
          }
        : {
            fields: [{ name: 'value', dataTypeID: 25 }],
            rows: [['1']],
          }

      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    })
    neonConfig.fetchFunction = fetchMock as any

    const db = await getDb()
    const results = await db.transaction([
      { text: 'UPDATE users SET active=? WHERE id=?', params: [1, 9] },
      { text: 'SELECT ? AS value', params: [7] },
    ])

    // 4 次 settings 迁移标记查询（教师归属 / 监督员管理员角色 / 已 seeded / 角色唯一索引）+ 1 次事务
    expect(fetchMock).toHaveBeenCalledTimes(5)
    expect(requests.at(-1)?.body.queries).toHaveLength(2)
    expect(results[1].rows).toEqual([{ value: 7 }])
  })
})
