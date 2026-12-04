<script setup lang="ts">
import { computed, ref } from 'vue'
import { meta } from '../../core/workspace'
import { controls, scenarios } from '../../domain/controls'
import { useWorkspace, workspace } from '../../store'
import FieldInput from '../FieldInput.vue'
import ResultPanel from '../ResultPanel.vue'
import ScenarioPicker from '../ScenarioPicker.vue'

const app = useWorkspace()
const scenarioIndex = ref(0)
const values = ref({ ...scenarios[0].values })
const excluded = ref<string[]>([])
const error = ref('')
const run = computed(() => app.state.runs[0])
function choose(index: number) {
  scenarioIndex.value = index
  values.value = { ...scenarios[index].values }
  error.value = ''
}
function toggle(id: string) {
  excluded.value = excluded.value.includes(id) ? excluded.value.filter(value => value !== id) : [...excluded.value, id]
}
function submit() {
  const selected = app.state.items.filter(item => !excluded.value.includes(item.id)).map(item => item.id)
  error.value = workspace.run(values.value, scenarios[scenarioIndex.value].name, selected)
}
</script>

<template>
  <div class="work-grid" data-testid="rule-deduction">
    <form class="panel" novalidate @submit.prevent="submit">
      <h2>演算方案</h2><ScenarioPicker :active="scenarioIndex" @choose="choose" />
      <div class="form-grid compact">
        <FieldInput v-for="field in controls" :key="field.key" :field="field" :value="values[field.key] ?? ''"
          @change="values[field.key] = $event" />
      </div>
      <fieldset class="checklist"><legend>输入记录</legend>
        <label v-for="item in app.state.items" :key="item.id"><input type="checkbox" :checked="!excluded.includes(item.id)" @change="toggle(item.id)" />{{ item.name }}</label>
      </fieldset>
      <div class="actions"><AppButton primary type="submit" :disabled="app.state.role === 'reader'">{{ meta.action }}</AppButton>
        <RouterLink v-if="run" class="app-link" to="/handoff">转到{{ meta.modules[3] }}</RouterLink>
      </div>
      <p v-if="error" class="feedback" role="alert">{{ error }}</p>
    </form>
    <ResultPanel v-if="run" :result="run.result" />
    <section v-else class="panel"><h2>等待演算</h2><p>按条件筛选转移边，自起点广度优先查找最短终局路径，从终局在反向图遍历可通关状态。二者的可达集合差给出分支死路；另检查同一状态及操作下出现的不同后继。</p></section>
  </div>
</template>
