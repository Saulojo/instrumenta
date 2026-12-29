import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// O build vai para o wwwroot do servidor ASP.NET Core, que serve o site (Etapa 0).
const serverWwwroot = fileURLToPath(
  new URL('../server/src/Instrumenta.Server/wwwroot', import.meta.url),
);

// Porta do servidor em desenvolvimento (server/src/Instrumenta.Server/Properties/launchSettings.json).
const devServerUrl = 'http://localhost:5080';

// Catálogo do sistema de design (Etapa D2): página própria (catalog.html), fora do site publicado. Em
// desenvolvimento, `npm run catalog`; `npm run build:catalog` gera dist/catalog para os testes de captura.
const catalogOutDir = fileURLToPath(new URL('./dist/catalog', import.meta.url));

// Documentação do site (T26): os guias de docs/guias entram no build; o Vite só lê fora de web/ o que for
// liberado aqui.
const guidesDir = fileURLToPath(new URL('../docs/guias', import.meta.url));

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  server: {
    fs: { allow: ['.', guidesDir] },
    proxy: {
      // ws: o WebSocket da planta também passa pelo proxy (Etapa 7).
      '/api': { target: devServerUrl, ws: true },
    },
  },
  build:
    mode === 'catalog'
      ? {
          outDir: catalogOutDir,
          emptyOutDir: true,
          rolldownOptions: { input: fileURLToPath(new URL('./catalog.html', import.meta.url)) },
        }
      : {
          outDir: serverWwwroot,
          emptyOutDir: true,
          // O Babylon se divide em mais de cem módulos (um por trecho de shader): juntos, são poucos pedidos pela
          // internet. Só a cena 3D os baixa (D107). Os shaders de WebGPU ficam soltos, porque a cena usa WebGL 2.
          chunkSizeWarningLimit: 2500,
          rolldownOptions: {
            output: {
              codeSplitting: {
                groups: [
                  // Função do Vite usada pelo site inteiro: sem este grupo, ela iria com o Babylon e o puxaria.
                  { name: 'preload', test: /vite[\\/]preload-helper/, priority: 3 },
                  {
                    name: 'babylon-shaders',
                    test: /@babylonjs[\\/]core[\\/]Shaders[\\/]/,
                    priority: 2,
                  },
                  {
                    name: 'babylon',
                    test: /@babylonjs[\\/](?!core[\\/]ShadersWGSL)/,
                    priority: 1,
                  },
                ],
              },
            },
          },
        },
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'tests/**/*.test.{ts,tsx}', 'catalog/**/*.test.{ts,tsx}'],
  },
}));
