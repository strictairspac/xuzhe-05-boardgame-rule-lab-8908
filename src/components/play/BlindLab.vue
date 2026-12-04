<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { rowTime } from '../../core/workspace'
import { useWorkspace, workspace } from '../../store'
import type { AnswerMap, BlindQuestion, BlindSubmission } from '../../core/types'
import BlindQuestionForm from './BlindQuestionForm.vue'
import BlindAnswerMatrix from './BlindAnswerMatrix.vue'
import BlindVerdict from './BlindVerdict.vue'

const app = useWorkspace()
const blind = computed(() => app.state.blind)
const canAuthor = computed(() => app.state.role !== 'reader')

const showCreate = ref(false)
const activeQuestionId = ref('')
const activeSubmissionId = ref('')
const draft = ref<AnswerMap>({})
const lockError = ref('')
const revealError = ref('')
const confirmDeleteId = ref('')

const questions = computed(() => blind.value.questions)
const submissions = computed(() => blind.value.submissions)
const recoverable = computed(() => submissions.value.filter(item => item.status === 'locked'))

const activeQuestion = computed<BlindQuestion | null>(
  () => questions.value.find(question => question.id === activeQuestionId.value) ?? null,
)
const activeSubmission = computed<BlindSubmission | null>(
  () => submissions.value.find(item => item.id === activeSubmissionId.value) ?? null,
)

onMounted(() => {
  // 评卷中断后重开页面：优先恢复最近一份已收但未揭晓的答卷；否则打开最新题的答卷矩阵。
  const pending = recoverable.value[0]
  if (pending) {
    activeSubmissionId.value = pending.id
    return
  }
  const first = questions.value[0]
  if (first) activeQuestionId.value = first.id
})

function startAnswer(question: BlindQuestion) {
  activeSubmissionId.value = ''
  activeQuestionId.value = question.id
  draft.value = {}
  lockError.value = ''
  revealError.value = ''
  showCreate.value = false
}

function openSubmission(submission: BlindSubmission) {
  activeSubmissionId.value = submission.id
  activeQuestionId.value = submission.questionId
  revealError.value = ''
}

function resumeAndReveal(submission: BlindSubmission) {
  openSubmission(submission)
  reveal()
}

function backToRoster() {
  activeQuestionId.value = ''
  activeSubmissionId.value = ''
  draft.value = {}
  lockError.value = ''
  revealError.value = ''
}

function onCreated(id: string) {
  showCreate.value = false
  if (id) startAnswer(questions.value.find(question => question.id === id) ?? questions.value[0])
}

function lockPaper() {
  if (!activeQuestion.value) return
  lockError.value = ''
  const result = workspace.lockSubmission(activeQuestion.value, draft.value)
  if (result.error) {
    lockError.value = result.error
    return
  }
  draft.value = {}
  activeSubmissionId.value = result.id ?? ''
}

function reveal() {
  if (!activeSubmission.value) return
  revealError.value = ''
  const result = workspace.revealSubmission(activeSubmission.value.id)
  if (result.error) revealError.value = result.error
}

function retake() {
  const paper = activeSubmission.value?.question
  if (paper) startAnswer(paper)
}

function askDelete(id: string) {
  if (confirmDeleteId.value === id) {
    workspace.deleteQuestion(id)
    confirmDeleteId.value = ''
    if (activeQuestionId.value === id && !activeSubmissionId.value) backToRoster()
  } else {
    confirmDeleteId.value = id
  }
}
</script>

<template>
  <section class="blind-lab" data-testid="blind-lab">
    <div class="blind-flow" data-testid="blind-flow">
      <span><b>1 开题</b>定天气、起终点、步数上限</span>
      <span aria-hidden="true">→</span>
      <span><b>2 答卷</b>按状态与剩余步数指定动作</span>
      <span aria-hidden="true">→</span>
      <span><b>3 锁定</b>答卷落库、不可修改</span>
      <span aria-hidden="true">→</span>
      <span><b>4 揭晓</b>出评卷结论与失败走法</span>
    </div>

    <div v-if="recoverable.length" class="recover-banner" role="status" data-testid="blind-recover-banner">
      已从本机存储恢复 {{ recoverable.length }} 份锁定后尚未揭晓的已收答卷，可继续评卷；同一份答卷重试不会重复出分。
    </div>

    <div class="blind-grid">
      <aside class="blind-rail">
        <section class="panel blind-rail-panel">
          <div class="rail-head">
            <h2>盲测题单 <small>{{ questions.length }}</small></h2>
            <AppButton v-if="canAuthor" primary data-testid="blind-new-question" @click="showCreate = !showCreate">
              {{ showCreate ? '收起开题' : '新开盲测题' }}
            </AppButton>
          </div>
          <p v-if="!canAuthor" class="role-hint">当前为访客身份：可答卷、锁定与查看结论；开题请切换为录入员或复核员。</p>
          <BlindQuestionForm v-if="showCreate && canAuthor" @created="onCreated" @cancel="showCreate = false" />

          <ul class="blind-question-list">
            <li v-for="question in questions" :key="question.id" class="blind-q-card"
              :class="{ active: activeQuestionId === question.id || activeSubmission?.questionId === question.id }">
              <button type="button" class="blind-q-main" :data-testid="`blind-question-card-${question.id}`" @click="startAnswer(question)">
                <strong>{{ question.label }}</strong>
                <span class="chip-row">
                  <StatusPill>{{ question.weather }}</StatusPill>
                  <StatusPill>{{ question.start }} → {{ question.finish }}</StatusPill>
                  <StatusPill>上限 {{ question.maxSteps }} 步</StatusPill>
                </span>
                <small>{{ rowTime(question.createdAt) }} · 规则快照 {{ question.rules.length }} 条<template v-if="question.seed"> · 内置样题</template></small>
              </button>
              <button v-if="canAuthor" type="button" class="small-button blind-q-delete"
                :data-testid="`blind-delete-question-${question.id}`" @click="askDelete(question.id)">
                {{ confirmDeleteId === question.id ? '确认删除？' : '删除' }}
              </button>
            </li>
          </ul>
          <p v-if="!questions.length && !showCreate" class="empty">题单为空。点击「新开盲测题」，先定天气、起终点和步数上限。</p>
        </section>

        <section class="panel blind-rail-panel">
          <h2>已收答卷 <small>{{ submissions.length }}</small></h2>
          <ul class="blind-sub-list">
            <li v-for="submission in submissions" :key="submission.id" class="blind-sub-card"
              :class="{ active: activeSubmissionId === submission.id }">
              <button type="button" class="blind-sub-main" :data-testid="`blind-submission-card-${submission.id}`" @click="openSubmission(submission)">
                <strong>{{ submission.question.label }}</strong>
                <small>{{ rowTime(submission.lockedAt) }} 锁定 · 答卷编号 {{ submission.id.slice(0, 8) }}</small>
                <StatusPill v-if="submission.status === 'locked'" tone="warn" data-testid="blind-sub-status-locked">已收卷·待评卷</StatusPill>
                <StatusPill v-else :tone="submission.grade?.pass ? 'good' : 'warn'" data-testid="blind-sub-status-graded">
                  {{ submission.grade?.pass ? '评卷通过' : '评卷不通过' }}
                </StatusPill>
              </button>
              <AppButton v-if="submission.status === 'locked'" class="blind-resume" data-testid="blind-resume-grade" @click="resumeAndReveal(submission)">
                恢复并评卷
              </AppButton>
            </li>
          </ul>
          <p v-if="!submissions.length" class="rail-note">锁定的答卷保存在当前浏览器存储中；评卷中断后重新打开本页即可恢复，已出分的答卷只保留同一份结论。</p>
        </section>
      </aside>

      <div class="blind-stage">
        <section v-if="activeQuestion && !activeSubmission" class="panel blind-paper" data-testid="blind-taking">
          <header class="paper-head">
            <div>
              <h2>{{ activeQuestion.label }}</h2>
              <p>新人按题面条件填写领队动作；锁定前可随时修改，锁定后才揭晓评卷结论。</p>
            </div>
            <button type="button" class="app-link paper-back" @click="backToRoster">返回题单</button>
          </header>
          <div class="fact-row" data-testid="blind-facts">
            <span class="fact"><b>天气</b>{{ activeQuestion.weather }}</span>
            <span class="fact"><b>起点</b>{{ activeQuestion.start }}</span>
            <span class="fact"><b>终局</b>{{ activeQuestion.finish }}</span>
            <span class="fact"><b>步数上限</b>{{ activeQuestion.maxSteps }}</span>
            <span class="fact"><b>规则快照</b>{{ activeQuestion.rules.length }} 条转移（开题冻结）</span>
          </div>
          <BlindAnswerMatrix :question="activeQuestion" :answers="draft" @update="draft = $event" />
          <div class="actions action-row lock-row">
            <AppButton primary data-testid="blind-lock-button" @click="lockPaper">锁定答卷</AppButton>
            <span class="lock-hint">锁定后答案不可修改；随后点击「揭晓评卷结论」查看判定与一条失败走法。</span>
          </div>
          <p v-if="lockError" class="feedback" role="alert" data-testid="blind-lock-error">{{ lockError }}</p>
        </section>

        <section v-else-if="activeSubmission" class="panel blind-paper" data-testid="blind-paper-view">
          <header class="paper-head">
            <div>
              <h2>{{ activeSubmission.question.label }}</h2>
              <p>答卷编号 {{ activeSubmission.id.slice(0, 8) }} · {{ rowTime(activeSubmission.lockedAt) }} 锁定 · 题面规则快照 {{ activeSubmission.question.rules.length }} 条</p>
            </div>
            <button type="button" class="app-link paper-back" @click="backToRoster">返回题单</button>
          </header>

          <ol class="phase-track" aria-label="盲测流程进度">
            <li class="done">开题</li>
            <li class="done">填写</li>
            <li class="done">锁定</li>
            <li :class="{ done: activeSubmission.status === 'graded' }">揭晓评卷</li>
          </ol>

          <BlindAnswerMatrix :question="activeSubmission.question" :answers="activeSubmission.answers" readonly />

          <div class="actions action-row lock-row">
            <template v-if="activeSubmission.status === 'locked'">
              <AppButton primary data-testid="blind-reveal-button" @click="reveal">揭晓评卷结论</AppButton>
              <span class="lock-hint">答卷已锁定并收录；评卷只依据这份冻结题面，规则后续改动不影响本卷。</span>
            </template>
            <template v-else>
              <AppButton secondary data-testid="blind-reveal-again" @click="reveal">查看已存档结论</AppButton>
              <AppButton data-testid="blind-retake" @click="retake">按同题再答一份</AppButton>
              <span class="lock-hint">结论已随答卷存档；重复查看或重试不会重复出分。</span>
            </template>
          </div>
          <p v-if="revealError" class="feedback" role="alert" data-testid="blind-reveal-error">{{ revealError }}</p>

          <BlindVerdict
            v-if="activeSubmission.grade"
            :grade="activeSubmission.grade"
            :question="activeSubmission.question"
            :attempts="activeSubmission.revealAttempts"
          />
          <section v-else class="pending-reveal" data-testid="blind-pending-reveal">
            <h3>答卷已锁定，评卷尚未揭晓</h3>
            <p>点击「揭晓评卷结论」后，系统会枚举全部走法：任一走法漏填动作、走不通，或用完步数仍未到终局，即判不通过，并给出一条失败走法。</p>
          </section>
        </section>

        <section v-else class="panel blind-empty" data-testid="blind-stage-empty">
          <span class="hero-kicker">领队盲测</span>
          <h2>给新人的第一张盲测判例单</h2>
          <p>开题时固定天气、起点、终局与步数上限；新人答卷按「所在状态 × 剩余步数」为每个情境指定动作。</p>
          <ul class="rule-criteria">
            <li><b>漏填动作</b>：某条走法走到的情境在答卷里没有动作。</li>
            <li><b>走不通</b>：指定动作在当前天气与状态下没有可用转移。</li>
            <li><b>步数耗尽</b>：用完步数仍未抵达终局。</li>
          </ul>
          <p>出现任意一种情况即判不过，并回放一条失败走法；先锁定答卷，再揭晓结论。</p>
          <AppButton v-if="canAuthor" primary data-testid="blind-empty-create" @click="showCreate = true">新开盲测题</AppButton>
          <p v-else class="role-hint">访客身份不能开题，请切换到录入员或复核员。</p>
        </section>
      </div>
    </div>
  </section>
</template>
