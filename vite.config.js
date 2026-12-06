import { fileURLToPath, URL } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  css: {
    preprocessorOptions: {
      scss: {
        // 每个 scss（包括组件里的 <style lang="scss">）都自动引入色板，
        // 组件里直接写 $c-text / $c-panel-bg 就行，不用再 @use
        additionalData: '@use "@/assets/scss/variable.scss" as *;\n',
        api: 'modern-compiler',
      },
    },
  },
})
