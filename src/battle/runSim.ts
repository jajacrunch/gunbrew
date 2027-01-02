// Plays a list of simulator games: a small pool of workers, or short slices on the main thread if they can't start.
import { playGame, type SimJob, type SimResult } from './sim'
import type { FromWorker } from './simWorker'

export function runSim(jobs: SimJob[], onResult: (r: SimResult) => void, onDone: () => void, onFallback?: () => void): () => void {
  let stopped = false, next = 0, done = 0, fellBack = false
  let workers: Worker[] = []
  const finished = new Set<SimJob>()
  const record = (job: SimJob, r: SimResult) => {
    if (stopped || finished.has(job)) return
    finished.add(job)
    onResult(r)
    if (++done === jobs.length) { stop(); onDone() }
  }
  const stop = () => { stopped = true; workers.forEach(w => w.terminate()); workers = [] }

  const onMain = async () => {
    if (fellBack || stopped) return
    fellBack = true
    workers.forEach(w => w.terminate()); workers = []
    onFallback?.()
    let last = performance.now()
    const pause = async () => {
      if (performance.now() - last < 30) return
      await new Promise(res => setTimeout(res, 0))
      last = performance.now()
      if (stopped) throw new Error('stopped') // ends the current game early
    }
    for (const job of jobs) {
      if (stopped) return
      if (finished.has(job)) continue
      await new Promise(res => setTimeout(res, 0))
      const r = await playGame(job, pause)
      record(job, r)
    }
  }

  const start = () => {
    const w = new Worker(new URL('./simWorker.ts', import.meta.url), { type: 'module' })
    let job: SimJob | undefined
    const feed = () => { job = jobs[next++]; if (job) w.postMessage(job) }
    w.onmessage = (e: MessageEvent<FromWorker>) => {
      if (e.data.type === 'fail') return void onMain()
      if (e.data.type === 'result' && job) record(job, e.data.result)
      if (!stopped) feed()
    }
    w.onerror = () => void onMain()
    workers.push(w)
  }

  try {
    // leave a core free for the screen
    const n = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1, jobs.length))
    for (let i = 0; i < n; i++) start()
  } catch { void onMain() }
  return stop
}
