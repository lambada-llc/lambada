'use strict';

// Conventions for a directory of LambAda sources.
//
// A LambAda *project* is a directory tree of `.lamb` files with no import
// statements: symbols are namespaced by where they live, and what a file needs
// from elsewhere is simply what it mentions and does not define. `src/bool/bool.lamb`
// defining `not` therefore exports `Bool.not`, which any other file can use.
//
// This file holds everything that follows from that arrangement — how a source
// splits into compilable pieces, and how a path turns into a namespace and back.

const { createHash } = require('crypto');
const { existsSync, readdirSync } = require('fs');
const { basename, dirname, relative, resolve } = require('path');

const LINE_SYMBOL = /^:(test|def)\.((?:[^.]+\.)+)(\d+)$/;
const SOURCE_SYMBOL = /^:source\.((?:[^.]+\.)+)([0-9a-f]{64})$/;

// A source file is `<name>.lamb`. Extra extensions may sit between the two —
// `<name>.<anything>.lamb` — and are the project's own business. They are not
// part of the name: `<name>` alone names the module, its DAG and its test
// symbols, so marking a file this way renames nothing and moves no result.
const LAMB_EXT = '.lamb';

const is_lamb_file = name => name.endsWith(LAMB_EXT);

/** What a source file name names: everything before its extensions. */
function lamb_base(name) {
  const dot = name.indexOf('.');
  return dot === -1 ? name : name.slice(0, dot);
}

/**
 * The source file that `base_path` names, whatever extensions it carries.
 *
 * Found by looking rather than by guessing, since the extensions are not this
 * file's to know. Falls back to the bare spelling when there is nothing there,
 * so the caller reports a missing source rather than an empty directory.
 */
function lamb_source_path(base_path) {
  const at = base_path.lastIndexOf('/');
  const [dir, name] = at === -1 ? ['.', base_path] : [base_path.slice(0, at), base_path.slice(at + 1)];
  let entries;
  try { entries = readdirSync(dir); } catch { return base_path + LAMB_EXT; }
  const found = entries.filter(e => is_lamb_file(e) && lamb_base(e) === name).sort();
  return found.length ? `${dir}/${found[0]}` : base_path + LAMB_EXT;
}

/** The module compiling `source_path` writes: `.<name>.dag` beside it. */
const module_path = source_path => `${dirname(source_path)}/.${lamb_base(basename(source_path))}.dag`;

/** Every `.lamb` file under `dir`, in a stable order. */
function sources(dir) {
  const found = [];
  (function walk(current) {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = resolve(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (is_lamb_file(entry.name)) found.push(full);
    }
  })(dir);
  return found.sort();
}

/** The lines a source is made of, as opposed to the blanks and comments between them. */
const is_source_line = line => line !== '' && !line.startsWith('#');

/** Physical line number of each code line, indexed 1-based by code line. */
function physical_lines(content) {
  const physical = [0];
  content.split('\n').forEach((line, i) => { if (is_source_line(line)) physical.push(i + 1); });
  return physical;
}

/**
 * What compiling a source depended on, and nothing else: its code lines.
 *
 * The build writes its own comments back into the file, so a fingerprint over
 * the whole text would go stale the moment a result is recorded. Comments and
 * blank lines are exactly what the compiler never saw — and what the code line
 * numbering already skips — so leaving them out identifies the source as the
 * compiler knew it, however the prose around it moves.
 */
function fingerprint(content) {
  return createHash('sha256').update(content.split('\n').filter(is_source_line).join('\n')).digest('hex');
}

const sanitize = part => part.replace(/[^a-zA-Z0-9.]/g, '_');
const capitalize = part => part.charAt(0).toUpperCase() + part.slice(1);
const lower_initial = part => part.charAt(0).toLowerCase() + part.slice(1);

/**
 * The namespace segments a source's path implies, e.g. `bool/bool.lamb` under
 * root `src` gives `['Bool.', 'Bool.']` — one for the directory, one for the file.
 */
function namespace_parts(root, source_path) {
  const parts = relative(resolve(root), resolve(source_path)).split('/');
  parts[parts.length - 1] = lamb_base(parts[parts.length - 1]);
  return parts.map(part => capitalize(sanitize(part)) + '.');
}

/** What a source's exports are prefixed with. Files at the root export unqualified. */
function namespace(root, source_path) {
  return namespace_parts(root, source_path).slice(0, -1).join('');
}

/** What a source's own names are prefixed with: its namespace, then its file, e.g. `Bool.Bool.`. */
function source_prefix(root, source_path) {
  return namespace_parts(root, source_path).join('');
}

/**
 * The name of what the statement ending on `code_line` makes: a `test` (a bare
 * top-level expression) or a `def` (the one name a statement defines).
 *
 * The name encodes everything needed to record a result later — which file,
 * which line — so nothing else has to be written down and kept in sync.
 */
function line_symbol(kind, root, source_path, code_line) {
  return `:${kind}.${source_prefix(root, source_path)}${code_line}`;
}

/** Where the namespace segments of a `:test.…`, `:def.…` or `:source.…` symbol came from. */
function source_of(root, prefix) {
  const segments = prefix.split('.').filter(Boolean).map(lower_initial);
  return {
    source_path: lamb_source_path(`${root}/${segments.join('/')}`),
    directory: [root, ...segments.slice(0, -1)].join('/'),
  };
}

/** Read a line symbol back: what it is, which source made it, and its line. */
function parse_line_symbol(root, symbol) {
  const match = symbol.match(LINE_SYMBOL);
  if (!match) throw new Error(`not a line symbol: ${symbol}`);
  return { kind: match[1], ...source_of(root, match[2]), code_line: Number(match[3]) };
}

const is_line_symbol = symbol => LINE_SYMBOL.test(symbol);

/**
 * The name recording which source a module was compiled from, and in what state.
 *
 * Results are written back by code line, so a bundle whose modules no longer
 * match the sources would file every one of them under a line that has moved.
 * The fingerprint travels in a symbol name for the same reason a test's line
 * does: the name is the record, so there is nothing else to keep in sync.
 */
function source_symbol(root, source_path, content) {
  return `:source.${source_prefix(root, source_path)}${fingerprint(content)}`;
}

/** Read a source symbol back: which source it names, and what it looked like. */
function parse_source_symbol(root, symbol) {
  const match = symbol.match(SOURCE_SYMBOL);
  if (!match) throw new Error(`not a source symbol: ${symbol}`);
  const { source_path } = source_of(root, match[1]);
  return { source_path, fingerprint: match[2] };
}

const is_source_symbol = symbol => SOURCE_SYMBOL.test(symbol);

module.exports = {
  is_lamb_file,
  lamb_base,
  lamb_source_path,
  module_path,
  sources,
  is_source_line,
  physical_lines,
  fingerprint,
  namespace,
  source_prefix,
  line_symbol,
  parse_line_symbol,
  is_line_symbol,
  source_symbol,
  parse_source_symbol,
  is_source_symbol,
};
