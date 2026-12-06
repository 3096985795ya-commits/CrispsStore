/**
 * 缩略图：把一个 Object3D 拍成 dataURL，并给面板提供带缓存的取图队列
 *
 * 渲染器是懒创建的，整个 app 只用一个：谁先要图谁创建，之后所有面板复用同一个 WebGL 上下文
 * （浏览器对上下文数量有上限，建一次还要生成 PMREM 环境贴图，很贵），所以它不跟着页面卸载销毁，
 * 由浏览器在页面关闭时回收。
 *
 * 导出
 *   BLANK_THUMB
 *     1×1 透明 GIF 的 dataURL：缩略图还没拍好时先占位，尺寸不会跳
 *
 *   useThumbnailCache(getTemplate, size = 360)
 *     面板用的缩略图缓存：同一个 key 只拍一次，一帧只拍一张（模型重，一次全拍会卡首屏）
 *     getTemplate  (key) => THREE.Object3D | null  key -> 模板对象
 *     size         number                          出图边长（px），默认 360
 *     返回         { thumbs, enqueue }
 *                    thumbs   Ref<{ [key]: dataURL }>     已经拍好的缩略图
 *                    enqueue  (items?: { key }[]) => void  把列表里还没拍过的条目排进队列
 *
 * 面板统一走缓存（拍图由缓存内部调用，不对外导出）：
 *   const { thumbs, enqueue } = useThumbnailCache((key) => props.templateOf(key))
 *   watch(listSignature, () => enqueue(props.products), { immediate: true })
 *   <img :src="thumbs[item.key] || BLANK_THUMB" />
 */
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { onBeforeUnmount, ref } from 'vue'

// 和 Home 的主相机同一侧：从 -Z 侧、略俯视，
// 这样缩略图和进场景后看到的正面是一致的
const VIEW_DIR = new THREE.Vector3(0.72, 0.55, -1).normalize()
const CAM_FOV = 35

let renderer = null
let thumbScene = null
let thumbCam = null 

/** 懒创建渲染器 / 场景 / 相机（整个 app 共用一套） */
function init() {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(1)
  renderer.setClearColor(0x000000, 0)   // 透明底：缩略图外面不会有方块
  // 和主场景一致的色彩映射，不然缩略图会偏灰/过曝
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1

  thumbScene = new THREE.Scene()
  // 环境贴图：金属、高光贴图材质没有环境可反射时会渲染成黑色，这里补上
  const pmrem = new THREE.PMREMGenerator(renderer)
  thumbScene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  thumbScene.environmentIntensity = 1
  pmrem.dispose()

  thumbScene.add(new THREE.AmbientLight(0xffffff, 0.95))
  const key = new THREE.DirectionalLight(0xffffff, 2.4)
  key.position.set(4, 7, 6)
  thumbScene.add(key)
  const fill = new THREE.DirectionalLight(0xbcd4ff, 0.9)
  fill.position.set(-5, 3, -4)
  thumbScene.add(fill)
  // 轮廓光：白色 / 金属细杆件靠边缘高光才分得出结构
  const rim = new THREE.DirectionalLight(0xdce9ff, 1.4)
  rim.position.set(-3, 4, -7)
  thumbScene.add(rim)

  thumbCam = new THREE.PerspectiveCamera(CAM_FOV, 1, 0.01, 2000)
}

/** 把一个 Object3D 拍成 dataURL 缩略图（内部会 clone，保证整个模型都在画面里） */
function makeThumbnail(object3d, { width = 360, height = 360 } = {}) {
  if (!object3d) return ''
  if (!renderer) init()

  renderer.setSize(width, height, false)

  const clone = object3d.clone(true)
  thumbScene.add(clone)

  const box = new THREE.Box3().setFromObject(clone)
  const sphere = box.getBoundingSphere(new THREE.Sphere())
  const center = sphere.center
  const radius = Math.max(sphere.radius, 1e-3)
  // 用包围球 + 竖直视角算距离：无论模型朝向如何都不会被切
  const fovY = (CAM_FOV * Math.PI) / 180
  const dist = (radius * 1.06) / Math.sin(fovY / 2)

  thumbCam.aspect = width / height
  thumbCam.position.copy(center).addScaledVector(VIEW_DIR, dist)
  thumbCam.lookAt(center)
  thumbCam.near = Math.max(dist * 0.02, 0.01)
  thumbCam.far = dist * 8
  thumbCam.updateProjectionMatrix()

  renderer.render(thumbScene, thumbCam)
  const url = renderer.domElement.toDataURL('image/png')
  thumbScene.remove(clone)
  return url
}

/* ------------------------------------------------------------ 缩略图缓存 */

export const BLANK_THUMB =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'

export function useThumbnailCache(getTemplate, size = 360) {
  const thumbs = ref({}) // key -> dataURL
  const queue = [] // 待拍的 key
  let raf = 0

  /** 一帧拍一张，拍完接着处理队列里的下一个 */
  function pump() {
    if (raf || !queue.length) return
    raf = requestAnimationFrame(() => {
      raf = 0
      const key = queue.shift()
      const template = key ? getTemplate(key) : null
      if (template) {
        thumbs.value = {
          ...thumbs.value,
          [key]: makeThumbnail(template, { width: size, height: size }),
        }
      }
      pump()
    })
  }

  /** 把列表里还没拍过的 key 排进队列 */
  function enqueue(items = []) {
    for (const item of items) {
      if (!item?.key || thumbs.value[item.key]) continue
      if (queue.includes(item.key)) continue
      queue.push(item.key)
    }
    pump()
  }

  // 组件卸载：停掉排队，没拍完的就不管了
  onBeforeUnmount(() => {
    if (raf) cancelAnimationFrame(raf)
    raf = 0
    queue.length = 0
  })

  return { thumbs, enqueue }
}
