import { defineConfig, type Plugin } from 'vite';

/**
 * node:sqlite 는 Node 22.5+ 의 실험적 API 라서 Vite 5 의 built-in 목록에 없다.
 * 그 결과 resolveId 에서 { external: true } 를 반환해도
 * 개발 서버(dev-server)의 loadAndTransform 이 파일을 물리적으로 찾으려 하다 실패한다.
 *
 * 해결책: 가상 모듈(virtual module)로 교체
 *   1) resolveId 가 node:sqlite → \0virtual:node-sqlite 로 리다이렉트
 *   2) load 훅이 createRequire 를 통해 런타임에 node:sqlite 를 require 하는 코드 반환
 *      → 물리적 파일 로드를 완전히 피함
 */

const VIRTUAL_SQLITE = '\0virtual:node-sqlite';

const nodeSqlitePlugin: Plugin = {
  name: 'virtual-node-sqlite',
  enforce: 'pre',

  resolveId(id: string) {
    if (id === 'node:sqlite' || id === 'sqlite') {
      return VIRTUAL_SQLITE;
    }
  },

  load(id: string) {
    if (id === VIRTUAL_SQLITE) {
      // createRequire 로 런타임에 node:sqlite 를 로드.
      // node:module 은 Vite가 인식하는 built-in 이므로 변환 없이 통과한다.
      return `
        import { createRequire } from 'node:module';
        const _require = createRequire(import.meta.url);
        const _sqlite = _require('node:sqlite');
        export const DatabaseSync = _sqlite.DatabaseSync;
        export const StatementSync = _sqlite.StatementSync;
        export default _sqlite;
      `;
    }
  },
};

export default defineConfig({
  plugins: [nodeSqlitePlugin],
  test: {
    environment: 'node',
    pool: 'forks',
    globals: true,
    include: ['tests/**/*.test.ts'],
    tsconfig: './tsconfig.test.json',
  },
});
