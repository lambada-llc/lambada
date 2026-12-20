# LambAda

LambAda is lightweight syntactic sugar for writing programs using minimal calculi.
[The interactive tree calculus playground](https://treecalcul.us/live/) uses LambAda
and this repo focuses on writing programs in [tree calculus, specifically _triage calculus_](https://treecalcul.us/specification/).

The program compiling LambAda syntax down to trees is a tree that [is written in LambAda](https://github.com/lambada-llc/arboretum/blob/main/src/lambada/compiler.lamb) and [ships here as a tree](./compiler).
LambAda goes back over a decade, targeting [different calculi over the years](https://lambada.pages.dev/) before most recently locking in on triage calculus.

## Example
```
\a \b a (\c c 0) "A" [b]
```
would be notation for
$\lambda a.\lambda b.a\ (\lambda c.c\ 0)\ “A”\ [b]$
where $0$ is a natural number, $“A”$ is a string of text, and $[b]$ is a singleton array containing $b$.
It desugars to

<img src="./README-example.png" width="128">

or
```
△ (△ (△ (△ (△ △ (△ (△ (△ △ (△ (△ (△ △ △)) △))) (△ △)))) (△ (△ (△ (△ (△ (△ (△ △)) △)) (△ △ (△ (△ (△ (△ (△ △)) △)) (△ △ △))))) (△ △ (△ (△ (△ △) (△ △ (△ △ (△ △ (△ △ (△ △ (△ (△ △) △))))))) △))))) (△ △ (△ (△ △) (△ △ △)))
```
in tree calculus, following specific rules for eliminating the abstractions, and some reasonable conventions for representing the data types.

Check out [the tree calculus playground](https://treecalcul.us/live/) and [website](https://treecalcul.us/) for more advanced fully functional examples.

## Building something
[`compiler/compile.sh`](./compiler/) compiles a single expression against a single file of definitions.
For anything larger, [`bin/lambada.js`](./bin/) builds a whole directory of sources at once: symbols are namespaced by where they live and dependencies between files are resolved automatically, with no import statements, and every bare top-level expression is an expect test whose result is written back into the source.
`lambada.js repl` evaluates expressions interactively against compiled libraries, given as DAG files.

## Disclaimer
As of today, specifying and developing LambAda with the formal rigor deserving of a programming language has not been a priority! The project's mission is purely pragmatic: to let us write and read programs in calculi. It makes no stability or correctness guarantees. Details and precise feature sets have changed many times and will continue to do so. For instance, algebraic data types have been desugared to [Scott encoding](https://en.wikipedia.org/wiki/Mogensen%E2%80%93Scott_encoding) and are now also offered as plain trees, and the library is in the middle of moving between the two.

## Motivation
Consider small [calculi](https://github.com/barry-jay-personal/blog/blob/main/2024-12-12-calculus-calculi.md), from λ-calculus and combinatory logic all the way to tree calculi.
We mostly see them as the theoretical foundation for programming languages and paradigms but rarely as a [tool for writing real programs](https://tromp.github.io/cl/lazy-k.html) directly.
There are at least the following problems contributing to this:
1. Lack of side effects: Calculi tend to not have built-in support for painting pixels, playing sounds or fetching cat pictures.
2. Lack of libraries: Consider even pure logic or algorithms expressed in some calculus, such as turning common image file formats into color arrays and vice versa. This is hard to come by, despite being perfectly possible and likely valuable for formal proofs or to serve as reference implementations.
3. Lack of human-friendly syntax: Minimalism is good for theoretical analysis (proofs, invariants, etc) but [not great for readability](https://en.wikipedia.org/wiki/SKI_combinator_calculus#Examples_of_reduction).

Problems 2 and 3 are what LambAda aims to address! We also hope to defuse problem 1: Said side-effects are typically provided by/built on top of operating system APIs! The boundary between operating systems and programming languages is a complex topic, can stand in the way of platform independence, is the subject of [standardization efforts](https://wasi.dev/) and a common source of confusion for new developers. On the other hand, the calculi we care about are [pure](https://en.wikipedia.org/wiki/Purely_functional_programming) and live outside of any concrete platform by construction. However, they can very much _model_ arbitrary side-effects.
None of this is news and the world has come up with various solutions, from monads to algebraic effects.
What is notable is that, being reflective, tree calculus can all by itself convert arbitrary programs into platform-specific/side-effectful formats, at the whim of the developer!
[This demo](https://treecalcul.us/live/?example=portability) hints at how this works, taking basic text input and output as the example side-effect.

## Syntax
- Function application `α β` (left associative), parentheses `()` and the `$` operator behave like in Haskell. They desugar into function applications of the underlying calculus, in the desired order.
- Anything following `#` is a comment.
- Lambda abstractions `\variable body` desugar via [abstraction elimination](https://en.wikipedia.org/wiki/Combinatory_logic#Completeness_of_the_S-K_basis). For tree calculus in particular, [this repo](https://github.com/lambada-llc/tree-calculus/tree/main/implementation/typescript/src/abstraction-elimination) benchmarks a number of elimination strategies.
- Lists `[ α, β, ... ]` desugar to `(△ α (△ β (△ ...)))` where the empty list `[]` desugars to `△`.
  `;` is another spelling of the separator, and a trailing separator is allowed — in records too.
- Boolean convention: `△` is false and `△ △` is true, though no names (such as `false` or `true`) are predefined. This convention only matters for the number, character and string constants below.
- Natural numbers `123` desugar to lists of booleans representing their binary encoding, with the least significant bit (LSB) as first element of the list.
- Character constants `'🤡'` desugar like their corresponding unicode code point (as a natural number) would. 
- String constants `"foo"` desugar like a list of their corresponding unicode code points would.
  A backslash escapes the next character, as in JSON but only as far as JSON's simple cases go: `\"`, `\\`, `\n`, `\t`, `\r`.
  Any other character after a backslash is an error, and a string may still span lines by containing a line break as it is written.
  Character constants take the character verbatim, so `'\'` and `'''` need no escape.
- Records `{ k: v, ... }` desugar to `Map.set k v ...` where the empty record `{}` desugars to `△`.
  The `: v` part is optional, `v` is assumed to be `△` when omitted. This is useful for defining sets.
  Note that `k` may be any value. Using string constants results in JSON-like notation.
- Expressions can be assigned to names using `=`, which hides any potential previous meaning of that same name to all code that follows. Those names may not start with an uppercase ASCII character, because those are reserved for:
- ADTs come in two encodings, picked by how the declaration is spelled. `List = Nil | Cons hd tl` represents a value as a tree whose shape names its variant, the way the core writes such types by hand: a triage tells the leaf, a stem and a fork apart, so `Nil = △` and `Cons hd tl = △ hd tl` (and `False = △`, `True = △ △`, `Some x = △ x`). A type with more variants codes the rest in the fork as `△ code payload`, the code a constant tree read one triage step per level, or bare under the stem as `△ code` when none of them has a field; a payload is `△` for no field, the field itself for one, and right-nested forks `△ a (△ b c)` for more. `List \= Nil | Cons hd tl` desugars into [Scott encoded](https://en.wikipedia.org/wiki/Mogensen%E2%80%93Scott_encoding) constructors instead, `Nil = \on_nil \on_cons on_nil` and `Cons = \hd \tl \on_nil \on_cons on_cons hd tl` — `\=` reads as "defined by lambdas", which is what the encoding is, and a value of such a type is eliminated by applying it to one continuation per constructor. Both spellings generate, besides the constructors, a dispatcher `Cons_Dispatch f alt x` per constructor — `f hd tl` if `x` is a `Cons`, `alt` otherwise — and an eliminator `List_match on_nil on_cons x` per type that takes the continuations in declaration order and the value last; written against those, code reads the same under either encoding. Tree-encoded values are compared by the generic `equal` and eliminated by one triage per level of their shape, while a Scott value costs an application per alternative; the eliminators of the tree encoding are themselves trees built from their continuations, so one applied to constant continuations reduces to a single tree once. Which tree each constructor builds is written below a tree-encoded declaration in a file, by the build like an expect test's result, so `List = Nil | Cons hd tl` reads
  ```
  List = Nil | Cons hd tl
  # = Nil := △
  #   Cons := △ hd tl
  ```
  The type's name must start with an uppercase ASCII character `A..Z`, which is what tells a definition from an assignment; constructor names may start with either case, as in `Maybe = nothing | just x`.
