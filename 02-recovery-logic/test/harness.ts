// Minimal zero-dependency test harness (no @types/node needed). Throws at the end if anything failed so the
// process exits non-zero.
type TestFn = () => void | Promise<void>;
const tests: { name: string; fn: TestFn }[] = [];

export function test(name: string, fn: TestFn): void {
  tests.push({ name, fn });
}

export function assert(cond: unknown, msg = 'assertion failed'): asserts cond {
  if (!cond) throw new Error(msg);
}

export function equal<T>(actual: T, expected: T, msg = ''): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${msg ? `${msg}: ` : ''}expected ${e} but got ${a}`);
}

export function approx(actual: number, expected: number, tol = 1e-6, msg = ''): void {
  if (!(Math.abs(actual - expected) <= tol)) {
    throw new Error(`${msg ? `${msg}: ` : ''}expected ${expected} ± ${tol} but got ${actual}`);
  }
}

export async function run(): Promise<void> {
  let failed = 0;
  for (const t of tests) {
    try {
      await t.fn();
      console.log(`  ok   ${t.name}`);
    } catch (e) {
      failed++;
      console.log(`  FAIL ${t.name}\n       ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  console.log(`\n${tests.length - failed}/${tests.length} passed`);
  if (failed) throw new Error(`${failed} test(s) failed`);
}
