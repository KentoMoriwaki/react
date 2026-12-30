import {createRequire} from 'node:module';
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {capture} from './capture.mjs';
import {plans, scenes} from './scenes.mjs';

const require = createRequire(resolve(process.env.LAB || '.', 'package.json'));
const {build} = require('esbuild'),
  {chromium} = require('playwright-core');
const dirs = {
  before: resolve(process.env.BEFORE),
  after: resolve('../../build/node_modules'),
};
const outDir = resolve(process.env.OUT || 'out');
mkdirSync(outDir, {recursive: true});
const write = (file, data) =>
  writeFileSync(resolve(outDir, file), JSON.stringify(data, null, 2) + '\n');
const common = readFileSync('examples/common.jsx', 'utf8');
const code = {
  formatVersion: 1,
  plans,
  files: {'examples/common.jsx': common},
  scenes: {},
};
assert.notEqual(dirs.before, dirs.after);
const prepared = {};
for (const [id, {file, props}] of Object.entries(scenes)) {
  const bundles = (prepared[id] = {});
  const examples = (code.scenes[id] = {});
  for (const key of Object.keys(plans)) {
    const path = 'examples/' + file + '.jsx';
    let source = readFileSync(path, 'utf8');
    if (key === 'before') {
      source = source
        .replaceAll('async tx =>', 'async () =>')
        .replace('previous, name, tx', 'previous, name')
        .replaceAll('tx.run(', 'startTransition(');
      assert(!/\btx\b/.test(source));
      if (!source.match(/import \{[^}]*\bstartTransition\b/))
        source = "import {startTransition} from 'react';\n" + source;
    }
    const nonblank = s => s.split('\n').filter(x => x.trim()).length;
    const screenLogic = source
      .slice(source.indexOf('function '), source.indexOf('  return ('))
      .trimEnd();
    examples[key] = {
      file: path,
      source,
      nonblankLines: nonblank(source),
      screenLogic,
      screenLogicLines: nonblank(screenLogic),
      props,
    };
    const entry = `import {Suspense,version} from 'react';
      import {createRoot} from 'react-dom/client';
      window.reactVersion=version;
      createRoot(document.querySelector('main'),{onCaughtError:window.transport.caught}).render(<Suspense fallback={<b id="fallback">読込中</b>}><Screen {...${JSON.stringify(props)}}/></Suspense>);`;
    const result = await build({
      stdin: {
        contents: source + '\n' + entry,
        loader: 'jsx',
        resolveDir: resolve('examples'),
      },
      jsx: 'automatic',
      bundle: true,
      minify: true,
      write: false,
      alias: Object.fromEntries(
        ['react', 'react-dom'].map(n => [n, resolve(dirs[key], n)])
      ),
      define: {'process.env.NODE_ENV': '"production"'},
    });
    bundles[key] = result.outputFiles[0].text;
  }
}
write('code.json', code);
const browser = await chromium.launch({channel: 'chrome'});
try {
  for (let run = 1; run <= Number(process.env.RUNS || 3); run++) {
    const out = {
      formatVersion: 1,
      react: '19.3.1',
      browser: 'Chrome ' + browser.version(),
      clock: 'performance.now',
      timeUnit: 'ms',
      run,
      plans,
      scenes: {},
    };
    for (const [id, {schedule, ...meta}] of Object.entries(scenes)) {
      const page = await browser.newPage({
        viewport: {width: 1200, height: 750},
      });
      const issues = [];
      page.on('pageerror', e => issues.push(e.message));
      page.on('console', m => {
        if (m.type() === 'error') issues.push(m.text());
      });
      try {
        await page.setContent(
          '<!doctype html><html lang="ja"><body></body></html>'
        );
        const result = await page.evaluate(capture, {
          bundles: prepared[id],
          schedule,
        });
        assert.deepEqual(issues, []);
        assert(Object.values(result.versions).every(v => v === out.react));
        out.scenes[id] = {...meta, ...result};
        console.log(
          run,
          id,
          result.frames.length,
          JSON.stringify(result.errors)
        );
      } finally {
        await page.close();
      }
    }
    write(run === 1 ? 'records.json' : 'records-run' + run + '.json', out);
  }
} finally {
  await browser.close();
}
