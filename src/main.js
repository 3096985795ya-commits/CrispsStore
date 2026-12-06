import { createApp } from 'vue'
import { createPinia } from 'pinia'
import ElementPlus from 'element-plus'
import 'element-plus/dist/index.css'
import './assets/scss/style.scss'
import App from './App.vue'
import router from './router'
import { initTheme } from './stores/theme'

// 先把白天 / 黑夜的类名挂到 <html> 上，再挂载应用（避免首屏闪一下）
initTheme()

createApp(App).use(createPinia()).use(router).use(ElementPlus).mount('#app')
