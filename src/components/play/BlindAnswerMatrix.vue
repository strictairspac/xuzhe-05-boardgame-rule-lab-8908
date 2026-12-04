<script setup lang="ts">
import { computed } from 'vue'
import { actionOptions, activeEdges, matrixColumns, matrixStates, reachableCells } from '../../domain/blind'
import type { AnswerMap, BlindQuestion } from '../../core/types'

const props = defineProps<{ question: BlindQuestion; answers: AnswerMap; readonly?: boolean }>()
const emit = defineEmits<{ update: [answers: AnswerMap] }>()

const columns = computed(() => matrixColumns(props.question.maxSteps))
const edges = computed(() => activeEdges(props.question.rules, props.question.weather))
const rows = computed(() => matrixStates(edges.value, props.question.start))
const reachable = computed(() => reachableCells(edges.value, props.question.start, props.question.maxSteps))

function cellValue(state: string, remaining: number): string {
  const row = props.answers[state]
  return row ? String(row[remaining] ?? '') : ''
}

function isReachable(state: string, remaining: number): boolean {
  return reachable.value.has(state + '\u0000' + remaining)
}

function optionsFor(state: string) {
  return actionOptions(props.question.rules, state, props.question.weather)
}

function setCell(state: string, remaining: number, event: Event) {
  const action = (event.target as HTMLSelectElement).value
  const next: AnswerMap = {
    ...props.answers,
    [state]: { ...(props.answers[state] ?? {}), [remaining]: action },
  }
  emit('update', next)
}

const filledCount = computed(() => {
  let count = 0
  for (const state of rows.value) for (const remaining of columns.value) {
    if (cellValue(state, remaining).trim()) count += 1
  }
  return count
})
</script>

<template>
  <div class="answer-sheet" data-testid="blind-answer-sheet">
    <div class="sheet-meta">
      <span>按「所在状态 + 剩余步数」逐格指定领队动作；留空的情境若被走法走到，即判漏填。</span>
      <StatusPill :tone="filledCount ? 'good' : 'neutral'">已填 {{ filledCount }} / {{ rows.length * columns.length }} 格</StatusPill>
    </div>
    <div class="matrix-scroll">
      <table class="answer-matrix" data-testid="blind-answer-matrix">
        <thead>
          <tr>
            <th scope="col" class="matrix-rowhead">所在状态 ＼ 剩余步数</th>
            <th v-for="remaining in columns" :key="remaining" scope="col" :data-testid="`blind-col-${remaining}`">
              剩 {{ remaining }} 步
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="state in rows" :key="state">
            <th scope="row" class="matrix-rowhead">
              <span class="state-name">{{ state }}</span>
              <small v-if="state === question.finish">终局</small>
              <small v-else-if="state === question.start">起点</small>
            </th>
            <td v-for="remaining in columns" :key="remaining" :class="{ 'cell-hot': isReachable(state, remaining) }">
              <div class="cell-wrap">
                <span v-if="isReachable(state, remaining)" class="reach-dot" title="该情境可能在某条走法中出现" aria-hidden="true" />
                <select
                  :value="cellValue(state, remaining)"
                  :disabled="readonly"
                  :class="{ 'cell-filled': !!cellValue(state, remaining) }"
                  :data-testid="`blind-cell-${state}-${remaining}`"
                  :data-state="state"
                  :data-remaining="remaining"
                  :data-reachable="String(isReachable(state, remaining))"
                  :aria-label="`状态 ${state} 剩余 ${remaining} 步的动作`"
                  @change="setCell(state, remaining, $event)"
                >
                  <option value="">— 未填写 —</option>
                  <optgroup v-if="optionsFor(state).some(option => option.available)" label="当前天气可用动作">
                    <option v-for="option in optionsFor(state).filter(item => item.available)" :key="option.action" :value="option.action">
                      {{ option.action }}
                    </option>
                  </optgroup>
                  <optgroup v-if="optionsFor(state).some(option => !option.available)" label="其他天气限定（本题不可用）">
                    <option v-for="option in optionsFor(state).filter(item => !item.available)" :key="option.action" :value="option.action">
                      {{ option.action }}（{{ option.conditions.join('/') }}）
                    </option>
                  </optgroup>
                  <option v-if="!optionsFor(state).length" value="" disabled>该状态未登记动作</option>
                </select>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p class="matrix-legend"><span class="reach-dot" aria-hidden="true" /> 圆点标记规则图中可能走到的「状态 × 剩余步数」情境；没有圆点的格子不会被任何走法查到。</p>
  </div>
</template>
