import { defineConfig } from "vitest/config";
import swc from "unplugin-swc";

// NestJS usa injeção de dependência baseada em decorators (reflect-metadata).
// Vitest transpila TS com esbuild por padrão, que não emite metadata de
// decorators — por isso o plugin SWC é necessário para os testes de
// integração instanciarem os providers corretamente.
//
// Nota: Vite carrega .env automaticamente em process.env. Isso faz o
// .env de desenvolvimento local (ex.: COOKIE_SECURE=false, útil para
// testar no navegador sem HTTPS) vazar para os testes. Por isso,
// cada arquivo de teste que depende de um valor específico
// (COOKIE_SECURE, DATABASE_URL) define esse valor explicitamente,
// sem confiar em `??=` sozinho.
export default defineConfig({
  plugins: [swc.vite()],
  test: {
    include: ["src/**/*.{test,spec}.ts", "test/**/*.{test,spec,e2e-spec}.ts"],
    exclude: ["node_modules", "dist"],
    testTimeout: 20000,
    // StorageModule (MinIO) agora é importado por CredentialsModule,
    // que por sua vez é importado por AppModule -- todo teste e2e que
    // compila o AppModule instancia StorageService e exige estas
    // variáveis (fail closed, sem fallback, ver storage.service.ts).
    // Setadas aqui uma única vez em vez de repetir em ~26 arquivos de
    // teste; qualquer arquivo pode sobrescrever com `??=` se precisar
    // de outro valor (esta config resolve antes do módulo do teste
    // ser executado).
    env: {
      MINIO_ENDPOINT: "http://localhost:9000",
      MINIO_ACCESS_KEY: "minio_dev_local",
      MINIO_SECRET_KEY: "minio_dev_local_secret",
      MINIO_BUCKET: "plantoes-credentials",
    },
  },
});
