## Source

`compile.dagz`, `compile_file.dagz`, `compile_to_dag.dagz`, `compile_to_dag_with_spans.dagz` and `statements.dagz` are built from [`src/lambada/compiler.lamb`](https://github.com/lambada-llc/arboretum/blob/main/src/lambada/compiler.lamb)
by [arboretum's build](https://github.com/lambada-llc/arboretum/blob/main/build.sh), which extracts them
from the library it just compiled and writes them here, compressed as
[dagz](https://github.com/lambada-llc/tree-calculus/tree/main/conventions#compressed-dags-dagz):
about 2.7 kB each rather than 70 kB of DAG text. Names are not kept; each file
is just its program. `dag.js dagz compile_file.dagz` gives the DAG back.

The same build writes the tree calculus runtime they were built and probed
with to [`bin/tree-calculus/`](../bin/tree-calculus/), which is what runs them
when no checkout is given.

`compile` compiles one expression straight to the tree it denotes, prelude
included, so it is the one file that needs nothing but the tree calculus
runtime's [`main.js`](https://github.com/lambada-llc/tree-calculus/tree/main/bin):

``` bash
./main.js -dagz -file compile.dagz -string '\x \y x' -nat 42 -nat 1337   # 42
```

`compile_file` compiles a whole source: it splits it into statements by
indentation, compiles each, and names each bare expression's value
`:line.<n>` after the code line it ends on, which is what an expect test is
named by. A statement it cannot compile it records as `:fail.<n>`.

`statements` is the first half of that on its own: a source's statements,
each with the code line it ends on. Nothing compiles with it; it is what
[`codemirror/scripts/statements-agree.mjs`](../codemirror/scripts/statements-agree.mjs)
holds the editor's own splitting to, since an editor that split differently
would compile text the build never does.

`compile_to_dag` compiles one statement, which is what an editor wants as the
text changes. The spanned variant emits the same DAG plus `X::s,e Y` alias
lines recording where each node was written — what the
[codemirror package](../codemirror/) resolves go to definition on.

`compile.sh` is a thin wrapper over `bin/lambada.js emit`. Both need Node.js and nothing else; `compile.sh` leaves the runtime's CLI beside it as `tree-calculus.js`, which runs what it writes.

## Examples

``` bash
# Emit function that generates an app config from the emit-json example
cat ../examples/emit-json.lamb | ./compile.sh '\bucket_id to_string $ generate_app_config bucket_id' > /tmp/generate_app_config.dag
# Generate some app configs
node ./tree-calculus.js -dag -file /tmp/generate_app_config.dag -string foo
node ./tree-calculus.js -dag -file /tmp/generate_app_config.dag -string some_much_longer_bucket_id
```

``` bash
# Compile the portability example and evaluate the translation of the example_program into bash
cat ../examples/portability.lamb | ./compile.sh 'to_bash example_program' > /tmp/example_program.dag
# Extract and store bash script from dag
node ./tree-calculus.js -dag -file /tmp/example_program.dag -string > /tmp/example_program.sh
chmod +x /tmp/example_program.sh
# Test that bash script indeed behaves like example_program
echo -n nonsense | /tmp/example_program.sh; echo
echo -n secret | /tmp/example_program.sh; echo
```

## Changelog

The LambAda "language" and compiler have been developed on and off over years, turning out useful over and over again during calculus explorations:

* 2012: First version of LambAda created for [this project](https://lambada.pages.dev/) that experiments with bootstrapping a language from the [Iota combinator](https://en.wikipedia.org/wiki/Iota_and_Jot). LambAda compiler and Iota runtime written in C# and transpiled to JavaScript using [Script#](https://github.com/nikhilk/scriptsharp). The only conveniences LambAda provides at this point are assignments and abstraction elimination.
* 2013: Support for number and string constants added. Support for algebraic data type definitions added. Rewriting the LambAda compiler in LambAda. Support for list syntax added as first LambAda feature written only in LambAda. Experiments with structure editing.
* 2014: Reading papers and performing various experiments related to type systems. (None of the results have been baked into LambAda so far.)
* 2015: Migrating code from OneDrive to GitHub, rewriting Iota runtime from C# to TypeScript.
* 2016: Starting to use VSCode instead of Visual Studio.
* 2017-2022: Maintenance mode and various tweaks, formalizing thoughts, attempts to reduce runtime further. Post about [one-point bases for λ-calculus](https://olydis.medium.com/one-point-bases-for-%CE%BB-calculus-4163b1b326ad).
* 2023: Coming across Barry Jay's tree calculus in search of a smaller and more principled foundation. Updating runtimes to execute tree calculus instead of Iota (first by literally defining Iota in terms of tree nodes). Gradually rewriting LambAda compiler to emit more canonical trees and making use of tree calculus features directly. Result is significantly faster, presumably predominatly due to more efficient data representations (in terms of reduction steps necessary to manipulate or branch based on).
* 2024: Launching the [tree calculus playground](https://treecalcul.us/live/) with LambAda and writing a load of tree calculus demos using it.
* 2025: Creating this public repo to make the various demos written in LambAda more widely accessible. Added support for character constants.
* 2026: Added escape sequences to string constants — JSON's simple ones (`\"`, `\\`, `\n`, `\t`, `\r`), which retires the workarounds demos used to reach for, such as writing a quote as `[34]` or substituting one character for another after the fact.
