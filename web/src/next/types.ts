import type { AppState } from '../../api/_lib/state'

/** What the screens draw is exactly what the server answers (GET /api/handover?action=state). Types only: no server code comes along. */
export type Data = AppState
export type Job = Data['jobs'][number]
export type Step = Job['steps'][number]
export type Check = Job['checks'][number]
export type Agent = Data['agents'][number]
export type Report = Data['reports'][number]
export type Channel = Data['channels'][number]
export type Share = { who: string; label: string; credits: number }
export type Changes = { files: Array<{ path: string; added: number; removed: number; diff: string[] }> | null; link: string | null; why: string | null }
