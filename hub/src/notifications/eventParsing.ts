import { extractSessionEventType } from '@hapi/protocol'
import type { SyncEvent } from '../sync/syncEngine'

export function extractMessageEventType(event: SyncEvent): string | null {
    if (event.type !== 'message-received') {
        return null
    }

    return extractSessionEventType(event.message?.content)
}
