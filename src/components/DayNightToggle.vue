<script setup>
/**
 * DayNightToggle —— 右上角的白天 / 黑夜切换按钮
 *
 * 只管图标和点击：皮肤状态在 Pinia（stores/theme.js），
 * 3D 光照主题在 utils/dayNightTheme.js（createDayNightTheme，给 Home 用）。
 *
 * props（* = 必传）
 *   night         boolean   否，默认 false   当前是不是黑夜（false = 太阳图标，true = 月亮图标）
 *
 * emits
 *   update:night  (night: boolean)          点击后的新值，配合 v-model:night 用：
 *                                           <DayNightToggle v-model:night="night" />
 */
const props = defineProps({
  night: { type: Boolean, default: false },
})

const emit = defineEmits(['update:night'])
</script>

<template>
  <button
    class="theme-btn"
    type="button"
    :data-tip="props.night ? '切换到白天' : '切换到夜晚'"
    data-tip-pos="end"
    :data-tip-theme="props.night ? 'night' : 'day'"
    :aria-label="props.night ? '切换到白天' : '切换到夜晚'"
    @click="emit('update:night', !props.night)"
  >
    <svg v-if="!props.night" class="theme-btn__icon" viewBox="0 0 24 24" aria-hidden="true">
      <defs>
        <radialGradient id="sun-fill" cx="50%" cy="40%" r="62%">
          <stop offset="0" stop-color="#fff3b8" />
          <stop offset="1" stop-color="#ffb340" />
        </radialGradient>
      </defs>
      <circle cx="12" cy="12" r="5" fill="url(#sun-fill)" />
      <g stroke="#ffd25e" stroke-width="1.8" stroke-linecap="round">
        <path d="M12 2.4v2.3M12 19.3v2.3M2.4 12h2.3M19.3 12h2.3" />
        <path d="M5.2 5.2 6.8 6.8M17.2 17.2 18.8 18.8M18.8 5.2 17.2 6.8M6.8 17.2 5.2 18.8" />
      </g>
    </svg>
    <svg v-else class="theme-btn__icon" viewBox="0 0 24 24" aria-hidden="true">
      <defs>
        <linearGradient id="moon-fill" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#f4f9ff" />
          <stop offset="1" stop-color="#9fc2ff" />
        </linearGradient>
      </defs>
      <path
        d="M20.6 14.8A8.8 8.8 0 1 1 9.6 3.4a7.2 7.2 0 0 0 11 11.4z"
        fill="url(#moon-fill)"
      />
      <circle cx="18.6" cy="5.4" r="1" fill="#ffe9a8" />
      <circle cx="14.6" cy="3.6" r="0.7" fill="#bcd7ff" />
    </svg>
  </button>
</template>

<style scoped lang="scss">
.theme-btn {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
  transition: transform 0.15s ease, filter 0.15s ease;
}

.theme-btn:hover {
  transform: translateY(-1px) scale(1.06);
  filter: $c-icon-glow;
}

.theme-btn__icon {
  width: 28px;
  height: 28px;
  filter: $c-icon-shadow-sm;
  pointer-events: none;
}
</style>
