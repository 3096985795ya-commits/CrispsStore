<script setup>
/**
 * FloorSwitcher —— 第二步起的右下角楼层切换
 *
 * 楼层从下到上排（1 层在最下面）；每个楼层是一个胶囊：楼层图标 + 文字。
 * 选中态用系统主色 + 外发光，未选中态是玻璃胶囊；黑夜时图标压暗一点。
 *
 * 用法：
 *   <FloorSwitcher v-model:active="activeFloor" :floors="floors" :night="night" />
 *   floors: [{ level, label }]（从下到上）
 */
import floorIconUrl from '../assets/img/icons/floor.png'

defineProps({
  floors: { type: Array, default: () => [] },
  active: { type: Number, default: 0 },
  night: { type: Boolean, default: false },
})

const emit = defineEmits(['update:active'])
</script>

<template>
  <div
    v-if="floors.length"
    class="floors"
    :class="{ 'is-night': night }"
    :style="{ '--floor-icon': `url(${floorIconUrl})` }"
  >
    <button
      v-for="floor in floors"
      :key="floor.level"
      class="floors__btn"
      :class="{ 'is-active': floor.level === active }"
      type="button"
      @click="emit('update:active', floor.level)"
    >
      <span class="floors__icon" aria-hidden="true" />
      <span class="floors__label">{{ floor.label }}</span>
    </button>
  </div>
</template>

<style scoped lang="scss">
/* 右下角的楼层切换（从下到上：1 层在最下面） */
.floors {
  position: absolute;
  right: 18px;
  bottom: 18px;
  z-index: 3;
  display: flex;
  flex-direction: column-reverse;
  align-items: flex-end;
  gap: 8px;
  user-select: none;
}

/* 一层 = 一个胶囊：楼层图标 + 文字 */
.floors__btn {
  display: flex;
  align-items: center;
  gap: 4px;
  height: 40px;
  padding: 0 4px;
  border: 1px solid $c-border;
  border-radius: 999px;
  background: $c-glass-bg-soft;
  color: $c-text;
  font-family: inherit;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.06em;
  cursor: pointer;
  backdrop-filter: blur(8px);
  box-shadow: 0 4px 12px rgba(31, 58, 95, 0.12);
  transition: transform 0.15s ease, box-shadow 0.2s ease, background 0.2s ease, border-color 0.2s ease;

  &:hover {
    transform: translateY(-1px);
    border-color: $c-border-strong;
  }

  /* 选中：系统主色胶囊 + 外发光 */
  &.is-active {
    border-color: transparent;
    background: $c-accent-grad;
    color: $c-text-on-accent;
    box-shadow: 0 0 0 2px $c-accent-glow, 0 10px 22px $c-accent-glow;
  }
}

/* 楼层图标：floor.png 左半是彩色（选中）、右半是灰白（未选中），按两半裁切显示 */
.floors__icon {
  flex: 0 0 auto;
  width: 32px;
  height: 32px;
  background-image: var(--floor-icon);
  background-repeat: no-repeat;
  background-size: 60px 60px;
  background-position: -29px -13px; /* 右半：灰白（未选中） */
  filter: drop-shadow(0 1px 1px rgba(25, 45, 75, 0.25));

  .is-active & {
    background-position: -1px -13px; /* 左半：彩色（选中） */
  }
}

.floors__label {
  min-width: 34px;
  text-align: left;
}

/* 黑夜：图标稍微压暗一点，胶囊阴影也换成深色，和夜晚皮肤对上 */
.floors.is-night .floors__btn {
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35);
}

.floors.is-night .floors__btn.is-active {
  box-shadow: 0 0 0 2px $c-accent-glow, 0 10px 22px $c-accent-glow;
}

.floors.is-night .floors__icon {
  filter: brightness(0.9) saturate(0.85) drop-shadow(0 1px 1px rgba(0, 0, 0, 0.35));
}

.floors.is-night .floors__btn.is-active .floors__icon {
  filter: brightness(1.04) saturate(1.05) drop-shadow(0 2px 4px rgba(0, 0, 0, 0.35));
}
</style>
