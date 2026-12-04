export type InputValue = string | number
export type Field = { key: string; label: string; type: 'number' | 'text' | 'select'; unit?: string; min?: number; max?: number; step?: number; options?: string[] }
export type Item = { id: string; name: string; group: string; values: Record<string, InputValue>; note: string }
export type Scenario = { name: string; description: string; values: Record<string, InputValue> }
export type Tone = 'good' | 'warn' | 'neutral'
export type Finding = { id: string; title: string; detail: string; value: string; tone: Tone }
export type Metric = { label: string; value: string; detail: string }
export type Mark = { label: string; value: number; limit?: number; group?: string }
export type Plot = { title: string; unit: string; marks: Mark[]; variant: 'bars' | 'line' | 'range' | 'matrix' | 'stack' }
export type Result = { headline: string; summary: string; metrics: Metric[]; findings: Finding[]; plot: Plot }
export type Parameters = Record<string, InputValue>

export type Role = 'operator' | 'reviewer' | 'reader'
export type Snapshot = { id: string; at: string; scenario: string; parameters: Parameters; inputs: string[]; result: Result }
export type Handoff = { runId: string; at: string; note: string }

// —— 领队盲测 ——
export type BlindWeather = '晴天' | '雨天'
export type BlindFailureCode = 'missing-action' | 'blocked' | 'exhausted'

export type BlindQuestionInput = {
  label: string
  weather: BlindWeather
  start: string
  finish: string
  maxSteps: number
}

/** 开题时冻结的题面：rules 是当时转移条目的深拷贝，之后规则改动只影响新题。 */
export type BlindQuestion = BlindQuestionInput & {
  id: string
  rules: Item[]
  createdAt: string
  createdBy: Role
  seed?: boolean
}

/** 答卷：state（所在状态） -> remainingSteps（剩余步数） -> 指定动作。 */
export type AnswerMap = Record<string, Record<number, string>>

export type WalkStep = {
  no: number
  state: string
  remaining: number
  action: string
  to: string
  edgeId?: string
}

export type FailingWalk = {
  code: BlindFailureCode
  reason: string
  message: string
  /** 这是本次评卷核验到的第几条走法（从 1 开始）。 */
  walkNo: number
  /** 失败前已经成功走完的动作链。 */
  steps: WalkStep[]
  atState: string
  atRemaining: number
  attemptedAction?: string
}

export type BlindGrade = {
  pass: boolean
  gradedAt: string
  checkedWalks: number
  checkedTransitions: number
  cellTotal: number
  filledCells: number
  /** 判不过时给出的一条失败走法。 */
  failure?: FailingWalk
  /** 判通过时记录的一条通关走法（用于结论展示）。 */
  samplePath?: WalkStep[]
  /** 题面快照规则下的最短通关步数；不可达为 null。 */
  shortestHint: number | null
}

/** 已收答卷：锁定即落库；评卷结果挂在同一条记录上，重试不会重复出分。 */
export type BlindSubmission = {
  id: string
  questionId: string
  /** 收卷时的题面快照（含规则），评卷与恢复都自包含。 */
  question: BlindQuestion
  answers: AnswerMap
  lockedAt: string
  status: 'locked' | 'graded'
  /** 实际执行评卷的次数；已出分后的查看/重试不再递增、不另出分。 */
  revealAttempts: number
  grade?: BlindGrade
}

export type BlindState = {
  questions: BlindQuestion[]
  submissions: BlindSubmission[]
}

export type State = { items: Item[]; runs: Snapshot[]; handoffs: Handoff[]; role: Role; blind: BlindState }
