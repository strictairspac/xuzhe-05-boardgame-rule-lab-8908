<script setup lang="ts">
import { computed } from 'vue'
import MetricsStrip from '../MetricsStrip.vue'
import type { BlindGrade, BlindQuestion, Metric } from '../../core/types'

const props = defineProps<{ grade: BlindGrade; question: BlindQuestion; attempts?: number }>()

const metrics = computed<Metric[]>(() => [
  {
    label: '核验走法',
    value: String(props.grade.checkedWalks),
    detail: props.grade.pass ? '所有分支均在限内到终局' : `第 ${props.grade.failure?.walkNo ?? 1} 条走法失败`,
  },
  { label: '核验转移', value: String(props.grade.checkedTransitions), detail: '同一动作的多后继逐分支核验' },
  { label: '已填情境', value: `${props.grade.filledCells}/${props.grade.cellTotal}`, detail: '状态 × 剩余步矩阵' },
  {
    label: '最短通关',
    value: props.grade.shortestHint === null ? '不可达' : `${props.grade.shortestHint} 步`,
    detail: '本题冻结的规则快照',
  },
])
</script>

<template>
  <section class="verdict" :class="grade.pass ? 'is-pass' : 'is-fail'" data-testid="blind-verdict" aria-live="polite">
    <div class="verdict-head">
      <StatusPill :tone="grade.pass ? 'good' : 'warn'" data-testid="blind-verdict-pill">
        评卷结论：{{ grade.pass ? '通过' : '不通过' }}
      </StatusPill>
      <h3 data-testid="blind-verdict-headline">
        {{ grade.pass
          ? `全部走法均在 ${question.maxSteps} 步内抵达「${question.finish}」`
          : `判不过：${grade.failure?.reason ?? '存在失败走法'}` }}
      </h3>
      <p>
        <template v-if="grade.pass">
          按这份答卷的策略枚举全部走法分支，没有出现漏填、走不通或步数耗尽未到终局。
          <template v-if="attempts && attempts > 1">本结论为已存档结果，第 {{ attempts }} 次查看未重复出分。</template>
        </template>
        <template v-else>
          只要存在一条不合规走法即整份答卷判不过。以下给出评卷中最先定位到的一条失败走法，可据此回到矩阵补正。
        </template>
      </p>
      <MetricsStrip :metrics="metrics" />
    </div>

    <section v-if="grade.failure" class="walk-panel fail-walk" data-testid="blind-failing-walk">
      <div class="walk-panel-head">
        <h4>一条失败走法 · {{ grade.failure.reason }}</h4>
        <StatusPill tone="warn">第 {{ grade.failure.walkNo }} 条核验走法</StatusPill>
      </div>
      <p class="walk-message" data-testid="blind-failure-message">{{ grade.failure.message }}</p>
      <ol class="walk-chain">
        <li class="chain-node chain-start" data-testid="blind-walk-start">
          <span class="chain-badge">开题起点</span>
          <strong>{{ question.start }}</strong>
          <small>剩余 {{ question.maxSteps }} 步</small>
        </li>
        <li v-for="step in grade.failure.steps" :key="step.no" class="chain-link" :data-testid="`blind-walk-step-${step.no}`">
          <div class="chain-action"><span class="chain-step-no">第 {{ step.no }} 步</span>动作「{{ step.action }}」</div>
          <div class="chain-move">{{ step.state }} <span class="chain-arrow" aria-hidden="true">→</span> {{ step.to }}
            <small>（动作前剩余 {{ step.remaining }} 步{{ step.edgeId ? ' · 规则 ' + step.edgeId : '' }}）</small>
          </div>
        </li>
        <li class="chain-node chain-fail" data-testid="blind-walk-failure">
          <span class="chain-badge">{{ grade.failure.reason }}</span>
          <strong>{{ grade.failure.atState }}</strong>
          <small v-if="grade.failure.code === 'exhausted'">剩余 0 步，步数上限用尽</small>
          <small v-else>失败情境：剩余 {{ grade.failure.atRemaining }} 步</small>
          <p v-if="grade.failure.code === 'blocked'" class="chain-detail">答卷指定动作：「{{ grade.failure.attemptedAction }}」，当前天气无可用转移。</p>
          <p v-else-if="grade.failure.code === 'missing-action'" class="chain-detail">该格子未填写动作。</p>
        </li>
      </ol>
    </section>

    <section v-else-if="grade.samplePath" class="walk-panel pass-walk" data-testid="blind-pass-path">
      <div class="walk-panel-head">
        <h4>一条通关走法</h4>
        <StatusPill tone="good">在限内抵达终局</StatusPill>
      </div>
      <p v-if="!grade.samplePath.length" class="walk-message">起点「{{ question.start }}」即终局「{{ question.finish }}」，零步通关。</p>
      <ol v-else class="walk-chain">
        <li class="chain-node chain-start">
          <span class="chain-badge">开题起点</span><strong>{{ question.start }}</strong><small>剩余 {{ question.maxSteps }} 步</small>
        </li>
        <li v-for="step in grade.samplePath" :key="step.no" class="chain-link" :data-testid="`blind-pass-step-${step.no}`">
          <div class="chain-action"><span class="chain-step-no">第 {{ step.no }} 步</span>动作「{{ step.action }}」</div>
          <div class="chain-move">{{ step.state }} <span class="chain-arrow" aria-hidden="true">→</span> {{ step.to }}
            <small>（动作前剩余 {{ step.remaining }} 步{{ step.edgeId ? ' · 规则 ' + step.edgeId : '' }}）</small>
          </div>
        </li>
        <li class="chain-node chain-end">
          <span class="chain-badge">抵达终局</span><strong>{{ question.finish }}</strong>
        </li>
      </ol>
    </section>
  </section>
</template>
