// Test-only resolver hook: lets Node's native TypeScript support load the extensionless relative imports that
// `tsc` (Bundler resolution) and Vite expect in src/. Requires Node >= 22.18 (type stripping + registerHooks).
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, nextResolve) {
    const relative = specifier.startsWith('./') || specifier.startsWith('../');
    if (relative && !/\.[cm]?[jt]sx?$/.test(specifier)) {
      try { return nextResolve(`${specifier}.ts`, context); } catch { /* fall through */ }
    }
    return nextResolve(specifier, context);
  },
});
