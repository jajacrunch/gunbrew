// Runs simulator games off the main thread, one at a time.
import { loadEngine } from './eng/client'
import { playGame, type SimJob, type SimResult } from './sim'

export type FromWorker = { type: 'ready' } | { type: 'fail' } | { type: 'result'; result: SimResult }

const post = (m: FromWorker) => self.postMessage(m)
loadEngine().then(() => post({ type: 'ready' }), () => post({ type: 'fail' }))
self.onmessage = (e: MessageEvent<SimJob>) => { void playGame(e.data).then(result => post({ type: 'result', result })) }
