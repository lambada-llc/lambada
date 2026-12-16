'use strict';

// Locating the tree calculus runtime.
//
// LambAda compiles to trees, so its build tool needs something that can evaluate
// them and work with DAGs. That is `dag.js` from the tree-calculus repo, which
// has no dependencies of its own beyond Node.
//
// A copy ships in tree-calculus/ beside this file, written there by the build
// that writes the compiler: the runtime the compiler was built and probed with,
// so the two cannot drift apart. --tree-calculus or $LAMBADA_TREE_CALCULUS
// points at a checkout instead, whose native runners and cache a caller that
// has one already shares.

const { existsSync } = require('fs');
const { dirname, resolve } = require('path');

/** `file` of the runtime's bin/ in `hint`: a checkout, a bin directory, or a file beside it. */
function locate(hint, file) {
  const candidates = hint.endsWith('.js')
    ? [resolve(dirname(hint), file)]
    : [resolve(hint, 'bin', file), resolve(hint, file)];
  const found = candidates.find(existsSync);
  if (!found) {
    throw new Error(`no ${file} under ${hint} (looked for ${candidates.join(' and ')})`);
  }
  return found;
}

/** The path of the runtime's `file` (dag.js, main.js): from `hint`, $LAMBADA_TREE_CALCULUS, or the copy shipped here. */
function path(file, hint = process.env.LAMBADA_TREE_CALCULUS) {
  return locate(hint ?? resolve(__dirname, 'tree-calculus'), file);
}

/** The runtime's exports: DagModule, link, environment, transformer, to_file, ... */
const load = hint => require(path('dag.js', hint));

// `node runtime.js main.js` prints where that file is, for compiler/compile.sh.
if (require.main === module) console.log(path(process.argv[2]));

module.exports = { load };
