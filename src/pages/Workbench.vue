<script setup lang="ts">
import { ref } from 'vue'
import { meta } from '../core/workspace'
import SectionHead from '../components/SectionHead.vue'
import RuleDeduction from '../components/play/RuleDeduction.vue'
import BlindLab from '../components/play/BlindLab.vue'

const mode = ref<'deduction' | 'blind'>('blind')
</script>

<template>
  <main>
    <SectionHead :title="meta.modules[2]" hint="规则推演核对转移可达性；领队盲测在同一页面开题、收卷、锁定并揭晓评卷结论。" />
    <div class="mode-tabs" role="tablist" aria-label="试玩判例模式" data-testid="workbench-mode-tabs">
      <button type="button" role="tab" id="mode-tab-blind" aria-controls="mode-panel-blind" :aria-selected="mode === 'blind'"
        class="mode-tab" :class="{ active: mode === 'blind' }" data-testid="workbench-tab-blind" @click="mode = 'blind'">
        领队盲测
      </button>
      <button type="button" role="tab" id="mode-tab-deduction" aria-controls="mode-panel-deduction" :aria-selected="mode === 'deduction'"
        class="mode-tab" :class="{ active: mode === 'deduction' }" data-testid="workbench-tab-deduction" @click="mode = 'deduction'">
        规则推演
      </button>
    </div>
    <div v-if="mode === 'blind'" id="mode-panel-blind" role="tabpanel" aria-labelledby="mode-tab-blind">
      <BlindLab />
    </div>
    <div v-else id="mode-panel-deduction" role="tabpanel" aria-labelledby="mode-tab-deduction">
      <RuleDeduction />
    </div>
  </main>
</template>
