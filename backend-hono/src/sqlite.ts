/**
 * node:sqlite 래퍼
 *
 * - `import type` → 컴파일 타임에만 사용, 런타임에 흔적 없음
 * - 동적 require (연산자로 문자열 생성) → esbuild/Vite 정적 분석 우회
 *   esbuild는 변수·연산 결과 문자열의 require()를 정적으로 분석하지 않으므로
 *   "Failed to load url sqlite" 오류가 발생하지 않음
 */

// 타입 전용 import — TypeScript/esbuild가 완전히 제거, 런타임 해석 없음
import type { DatabaseSync as DatabaseSyncCtor } from 'node:sqlite';

// 런타임: 문자열 연산으로 정적 분석 우회
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const _mod = (require as any)('node' + ':sqlite') as {
  DatabaseSync: typeof DatabaseSyncCtor;
};

export const DatabaseSync = _mod.DatabaseSync;

/** `new DatabaseSync(...)` 인스턴스 타입 */
export type DbInstance = InstanceType<typeof DatabaseSyncCtor>;
