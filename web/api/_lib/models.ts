import type { AgentRow, CardStep } from './types.js'

/**
 * The models a person can pick. Names are what `claude --model` and `codex exec -m` accept (code.claude.com/docs/en/model-config and
 * learn.chatgpt.com/docs/models, read on 24 December 2026). The Claude names always mean the newest model of that family.
 */
export type Tool = AgentRow['tool']
export interface Model { id: string; tool: Tool; name: string; hint: string }
export const MODELS: Model[] = [
  { id: 'opus', tool: 'claude', name: 'Claude Opus 5.6', hint: 'Hard work' },
  { id: 'sonnet', tool: 'claude', name: 'Claude Sonnet 5.6', hint: 'Everyday work' },
  { id: 'haiku', tool: 'claude', name: 'Claude Haiku 5.5', hint: 'Small and quick' },
  { id: 'fable', tool: 'claude', name: 'Claude Fable 5.2', hint: 'Hardest work, may cost extra on your plan' },
  { id: 'gpt-6.2-sol', tool: 'codex', name: 'GPT-6.2 Sol', hint: 'Everyday work' },
  { id: 'gpt-6.3-astra', tool: 'codex', name: 'GPT-6.3 Astra', hint: 'Hardest work, if your plan has it' },
  { id: 'gpt-6.1-terra', tool: 'codex', name: 'GPT-6.1 Terra', hint: 'Small and quick' },
]
export const EFFORTS = ['auto', 'low', 'medium', 'high', 'xhigh'] as const
export type Effort = (typeof EFFORTS)[number]
export const modelOf = (id: unknown) => MODELS.find(m => m.id === id)
export const isEffort = (v: unknown): v is Effort => EFFORTS.includes(v as Effort)

/**
 * What one step runs on. Auto goes by the size of the step and moves up when a try was sent back, so small steps stay cheap and a step
 * that turned out hard gets more thinking. Codex keeps its own model on Auto, because which ones a plan has differs.
 */
export function choose(s: Pick<CardStep, 'minutes' | 'tries'>, tool: Tool, model = 'auto', effort = 'auto'): { model: string | null; effort: string; why: string } {
  const again = s.tries >= 1, size = s.minutes <= 25 ? 0 : s.minutes <= 75 ? 1 : 2, level = Math.min(3, size + (again ? 1 : 0)), picked = modelOf(model)
  const how = isEffort(effort) && effort !== 'auto' ? effort : (['low', 'medium', 'high', 'xhigh'] as const)[level]
  if (picked && picked.tool === tool) return { model: picked.id, effort: how, why: 'You picked it' }
  const why = again ? 'The last try was sent back, so Auto moved up' : size === 0 ? 'A small step' : size === 1 ? 'A medium step' : 'A big step'
  return { model: tool === 'claude' ? (level === 0 ? 'sonnet' : 'opus') : null, effort: how, why }
}
