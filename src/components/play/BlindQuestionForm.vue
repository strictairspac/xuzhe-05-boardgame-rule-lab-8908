<script setup lang="ts">
import { computed, ref } from 'vue'
import { useWorkspace, workspace } from '../../store'
import { BLIND_WEATHERS, MAX_STEPS_LIMIT, MIN_STEPS_LIMIT, precheck } from '../../domain/blind'
import type { BlindWeather } from '../../core/types'

const emit = defineEmits<{ created: [id: string]; cancel: [] }>()

const app = useWorkspace()
const label = ref('')
const weather = ref<BlindWeather>('晴天')
const start = ref('领信')
const finish = ref('交信')
const maxSteps = ref<number>(6)
const error = ref('')

const stateNames = computed(() => {
  const names = new Set<string>()
  for (const item of app.state.items) {
    names.add(String(item.values.from ?? '').trim())
    names.add(String(item.values.to ?? '').trim())
  }
  return [...names].filter(Boolean)
})

const hint = computed(() => precheck(app.state.items, weather.value, start.value, finish.value))
const hintTone = computed(() => {
  if (!start.value.trim() || !finish.value.trim()) return 'neutral'
  if (!hint.value.reachable) return 'warn'
  if ((hint.value.length ?? 0) > maxSteps.value) return 'warn'
  return 'good'
})
const hintText = computed(() => {
  if (!start.value.trim() || !finish.value.trim()) return '填写起点与终局后，可在此预览快照规则下的最短通关走法。'
  const result = hint.value
  if (!result.reachable) return `当前${weather.value}规则下，从「${start.value.trim()}」无法抵达「${finish.value.trim()}」：任何答卷都只会判不过，建议调整天气或起终点。`
  if ((result.length ?? 0) > maxSteps.value) return `最短通关需要 ${result.length} 步（${result.actions.join(' → ')}），超过步数上限 ${maxSteps.value}，合格答卷也无法在限内到终局。`
  return `当前规则下最短通关为 ${result.length} 步（${result.actions.join(' → ')}），步数上限 ${maxSteps.value} 可用。`
})

function submit() {
  error.value = ''
  const result = workspace.createQuestion({
    label: label.value,
    weather: weather.value,
    start: start.value,
    finish: finish.value,
    maxSteps: Number(maxSteps.value),
  })
  if (result.error) {
    error.value = result.error
    return
  }
  emit('created', result.id ?? '')
}
</script>

<template>
  <form class="blind-form" novalidate @submit.prevent="submit" data-testid="blind-question-form">
    <label class="field"><span>题目标注<small>选填，留空自动生成</small></span>
      <input v-model="label" type="text" maxlength="60" placeholder="例如：新人首训·晴天邮路" data-testid="blind-label" />
    </label>
    <div class="form-grid compact">
      <label class="field"><span>天气</span>
        <select v-model="weather" data-testid="blind-weather">
          <option v-for="item in BLIND_WEATHERS" :key="item" :value="item">{{ item }}</option>
        </select>
      </label>
      <label class="field"><span>步数上限<small>{{ MIN_STEPS_LIMIT }}–{{ MAX_STEPS_LIMIT }} 步</small></span>
        <input v-model.number="maxSteps" type="number" :min="MIN_STEPS_LIMIT" :max="MAX_STEPS_LIMIT" step="1" data-testid="blind-max-steps" />
      </label>
      <label class="field"><span>起点状态</span>
        <input v-model="start" type="text" list="blind-state-options" data-testid="blind-start" />
      </label>
      <label class="field"><span>终局状态</span>
        <input v-model="finish" type="text" list="blind-state-options" data-testid="blind-finish" />
      </label>
    </div>
    <datalist id="blind-state-options">
      <option v-for="name in stateNames" :key="name" :value="name" />
    </datalist>
    <p class="precheck" :class="hintTone" data-testid="blind-precheck">{{ hintText }}</p>
    <p class="snapshot-note">开题会冻结当前 {{ app.state.items.length }} 条转移规则作为本题快照；此后在「转移条目」里改规则，只影响之后新开的题。</p>
    <p v-if="error" class="feedback" role="alert" data-testid="blind-form-error">{{ error }}</p>
    <div class="actions action-row">
      <AppButton primary type="submit" data-testid="blind-create-submit">开题并开始答卷</AppButton>
      <AppButton type="button" @click="$emit('cancel')">取消</AppButton>
    </div>
  </form>
</template>
