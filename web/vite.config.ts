import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const OWNER = '(c) 2026 Vishal Ghuge. All rights reserved. https://vishalghuge-git.github.io/portfolio/'

export default defineConfig({
  // 打包后资源用相对路径（dist/index.html 引用 ./assets/...，可放任意子目录/直接打开）
  base: './',
  plugins: [
    react(),
    {
      // The copyright line on the finished page, script and styles
      name: 'owner',
      enforce: 'post',
      transformIndexHtml: (html) => html.replace('</title>', `</title><meta name="copyright" content="${OWNER}"><link rel="license" href="licenses.txt">`),
      generateBundle(_, bundle) {
        const line = `/*! ${OWNER} Credits: licenses.txt */\n`
        for (const f of Object.values(bundle)) {
          if (f.type === 'chunk' && !f.fileName.includes('vendor-')) f.code = line + f.code
          else if (f.type === 'asset' && f.fileName.endsWith('.css')) f.source = line + f.source
        }
      },
    },
  ],
  build: {
    rollupOptions: {
      output: {
        // Big libraries get their own files: they download in parallel and stay cached between site updates
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          if (id.includes('/three/') || id.includes('three-stdlib') || id.includes('three-mesh-bvh')) return 'vendor-three'
          if (id.includes('@react-three') || id.includes('/drei/')) return 'vendor-r3f'
          if (id.includes('framer-motion') || id.includes('motion-dom') || id.includes('motion-utils')) return 'vendor-motion'
          if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('/scheduler/')) return 'vendor-react'
          return undefined
        },
      },
    },
  },
  server: { host: true, port: 5173 },
})
