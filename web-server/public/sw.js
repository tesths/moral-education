/* 德育管理系统 · 教师端 PWA Service Worker
 *
 * 策略（保守、安全优先）：
 *  - 绝不缓存 /api/* ：接口涉及权限与实时数据，一律走网络。
 *  - 页面导航：网络优先，失败（离线）时回退到离线兜底页 /offline。
 *  - 静态资源（/_nuxt/ 构建产物、/icons/、字体、图片）：缓存优先 + 后台更新（stale-while-revalidate）。
 *  - 其余请求：直接走网络，不拦截。
 *
 * 升级：修改 CACHE_VERSION 即可让旧缓存在 activate 时被清理。
 */

const CACHE_VERSION = 'deyu-pwa-v10'
const PRECACHE_URLS = [
  '/offline',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon.png',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) =>
      // 单个失败不影响整体安装
      Promise.all(
        PRECACHE_URLS.map((url) =>
          cache.add(new Request(url, { cache: 'reload' })).catch(() => {}),
        ),
      ),
    ).then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))),
    ).then(() => self.clients.claim()),
  )
})

function isStaticAsset(url) {
  return (
    url.pathname.startsWith('/_nuxt/') ||
    url.pathname.startsWith('/icons/') ||
    /\.(?:js|css|woff2?|ttf|otf|png|jpe?g|svg|webp|gif|ico)$/i.test(url.pathname)
  )
}

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return

  const url = new URL(req.url)
  // 只处理同源请求；跨域（如后端 API 独立域名）不拦截
  if (url.origin !== self.location.origin) return
  // 接口一律直接走网络，绝不缓存
  if (url.pathname.startsWith('/api/')) return

  // 页面导航：网络优先，离线回退兜底页
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(() =>
        caches.match('/offline').then((r) => r || new Response('离线中，请联网后重试', {
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          status: 503,
        })),
      ),
    )
    return
  }

  // 静态资源：缓存优先 + 后台更新
  if (isStaticAsset(url)) {
    event.respondWith(
      caches.open(CACHE_VERSION).then((cache) =>
        cache.match(req).then((cached) => {
          const network = fetch(req)
            .then((res) => {
              if (res && res.status === 200) cache.put(req, res.clone())
              return res
            })
            .catch(() => cached)
          return cached || network
        }),
      ),
    )
  }
})
