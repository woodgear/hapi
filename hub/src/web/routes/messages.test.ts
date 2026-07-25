import { describe, expect, it } from 'bun:test'
import { Hono } from 'hono'
import type { Session, SyncEngine } from '../../sync/syncEngine'
import type { WebAppEnv } from '../middleware/auth'
import { createMessagesRoutes } from './messages'

function createApp(inputReady: boolean) {
    const sendMessageCalls: unknown[] = []
    const waitCalls: string[] = []
    const session = { id: 'session-1', active: false } as Session
    const engine = {
        resolveSessionAccess: () => ({ ok: true as const, sessionId: session.id, session }),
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
    app.route('/api', createMessagesRoutes(() => engine as SyncEngine))
    return { app, sendMessageCalls, waitCalls }
}

describe('messages routes', () => {
    it('waits for input readiness when dispatching an initial message', async () => {
        const { app, sendMessageCalls, waitCalls } = createApp(true)
        const response = await app.request('/api/sessions/session-1/messages', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ text: 'start work', waitForInputReady: true })
        })

        expect(response.status).toBe(200)
        expect(await response.json()).toEqual({ ok: true })
        expect(waitCalls).toEqual(['session-1'])
        expect(sendMessageCalls).toEqual([[
            'session-1',
            {
                text: 'start work',
                localId: undefined,
                attachments: undefined,
                sentFrom: 'webapp'
            }
        ]])
    })

    it('fails initial dispatch when the input channel never becomes ready', async () => {
        const { app, sendMessageCalls } = createApp(false)
        const response = await app.request('/api/sessions/session-1/messages', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ text: 'start work', waitForInputReady: true })
        })

        expect(response.status).toBe(504)
        expect(await response.json()).toEqual({ error: 'Session input channel did not become ready' })
        expect(sendMessageCalls).toEqual([])
    })

    it('keeps ordinary messages restricted to active sessions', async () => {
        const { app, sendMessageCalls, waitCalls } = createApp(true)
        const response = await app.request('/api/sessions/session-1/messages', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ text: 'hello' })
        })

        expect(response.status).toBe(409)
        expect(await response.json()).toEqual({ error: 'Session is inactive' })
        expect(waitCalls).toEqual([])
        expect(sendMessageCalls).toEqual([])
    })
})
