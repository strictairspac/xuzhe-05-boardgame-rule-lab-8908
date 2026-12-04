import type {
  AnswerMap,
  BlindGrade,
  BlindQuestion,
  BlindQuestionInput,
  BlindState,
  BlindWeather,
  FailingWalk,
  Item,
  WalkStep,
} from '../core/types'
import { seedRecords } from './records'

export const BLIND_WEATHERS: readonly BlindWeather[] = ['晴天', '雨天']
export const MIN_STEPS_LIMIT = 1
export const MAX_STEPS_LIMIT = 12

export const FAILURE_REASONS: Record<FailingWalk['code'], string> = {
  'missing-action': '漏填动作',
  blocked: '走不通',
  exhausted: '步数用完未到终局',
}

type Edge = { id: string; from: string; to: string; action: string }

/** 与规则推演一致的天气过滤：「任何」条件的转移在两种天气下都启用。 */
export function activeEdges(rules: Item[], weather: BlindWeather): Edge[] {
  return rules
    .filter(item => item.values.when === '任何' || item.values.when === weather)
    .map(({ id, values }) => ({
      id,
      from: String(values.from).trim(),
      to: String(values.to).trim(),
      action: String(values.action).trim(),
    }))
    .filter(edge => edge.from && edge.to && edge.action)
}

export function groupOutgoing(edges: Edge[]): Map<string, Edge[]> {
  const outgoing = new Map<string, Edge[]>()
  for (const edge of edges) {
    const group = outgoing.get(edge.from)
    if (group) group.push(edge)
    else outgoing.set(edge.from, [edge])
  }
  return outgoing
}

/** 答卷矩阵的剩余步数列：上限、上限-1、…、1（剩余 0 时只做终局判定，不需要动作）。 */
export function matrixColumns(maxSteps: number): number[] {
  return Array.from({ length: maxSteps }, (_, index) => maxSteps - index)
}

/** 矩阵行：起点在前，其余按规则中首次出现的顺序收集活动边涉及的状态。 */
export function matrixStates(edges: Edge[], start: string): string[] {
  const states = [start]
  for (const edge of edges) {
    for (const state of [edge.from, edge.to]) {
      if (!states.includes(state)) states.push(state)
    }
  }
  return states
}

export function cellKey(state: string, remaining: number): string {
  return state + '\u0000' + remaining
}

/**
 * 规则图中所有可能走到的 (状态, 剩余步数) 情境，用于在矩阵上标注「受检情境」。
 * 剩余步数随深度递减，循环状态不会造成无限枚举。
 */
export function reachableCells(edges: Edge[], start: string, maxSteps: number): Set<string> {
  const outgoing = groupOutgoing(edges)
  const seen = new Set<string>([cellKey(start, maxSteps)])
  const queue: Array<[string, number]> = [[start, maxSteps]]
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const [state, remaining] = queue[cursor]
    if (remaining <= 0) continue
    for (const edge of outgoing.get(state) ?? []) {
      const key = cellKey(edge.to, remaining - 1)
      if (!seen.has(key)) {
        seen.add(key)
        queue.push([edge.to, remaining - 1])
      }
    }
  }
  return seen
}

export type ActionOption = { action: string; available: boolean; conditions: string[] }

/** 某状态在快照规则里登记过的全部动作（含其他天气限定的动作，允许新人误选以触发「走不通」）。 */
export function actionOptions(rules: Item[], state: string, weather: BlindWeather): ActionOption[] {
  const options = new Map<string, ActionOption>()
  for (const item of rules) {
    if (String(item.values.from).trim() !== state) continue
    const action = String(item.values.action).trim()
    if (!action) continue
    const condition = String(item.values.when).trim() || '任何'
    const option = options.get(action) ?? { action, available: false, conditions: [] }
    if (!option.conditions.includes(condition)) option.conditions.push(condition)
    if (condition === '任何' || condition === weather) option.available = true
    options.set(action, option)
  }
  return [...options.values()]
}

export function getAnswer(answers: AnswerMap, state: string, remaining: number): string {
  const row = answers[state]
  if (!row) return ''
  return String(row[remaining] ?? '').trim()
}

/** BFS 最短动作链；不可达返回 null。 */
export function shortestPath(edges: Edge[], start: string, finish: string): Edge[] | null {
  if (start === finish) return []
  const parents = new Map<string, Edge | null>([[start, null]])
  const outgoing = groupOutgoing(edges)
  const queue = [start]
  for (const state of queue) {
    for (const edge of outgoing.get(state) ?? []) {
      if (parents.has(edge.to)) continue
      parents.set(edge.to, edge)
      if (edge.to === finish) {
        const path: Edge[] = []
        let cursor: Edge | null = edge
        while (cursor) {
          path.unshift(cursor)
          cursor = parents.get(cursor.from) ?? null
        }
        return path
      }
      queue.push(edge.to)
    }
  }
  return null
}

export type PrecheckHint = { reachable: boolean; length: number | null; actions: string[] }

/** 开题表单的规则预检：只提示题面可行性，不参与答卷评卷。 */
export function precheck(rules: Item[], weather: BlindWeather, start: string, finish: string): PrecheckHint {
  const s = start.trim()
  const f = finish.trim()
  if (!s || !f) return { reachable: false, length: null, actions: [] }
  const path = shortestPath(activeEdges(rules, weather), s, f)
  return path ? { reachable: true, length: path.length, actions: path.map(edge => edge.action) } : { reachable: false, length: null, actions: [] }
}

export function validateQuestionInput(input: BlindQuestionInput): string {
  if (!BLIND_WEATHERS.includes(input.weather)) return '请选择盲测天气。'
  if (!input.start.trim()) return '请填写起点状态。'
  if (!input.finish.trim()) return '请填写终局状态。'
  if (!Number.isInteger(input.maxSteps) || input.maxSteps < MIN_STEPS_LIMIT || input.maxSteps > MAX_STEPS_LIMIT) {
    return `步数上限需为 ${MIN_STEPS_LIMIT}–${MAX_STEPS_LIMIT} 之间的整数。`
  }
  return ''
}

export function defaultQuestionLabel(input: BlindQuestionInput): string {
  return `${input.weather}领队盲测 · ${input.start.trim()}→${input.finish.trim()} · 上限${input.maxSteps}步`
}

export function createBlindQuestion(input: BlindQuestionInput, rules: Item[], createdBy: BlindQuestion['createdBy']): BlindQuestion {
  const label = input.label.trim() || defaultQuestionLabel(input)
  return {
    id: crypto.randomUUID(),
    label,
    weather: input.weather,
    start: input.start.trim(),
    finish: input.finish.trim(),
    maxSteps: input.maxSteps,
    rules: structuredClone(rules),
    createdAt: new Date().toISOString(),
    createdBy,
  }
}

/** 首次打开时装载一道样题，规则快照取自内置样例转移。 */
export function seedBlindState(): BlindState {
  const question: BlindQuestion = {
    id: 'blind-seed-sunny-01',
    label: '样题·晴天邮路（领信→交信，上限 6 步）',
    weather: '晴天',
    start: '领信',
    finish: '交信',
    maxSteps: 6,
    rules: structuredClone(seedRecords),
    createdAt: new Date().toISOString(),
    createdBy: 'operator',
    seed: true,
  }
  return { questions: [question], submissions: [] }
}

/**
 * 评卷：按答卷策略从起点枚举所有走法分支。
 * 每个 (状态, 剩余步数) 只查一次答卷动作；同一动作若对应多条转移则逐分支核验。
 * 任一分支出现漏填、走不通或步数用尽未到终局，立即判定不通过，并返回该条失败走法。
 */
export function gradeAnswer(question: BlindQuestion, answers: AnswerMap): BlindGrade {
  const edges = activeEdges(question.rules, question.weather)
  const outgoing = groupOutgoing(edges)
  const columns = matrixColumns(question.maxSteps)
  const rows = matrixStates(edges, question.start)

  let cellTotal = 0
  let filledCells = 0
  for (const state of rows) {
    for (const remaining of columns) {
      cellTotal += 1
      if (getAnswer(answers, state, remaining)) filledCells += 1
    }
  }

  let checkedWalks = 0
  let checkedTransitions = 0
  let firstSuccess: WalkStep[] | undefined
  let failure: FailingWalk | undefined

  function buildFailure(
    code: FailingWalk['code'],
    state: string,
    remaining: number,
    steps: WalkStep[],
    message: string,
    attemptedAction?: string,
  ): FailingWalk {
    checkedWalks += 1
    return {
      code,
      reason: FAILURE_REASONS[code],
      message,
      walkNo: checkedWalks,
      steps: steps.map(step => ({ ...step })),
      atState: state,
      atRemaining: remaining,
      attemptedAction,
    }
  }

  function explore(state: string, remaining: number, steps: WalkStep[]): FailingWalk | null {
    if (state === question.finish) {
      checkedWalks += 1
      if (!firstSuccess) firstSuccess = steps.map(step => ({ ...step }))
      return null
    }
    if (remaining <= 0) {
      return buildFailure(
        'exhausted',
        state,
        remaining,
        steps,
        `步数上限 ${question.maxSteps} 步已用完，走法停在「${state}」，仍未抵达终局「${question.finish}」。`,
      )
    }

    const action = getAnswer(answers, state, remaining)
    if (!action) {
      return buildFailure(
        'missing-action',
        state,
        remaining,
        steps,
        `走到「${state}」时还剩 ${remaining} 步，但答卷在该情境下漏填动作，这条走法无法继续。`,
        '',
      )
    }

    const candidates = outgoing.get(state)?.filter(edge => edge.action === action) ?? []
    if (candidates.length === 0) {
      return buildFailure(
        'blocked',
        state,
        remaining,
        steps,
        `在「${state}」还剩 ${remaining} 步时指定动作「${action}」，但${question.weather}规则中该状态下没有这条可用转移，走不通。`,
        action,
      )
    }

    for (const edge of candidates) {
      checkedTransitions += 1
      const step: WalkStep = {
        no: steps.length + 1,
        state,
        remaining,
        action,
        to: edge.to,
        edgeId: edge.id,
      }
      const found = explore(edge.to, remaining - 1, [...steps, step])
      if (found) return found
    }
    return null
  }

  failure = explore(question.start, question.maxSteps, []) ?? undefined
  const hintPath = shortestPath(edges, question.start, question.finish)

  return {
    pass: !failure,
    gradedAt: new Date().toISOString(),
    checkedWalks,
    checkedTransitions,
    cellTotal,
    filledCells,
    failure,
    samplePath: firstSuccess,
    shortestHint: hintPath ? hintPath.length : null,
  }
}
