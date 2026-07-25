import { describe, expect, it } from 'bun:test'
import { Hono } from 'hono'
import type { Machine, SyncEngine } from '../../sync/syncEngine'
import type { WebAppEnv } from '../middleware/auth'
import { createMachinesRoutes } from './machines'

const machine: Machine = {
    id: 'machine-1',
    namespace: 'default',
    seq: 1,
    createdAt: 1,
    updatedAt: 1,
    active: true,
    activeAt: 1,
    metadata: null,
    metadataVersion: 1,
    runnerState: null,
    runnerStateVersion: 1
}

function createApp(inputReady: boolean) {
    const sendMessageCalls: unknown[] = []
    const waitCalls: string[] = []
    const engine = {
        getMachine: () => machine,
        spawnSession: async () => ({ type: 'success' as const, sessionId: 'session-1' }),
        waitForSessionInputReady: async (sessionId: string) => {
            waitCalls.push(sessionId)
            return inputReady
        },
        sendMessage: async (...args: unknown[]) => {
            sendMessageCalls.push(args)
        }
    } as Partial<SyncEngine>

    const app = new Hono<WebAppEnv>()
    app.use('*', async (c, next) => {
        c.set('namespace', 'default')
        await next()
    })
    app.route('/api', createMachinesRoutes(() => engine as SyncEngine))
    return { app, sendMessageCalls, waitCalls }
}

describe('machines routes', () => {
    it('waits for the input channel before delivering a boot message', async () => {
        const { app, sendMessageCalls, waitCalls } = createApp(true)
        const response = await app.request('/api/machines/machine-1/spawn', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ directory: '/tmp/project', agent: 'codex', boot: 'start work' })
        })

        expect(response.status).toBe(200)
        expect(await response.json()).toEqual({ type: 'success', sessionId: 'session-1' })
        expect(waitCalls).toEqual(['session-1'])
        expect(sendMessageCalls).toEqual([[
            'session-1',
            { text: 'start work', sentFrom: 'webapp' }
        ]])
    })

    it('returns an error instead of dropping a boot message', async () => {
        const { app, sendMessageCalls } = createApp(false)
        const response = await app.request('/api/machines/machine-1/spawn', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ directory: '/tmp/project', agent: 'codex', boot: 'start work' })
        })

        expect(response.status).toBe(200)
        expect(await response.json()).toEqual({
            type: 'error',
            message: 'Session session-1 input channel did not become ready'
        })
        expect(sendMessageCalls).toEqual([])
    })

    it('does not wait when no boot message was requested', async () => {
        const { app, sendMessageCalls, waitCalls } = createApp(false)
        const response = await app.request('/api/machines/machine-1/spawn', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ directory: '/tmp/project', agent: 'codex' })
        })

        expect(response.status).toBe(200)
        expect(await response.json()).toEqual({ type: 'success', sessionId: 'session-1' })
        expect(waitCalls).toEqual([])
        expect(sendMessageCalls).toEqual([])
    })
})
