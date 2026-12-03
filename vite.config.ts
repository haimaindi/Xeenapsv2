import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'path';

export default defineConfig(({ command }) => {
  const isServe = command === 'serve';

  return {
    envPrefix: ['VITE_', 'TIGRIS_'],
    resolve: {
      dedupe: ['react', 'react-dom', 'react-router-dom', 'react-router'],
      alias: {
        '@': path.resolve(__dirname, './src'),
        '@ui': path.resolve(__dirname, './src/ui'),
        '@logic': path.resolve(__dirname, './src/logic'),
        '@modules': path.resolve(__dirname, './src/modules'),
      }
    },
    optimizeDeps: {
      entries: ['index.html'],
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        'react-router-dom',
        'lucide-react',
        '@heroicons/react/24/outline',
        '@heroicons/react/24/solid',
        '@supabase/supabase-js',
        'sweetalert2',
        'dompurify',
        'chart.js',
        'chart.js/auto',
        'react-chartjs-2',
        'chartjs-plugin-datalabels'
      ]
    },
    plugins: [
      react(),
      ...(!isServe
        ? [
            VitePWA({
              strategies: 'injectManifest',
              srcDir: 'src',
              filename: 'sw.ts',
              registerType: 'autoUpdate',
              includeAssets: ['favicon.ico', 'apple-touch-icon.png', 'masked-icon.svg'],
              manifest: {
                id: '/',
                name: 'Xeenaps',
                short_name: 'Xeenaps',
                description: 'A modern Smart Knowledge Ecosystem application',
                theme_color: '#FFFFFF',
                background_color: '#FFFFFF',
                display: 'standalone',
                scope: '/',
                start_url: '/',
                orientation: 'portrait',
                icons: [
                  {
                    src: 'https://lh3.googleusercontent.com/d/1ZXa5ltVQo_7mnxhA4Iy9e7JMf_IVr1Bx',
                    sizes: '192x192',
                    type: 'image/png'
                  },
                  {
                    src: 'https://lh3.googleusercontent.com/d/1ZXa5ltVQo_7mnxhA4Iy9e7JMf_IVr1Bx',
                    sizes: '512x512',
                    type: 'image/png'
                  },
                  {
                    src: 'https://lh3.googleusercontent.com/d/1ZXa5ltVQo_7mnxhA4Iy9e7JMf_IVr1Bx',
                    sizes: '512x512',
                    type: 'image/png',
                    purpose: 'any'
                  }
                ]
              },
              injectManifest: {
                globPatterns: ['index.html', 'manifest.webmanifest', 'assets/index-*.{js,css}'],
                globIgnores: [
                  '**/vendor/**',
                  '**/*.map',
                  '**/vendor-*.js',
                  '**/chunk-*.js',
                  '**/elk-*.js',
                  '**/cynefin-*.js',
                  '**/pdf.worker*.mjs',
                  '**/*.woff*',
                  '**/*.ttf'
                ],
                maximumFileSizeToCacheInBytes: 3 * 1024 * 1024
              }
            })
          ]
        : [])
    ],
    server: {
      host: '0.0.0.0',
      port: 3000,
      strictPort: true,
      watch: {
        ignored: [
          '**/.aistudio/**',
          '**/database/**',
          '**/GUIDANCE/**',
          '**/GUIDELINE/**',
          '**/api/**',
          '**/dist/**'
        ]
      }
    },
    preview: {
      host: '0.0.0.0',
      port: 3000,
      strictPort: true,
    },
    build: {
      target: 'es2022',
      outDir: 'dist',
      sourcemap: false,
      chunkSizeWarningLimit: 2000,
      reportCompressedSize: false,
      rollupOptions: {
        maxParallelFileOps: 2,
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return;
            if (id.includes('pdfjs-dist')) return 'vendor-pdfjs';
            if (id.includes('pptxgenjs') || id.includes('jszip') || id.includes('mammoth') || id.includes('xlsx')) return 'vendor-office';
            if (id.includes('@xyflow')) return 'vendor-xyflow';
            if (id.includes('chart.js') || id.includes('react-chartjs-2')) return 'vendor-charts';
            if (id.includes('katex')) return 'vendor-katex';
          }
        }
      }
    }
  };
});
