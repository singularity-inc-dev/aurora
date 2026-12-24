import type { AppState } from '../../api/_lib/state'

/** What the screens draw is exactly what the server answers (GET /api/handover?action=state). Types only: no server code comes along. */
export type Data = AppState
export type Job = Data['jobs'][number]
export type Step = Job['steps'][number]
export type Check = Job['checks'][number]
export type Agent = Data['agents'][number]
export type Report = Data['reports'][number]
export type Channel = Data['channels'][number]
export type Proj = Data['projects'][number]
export type { CodeMapView as CodeMap, EveryProject, MapEvent } from '../../api/_lib/codemap'
export type Talk = Data['talks'][number]
export type Line = { id: string; who: 'me' | 'hardy'; text: string; job: string | null; at: string }
export type Note = Data['notes'][number]
export type Repeat = Data['repeats'][number]
export type Live = Data['live'][number]
export type Here = Data['here'][number]
export type Branches = { names: string[]; main: string | null; from: 'github' | 'helper' | null }
export type Share = { who: string; label: string; credits: number }
export type Changes = { files: Array<{ path: string; added: number; removed: number; diff: string[] }> | null; link: string | null; why: string | null }
