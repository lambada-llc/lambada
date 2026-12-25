#!/usr/bin/env node
'use strict';

// Tests for the build tool. Run with `node bin/test.js`.
//
// These are the rules that turn a path into a name and a name back into a
// path, so what they mostly assert is that the two directions agree — and that
// whatever extensions a project puts on a source file change none of it.

const assert = require('assert');
const { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, symlinkSync, rmSync } = require('fs');
const { tmpdir } = require('os');
const { join, resolve } = require('path');
const {
  is_lamb_file, lamb_base, lamb_source_path, sources,
  namespace, line_symbol, parse_line_symbol, fingerprint,
} = require('./project.js');
const { compile, emit, lambada } = require('./compile.js');
const { expect_test } = require('./expect-test.js');
const { build } = require('./build.js');
const { load } = require('./runtime.js');
const { session_evaluator, InputError } = require('./repl.js');
const { spawnSync } = require('child_process');

// Run in the order written, one at a time, so an async check finishes before
// the next starts.
const checks = [];
function check(what, fn) { checks.push({ what, fn }); }

check('a source is recognized by name, not by kind', () => {
  assert.ok(is_lamb_file('bool.lamb'));
  assert.ok(is_lamb_file('bool.anything.lamb'));
  assert.ok(!is_lamb_file('bool.dag'));
  assert.ok(!is_lamb_file('lamb'));
});

check('extensions are not part of the name', () => {
  assert.equal(lamb_base('bool.lamb'), 'bool');
  assert.equal(lamb_base('bool.anything.lamb'), 'bool');
  assert.equal(lamb_base('bool.two.of.them.lamb'), 'bool');
});

check('however a file is marked, it names the same module and tests', () => {
  const root = '/p/src';
  for (const marked of ['/p/src/bool.x.lamb', '/p/src/bool.y.z.lamb']) {
    assert.equal(namespace(root, marked), namespace(root, '/p/src/bool.lamb'));
    assert.equal(line_symbol('test', root, marked, 14), line_symbol('test', root, '/p/src/bool.lamb', 14));
  }
});

check('a line symbol names its source, however that source is spelled', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lambada-test-'));
  try {
    mkdirSync(join(dir, 'src/nat'), { recursive: true });
    writeFileSync(join(dir, 'src/bool.lamb'), 'x = △\n');
    // A source need not be a regular file, which is why discovery cannot ask
    // isFile(): a Dirent for a symlink answers false.
    writeFileSync(join(dir, 'elsewhere.lamb'), 'y = △\n');
    symlinkSync('../../elsewhere.lamb', join(dir, 'src/nat/nat.marked.lamb'));

    const root = join(dir, 'src');
    assert.deepEqual(
      sources(root).sort(),
      [join(root, 'bool.lamb'), join(root, 'nat/nat.marked.lamb')].sort());

    for (const source of sources(root)) {
      for (const kind of ['test', 'def']) {
        const back = parse_line_symbol(root, line_symbol(kind, root, source, 14));
        assert.equal(back.kind, kind);
        assert.equal(resolve(back.source_path), resolve(source));
        assert.equal(back.code_line, 14);
      }
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

check('an absent source falls back to the bare spelling', () => {
  assert.equal(lamb_source_path('/nowhere/bool'), '/nowhere/bool.lamb');
});

check('fingerprints count code lines, not prose', () => {
  assert.equal(fingerprint('a = △\n\n# a comment\nb = a\n  c\n'), fingerprint('a = △\nb = a\n  c\n'));
});

const compiler = resolve(__dirname, '../compiler/lambada.dagz');

check('emit is the prelude, then the file, ending on its value', () => {
  const runtime = load();
  const out = emit({ runtime, compiler, source: 'x = △\n\n# prose\nx\n' });
  const prelude_text = lambada(runtime, compiler).text('prelude');
  assert.ok(out.startsWith(prelude_text), 'the prelude comes first');
  assert.strictEqual(out.slice(prelude_text.length), 'x △\n:def.1 x\n:line.2 x\n:line.2\n',
    'then the file, its bare expression named after the code line it ends on');
});

check('a statement that does not compile is named by its line', () => {
  assert.throws(() => emit({ runtime: load(), compiler, source: 'x = △\n\n)\ny = x\n', where: 'f.lamb' }),
    /^Error: f\.lamb:3: the statement ending here does not compile$/);
});

// The treecalcul.us playground puts intro in front of a program and offers the
// other three as text to insert. So each may use what the ones before it define,
// and otherwise only △: the page also has `t` for it, but that alias is the
// page's choice, not the language's.
check('the playground snippets need nothing but △ and the snippets before them', () => {
  const runtime = load();
  const defined = new Set(['△']);
  for (const name of ['intro', 'basics', 'nat-arithmetic', 'nat-stringify']) {
    const where = `examples/snippets/${name}.lamb`;
    const source = readFileSync(resolve(__dirname, '..', where), 'utf8');
    const { exports, imports } = runtime.interface_of(emit({ runtime, compiler, source, where }));
    const missing = imports.filter(symbol => !defined.has(symbol));
    assert.deepEqual(missing, [], `${where} uses ${missing.join(', ')}, which nothing before it defines`);
    exports.forEach(symbol => defined.add(symbol));
  }
});

// `text` as the source `a.lamb` under `root`, compiled, linked and tested on
// its own: the source as the expect tests leave it.
async function tested(runtime, root, text) {
  const source = join(root, 'a.lamb');
  writeFileSync(source, text);
  await compile({
    runtime, root, cwd: root,
    compiler,
  });
  const bundle = join(root, 'bundle.dag');
  const module = join(root, '.a.dag');
  writeFileSync(bundle, runtime.DagModule
    .parse(runtime.link([{ name: module, text: readFileSync(module, 'utf8') }]))
    .canonicalize().toString());
  await expect_test({ runtime, root, bundle_path: bundle });
  return readFileSync(source, 'utf8');
}

check('a deleted test takes its result along, files included, and a file written twice is refused', async () => {
  const runtime = load();
  const root = mkdtempSync(join(tmpdir(), 'lambada-test-'));
  const run = text => tested(runtime, root, text);
  try {
    assert.strictEqual(await run('x = "hi"\nx\n'), 'x = "hi"\nx\n# = hi\n');
    assert.strictEqual(await run('x = "hi"\n# = hi\n'), 'x = "hi"\n');
    const file = bytes => `△ (△ "a.txt" "text/plain") "${bytes}"`;
    await assert.rejects(run(`${file(1)}\n${file(2)}\n`), /a\.txt: written by a test in .* and one in/);
    await run(`${file(1)}\n`);
    assert.ok(existsSync(join(root, 'out/a.txt')));
    await run('x = △\n');
    assert.ok(!existsSync(join(root, 'out/a.txt')));
    // A source where files are written would be pruned with them.
    mkdirSync(join(root, 'out'));
    writeFileSync(join(root, 'out/b.lamb'), 'y = △\n');
    await assert.rejects(run('x = △\n'), /holds sources/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

check('a tree-encoded declaration shows its encoding', async () => {
  const runtime = load();
  const root = mkdtempSync(join(tmpdir(), 'lambada-test-'));
  try {
    assert.strictEqual(
      await tested(runtime, root, 'L = A | B x\n'),
      'L = A | B x\n# = A := △\n#   B := △ x\n');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

check('a bundle that is linked but not canonicalized is refused, not read as testless', async () => {
  const runtime = load();
  const root = mkdtempSync(join(tmpdir(), 'lambada-test-'));
  try {
    writeFileSync(join(root, 'a.lamb'), 'x = △\nx\n# = △\n');
    await compile({ runtime, root, cwd: root, compiler });
    const bundle = join(root, 'bundle.dag');
    writeFileSync(bundle, runtime.link([{ name: 'a', text: readFileSync(join(root, '.a.dag'), 'utf8') }]));
    await assert.rejects(expect_test({ runtime, root, bundle_path: bundle }), /not canonicalized/);
    assert.strictEqual(readFileSync(join(root, 'a.lamb'), 'utf8'), 'x = △\nx\n# = △\n');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

check('files of one namespace keep their private names apart', async () => {
  const runtime = load();
  const dir = mkdtempSync(join(tmpdir(), 'lambada-test-'));
  try {
    mkdirSync(join(dir, 'src/n'), { recursive: true });
    writeFileSync(join(dir, 'src/n/a.lamb'), '_h = "a"\nx = _h\n');
    writeFileSync(join(dir, 'src/n/b.lamb'), '_h = "b"\ny = _h\nN.x\ny\n');
    await build({ runtime, root: join(dir, 'src'), compiler, cwd: dir, jobs: 1 });
    assert.strictEqual(readFileSync(join(dir, 'src/n/b.lamb'), 'utf8'),
      '_h = "b"\ny = _h\nN.x\n# = a\ny\n# = b\n');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

check('build links a library under its own names, and leaves its tests alone', async () => {
  const runtime = load();
  const dir = mkdtempSync(join(tmpdir(), 'lambada-test-'));
  try {
    mkdirSync(join(dir, 'lib/pair'), { recursive: true });
    mkdirSync(join(dir, 'src/b'), { recursive: true });
    const library = 'first = \\x \\_ x\nfirst "a" "b"\n';
    writeFileSync(join(dir, 'lib/pair/pair.lamb'), library);
    writeFileSync(join(dir, 'src/b/b.lamb'), 'Pair.first "hi" "no"\n');
    await build({
      runtime, root: join(dir, 'src'), libraries: [join(dir, 'lib')],
      compiler, cwd: dir, jobs: 1,
    });
    assert.strictEqual(readFileSync(join(dir, 'src/b/b.lamb'), 'utf8'), 'Pair.first "hi" "no"\n# = hi\n');
    assert.strictEqual(readFileSync(join(dir, 'lib/pair/pair.lamb'), 'utf8'), library);
    assert.ok(existsSync(join(dir, 'src/.dag-bundle-linked')));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

check('build --type-of writes the type function applied to each definition under it', async () => {
  const runtime = load();
  const dir = mkdtempSync(join(tmpdir(), 'lambada-test-'));
  try {
    mkdirSync(join(dir, 'src'), { recursive: true });
    writeFileSync(join(dir, 'src/a.lamb'), 'ty = \\_ "t"\n_x = △\n# : stale\nty _x\n');
    await build({ runtime, root: join(dir, 'src'), compiler, cwd: dir, jobs: 1, type_of: 'ty' });
    assert.strictEqual(readFileSync(join(dir, 'src/a.lamb'), 'utf8'),
      'ty = \\_ "t"\n# : t\n_x = △\n# : t\nty _x\n# = t\n');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// An environment for the repl: a library compiled and linked as `build` would,
// in a directory of its own.
function repl_environment(runtime) {
  const dir = mkdtempSync(join(tmpdir(), 'lambada-test-'));
  mkdirSync(join(dir, 'lib/pair'), { recursive: true });
  writeFileSync(join(dir, 'lib/pair/pair.lamb'), 'first = \\x \\_ x\nsecond = \\_ \\y y\n');
  return compile({ runtime, root: join(dir, 'lib'), compiler, cwd: dir, jobs: 1 }).then(() => {
    const module = join(dir, 'lib/pair/.pair.dag');
    writeFileSync(join(dir, 'env.dag'), runtime.link([{ name: module, text: readFileSync(module, 'utf8') }]));
    return { dir, env: join(dir, 'env.dag') };
  });
}

check('repl: definitions persist, and only the input\'s own expressions are shown', async () => {
  const runtime = load();
  const { dir, env } = await repl_environment(runtime);
  try {
    const repl = session_evaluator({ runtime, environment: [env], compiler });
    const first = repl.prepare('', { source: 'pick = Pair.first\npick "old" "x"\n' });
    assert.deepEqual(first.expressions.map(e => e.line), [2]);
    const shown = repl.prepare(first.dag, { source: '_to_string = \\s s\npick "ab" "c"\nPair.second "x" "yz"\n' }).expressions;
    assert.deepEqual(shown.map(e => e.line), [2, 3], 'lines are the input\'s own');
    assert.deepEqual(shown.map(e => repl.show(e, 'auto')), ['ab', 'yz'], 'through _to_string, as an expect test is');
    assert.strictEqual(repl.show(shown[0], 'string'), 'ab', 'unless a format is asked for');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

check('repl: a name nothing defines is reported before anything runs', async () => {
  const runtime = load();
  const { dir, env } = await repl_environment(runtime);
  try {
    const repl = session_evaluator({ runtime, environment: [env], compiler });
    assert.throws(() => repl.prepare('', { source: 'Pair.third 1 2\n' }), e => e instanceof InputError && /not defined: Pair\.third$/.test(e.message));
    assert.throws(() => repl.prepare('', { dag: 'x Pair.third\n' }), /not defined: Pair\.third$/, 'in a DAG step too');
    const { dag } = repl.prepare('', { source: 'a = △\nb = a\n' });
    assert.throws(() => repl.prepare(dag, { source: 'c = b\nd = (\n' }), /^Error: line 2: the statement ending here does not compile$/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

check('repl: a DAG is a step like any other: in scope after it, hiding what came before', async () => {
  const runtime = load();
  const { dir, env } = await repl_environment(runtime);
  try {
    const repl = session_evaluator({ runtime, environment: [env], compiler });
    const term = (session, source) => repl.show(repl.prepare(session, { source }).expressions[0], 'term');
    let session = '';
    for (const step of [{ source: 'f = Pair.first\ng = f\n' }, { dag: repl.prepare('', { source: 'f = Pair.second\n' }).dag }])
      session += repl.prepare(session, step).dag;
    assert.strictEqual(term(session, '[g 6 0, f 0 7]'), term('', '[6, 7]'), 'g keeps the f it was defined with');
    assert.deepEqual(repl.names_in(session, 'f'), ['f']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

check('repl: an input is unfinished when its last statement does not compile', async () => {
  const runtime = load();
  const { dir, env } = await repl_environment(runtime);
  try {
    const repl = session_evaluator({ runtime, environment: [env], compiler });
    assert.throws(() => repl.prepare('', { source: 'f = \\x\n' }), e => e.unfinished === true);
    assert.deepEqual(repl.prepare('', { source: 'f = \\x\n  x\nf 1\n' }).expressions.map(e => e.line), [3], 'an indented line continues it');
    assert.throws(() => repl.prepare('', { source: 'x = (\ny = 2\n' }), e => e.unfinished === false, 'no line after can mend an earlier statement');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

check('repl: a result is shown in the format asked for, or as a term when it is not one', async () => {
  const runtime = load();
  const { dir, env } = await repl_environment(runtime);
  try {
    const repl = session_evaluator({ runtime, environment: [env], compiler });
    const [number, text] = repl.prepare('', { source: 'Pair.first 6 0\nPair.second 0 "hi"\n' }).expressions;
    assert.strictEqual(repl.show(number, 'nat'), '6');
    assert.strictEqual(repl.show(text, 'string'), 'hi');
    assert.throws(() => repl.show(text, 'bool'), /^Error: not a bool .*; as a term: /);
    const [file] = repl.prepare('', { source: '△ (△ "a.txt" "text/plain") "hi"\n' }).expressions;
    const hash = require('crypto').createHash('sha256').update('hi').digest('hex');
    assert.strictEqual(repl.show(file, 'auto'), `a.txt text/plain 2 bytes sha256:${hash}`, 'a file, as expect-test records it');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

check('repl: an expression that does not finish is stopped, and the ones after it still run', async () => {
  const runtime = load();
  const { dir, env } = await repl_environment(runtime);
  try {
    const input = '_to_string = \\s s\nloop = (\\x x x) (\\x x x)\nloop\nPair.second loop "after"\n"last"\n';
    const run = spawnSync(process.execPath, [resolve(__dirname, 'lambada.js'), 'repl', env, '--timeout', '2'],
      { input, encoding: 'utf8', env: process.env });
    assert.strictEqual(run.stdout, 'after\nlast\n');
    assert.match(run.stderr, /^line 3: did not finish within 2 s$/m);
    assert.strictEqual(run.status, 1, 'a stopped expression is a failure');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

check('repl: .lamb sources given with the environment have their definitions loaded', async () => {
  const runtime = load();
  const { dir, env } = await repl_environment(runtime);
  try {
    const [source, broken] = [join(dir, 'pick.lamb'), join(dir, 'broken.lamb')];
    writeFileSync(source, 'pick = Pair.first\npick "a test" 0\n');
    writeFileSync(broken, 'fine = △\nbad = (\n');
    const run = spawnSync(process.execPath, [resolve(__dirname, 'lambada.js'), 'repl', source, broken, env, '--format', 'nat', '-e', 'pick 7 0'],
      { encoding: 'utf8', env: process.env });
    assert.strictEqual(run.stdout, '7\n', 'after the environment, whatever order they are given in, without their tests');
    assert.strictEqual(run.stderr, `${broken}: line 2: the statement ending here does not compile\n`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

(async () => {
  let failures = 0;
  for (const { what, fn } of checks) {
    try { await fn(); console.log(`PASS ${what}`); }
    catch (error) { failures++; console.log(`FAIL ${what}: ${error.message}`); }
  }
  console.log(failures ? `\n${failures} failed` : '\nall passed');
  process.exit(failures ? 1 : 0);
})();
