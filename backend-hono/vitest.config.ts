import { defineConfig, type Plugin } from 'vite';

// node:* 프로토콜 모듈을 번들에서 제외하는 Vite 플러그인
const nodeBuiltinsPlugin: Plugin = {
  name: 'externalize-node-builtins',
  enforce: 'pre',
  resolveId(id: string) {
    if (id.startsWith('node:')) {
      // Vite가 node:X 모듈을 번들하지 않고 Node.js 런타임에 위임
      return { id, external: true };
    }
  },
};

export default defineConfig({
  plugins: [nodeBuiltinsPlugin],
  test: {
    environment: 'node',
    pool: 'forks',
  },
});
