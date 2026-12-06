/**
 * 皮肤（白天 / 黑夜）—— Pinia + localStorage 持久化
 *
 * 切换方式：只改 <html> 上的类名
 *   <html class="day">    白天
 *   <html class="night">  黑夜
 * 色值全部定义在 src/assets/scss/variable.scss，
 * 组件 / Element Plus 弹窗 / 3D 页面都用 $c-xxx 或 var(--c-xxx) 取值，
 * 不用自己判断白天黑夜。
 *
 * state
 *   night   boolean             当前是不是黑夜（false = 白天）。初值读 localStorage，默认 false
 *
 * getters
 *   skin    'day' | 'night'     当前皮肤的类名，等价于 night ? 'night' : 'day'
 *
 * actions
 *   setNight(night: boolean)    设置皮肤：改状态 + 换 <html> 类名 + 存 localStorage
 *   toggleNight()               白天 / 黑夜来回切
 *
 * 另外导出（给 main.js 启动时用）
 *   initTheme()                 挂载前按持久化设置刷一次类名，避免首屏闪白天
 *   applySkin(night: boolean)   直接给 <html> 换类名（两个类名互斥）
 */
import { defineStore } from 'pinia'

// localStorage 的 key（index.html 的首屏脚本也用这个 key）
const STORAGE_KEY = 'crispsstore:skin'

/** 读上次保存的皮肤（默认白天） */
function readNight() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === 'night') return true
    if (saved === 'day') return false
  } catch (error) {
    console.warn('[theme] 读取皮肤设置失败', error)
  }
  return false
}

/** 存皮肤设置 */
function saveSkin(night) {
  try {
    localStorage.setItem(STORAGE_KEY, night ? 'night' : 'day')
  } catch (error) {
    console.warn('[theme] 保存皮肤设置失败', error)
  }
}

/** 把 day / night 类名挂到 <html> 上（两个类名互斥） */
export function applySkin(night) {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.classList.toggle('night', !!night)
  root.classList.toggle('day', !night)
}

/**
 * 启动时先按持久化的设置刷一次类名。
 * 在 app.mount() 之前调用，避免首屏先闪一下白天再切到黑夜。
 */
export function initTheme() {
  const night = readNight()
  applySkin(night)
  return night
}

export const useThemeStore = defineStore('theme', {
  state: () => ({
    /** 当前是不是黑夜：true = night（月亮），false = day（太阳） */
    night: readNight(),
  }),

  getters: {
    /** 当前皮肤的类名：'day' | 'night' */
    skin: (state) => (state.night ? 'night' : 'day'),
  },

  actions: {
    /** 设置皮肤：状态、<html> 类名、localStorage 一起更新 */
    setNight(value) {
      this.night = !!value
      applySkin(this.night)
      saveSkin(this.night)
    },

    /** 白天 ↔ 黑夜 */
    toggleNight() {
      this.setNight(!this.night)
    },
  },
})
