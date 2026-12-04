import { readState, writeState } from './storage'
import { fields, seedRecords } from '../domain/records'
import { controls } from '../domain/controls'
import { createSnapshot } from './snapshots'
import { validateFields } from './validation'
import { createBlindQuestion, gradeAnswer, seedBlindState, validateQuestionInput } from '../domain/blind'
import type {
  AnswerMap,
  BlindQuestion,
  BlindQuestionInput,
  BlindState,
  BlindSubmission,
  Item,
  Parameters,
  Role,
  State,
} from './types'

export type ActionResult = { error?: string; id?: string }

function defaultState(): State {
  return {
    items: structuredClone(seedRecords),
    runs: [],
    handoffs: [],
    role: 'operator',
    blind: seedBlindState(),
  }
}

function normalizeBlind(raw: unknown): BlindState {
  const fallback = seedBlindState()
  if (!raw || typeof raw !== 'object') return { questions: fallback.questions, submissions: [] }
  const data = raw as Partial<BlindState>
  return {
    questions: Array.isArray(data.questions) ? data.questions : fallback.questions,
    submissions: Array.isArray(data.submissions) ? data.submissions : [],
  }
}

function normalizeState(raw: State | undefined): State {
  const fallback = defaultState()
  if (!raw) return fallback
  return {
    items: Array.isArray(raw.items) && raw.items.length ? raw.items : fallback.items,
    runs: Array.isArray(raw.runs) ? raw.runs : [],
    handoffs: Array.isArray(raw.handoffs) ? raw.handoffs : [],
    role: raw.role === 'reviewer' || raw.role === 'reader' ? raw.role : 'operator',
    blind: normalizeBlind((raw as Partial<State>).blind),
  }
}

export function createWorkspace() {
  let current: State = normalizeState(readState())
  const observers = new Set<() => void>()

  function commit(next: State) {
    const error = writeState(next)
    if (!error) {
      current = next
      for (const refresh of observers) refresh()
    }
    return error
  }

  return {
    state: () => current,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    role(role: Role) { return commit({ ...current, role }) },
    save(source: Item) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const item = { ...source, name: source.name.trim(), group: source.group.trim(), values: { ...source.values } }
      if (!item.name || !item.group) return '请填写记录名称和分组。'
      const error = validateFields(fields, item.values)
      if (error) return error
      if (!item.id) return commit({ ...current, items: [...current.items, { ...item, id: crypto.randomUUID() }] })
      return commit({ ...current, items: current.items.map(existing => existing.id === item.id ? item : existing) })
    },
    remove(id: string) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      return commit({ ...current, items: current.items.filter(item => item.id !== id) })
    },
    run(parameters: Parameters, scenario: string, selected: string[]) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const items = current.items.filter(item => selected.includes(item.id))
      if (!items.length) return '请至少选择一条记录。'
      const error = validateFields(controls, parameters)
      if (error) return error
      try {
        const run = createSnapshot(items, parameters, scenario)
        return commit({ ...current, runs: [run, ...current.runs] })
      } catch {
        return '演算未完成，请检查当前输入和参数。'
      }
    },
    sign(runId: string, note: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后签发。'
      if (!note.trim()) return '请填写交接说明。'
      if (!current.runs.some(run => run.id === runId)) return '这份演算记录已经不存在。'
      if (current.handoffs.some(handoff => handoff.runId === runId)) return '这份记录已签发。'
      const handoffs = [{ runId, at: new Date().toISOString(), note: note.trim() }, ...current.handoffs]
      return commit({ ...current, handoffs })
    },

    // —— 领队盲测 ——

    /** 开题：校验并冻结当前转移规则快照；规则之后被编辑也只影响新题。 */
    createQuestion(input: BlindQuestionInput): ActionResult {
      if (current.role === 'reader') return { error: '访客身份不能开题，请切换到录入员或复核员。' }
      const error = validateQuestionInput(input)
      if (error) return { error }
      const question = createBlindQuestion(input, current.items, current.role)
      const saveError = commit({
        ...current,
        blind: { ...current.blind, questions: [question, ...current.blind.questions] },
      })
      return saveError ? { error: saveError } : { id: question.id }
    },

    deleteQuestion(id: string): string {
      if (current.role === 'reader') return '访客身份不能删除盲测题。'
      return commit({
        ...current,
        blind: { ...current.blind, questions: current.blind.questions.filter(question => question.id !== id) },
      })
    },

    /** 锁定答卷：清洗并落库为「已收卷·待评卷」，此后答案不可修改。 */
    lockSubmission(question: BlindQuestion, answers: AnswerMap): ActionResult {
      const clean: AnswerMap = {}
      for (const [state, columns] of Object.entries(answers)) {
        const row: Record<number, string> = {}
        for (const [remaining, action] of Object.entries(columns ?? {})) {
          const value = String(action ?? '').trim()
          const step = Number(remaining)
          if (value && Number.isInteger(step) && step >= 1 && step <= question.maxSteps) row[step] = value
        }
        if (Object.keys(row).length) clean[state] = row
      }
      const submission: BlindSubmission = {
        id: crypto.randomUUID(),
        questionId: question.id,
        question: structuredClone(question),
        answers: clean,
        lockedAt: new Date().toISOString(),
        status: 'locked',
        revealAttempts: 0,
      }
      const error = commit({
        ...current,
        blind: { ...current.blind, submissions: [submission, ...current.blind.submissions] },
      })
      return error ? { error } : { id: submission.id }
    },

    /**
     * 揭晓评卷：幂等。已出分的答卷直接返回原结论，不重新计分、不追加记录；
     * 中断后恢复的 locked 答卷在这里完成唯一一次出分。
     */
    revealSubmission(id: string): ActionResult {
      const submission = current.blind.submissions.find(item => item.id === id)
      if (!submission) return { error: '没有找到这份已收答卷。' }
      if (submission.status === 'graded' && submission.grade) return { id: submission.id }
      const grade = gradeAnswer(submission.question, submission.answers)
      const updated: BlindSubmission = {
        ...submission,
        status: 'graded',
        grade,
        revealAttempts: submission.revealAttempts + 1,
      }
      const error = commit({
        ...current,
        blind: {
          ...current.blind,
          submissions: current.blind.submissions.map(item => (item.id === id ? updated : item)),
        },
      })
      return error ? { error } : { id: updated.id }
    },
  }
}

export const workspace = createWorkspace()
