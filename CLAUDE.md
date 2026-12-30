# Expect tests

A bare top-level expression in a `.lamb` file is a test: the build writes its
value beneath it as a `# = …` comment, and a changed value shows up as a diff.

**Print the value, never assert it.** A test is the expression whose value you
want to see, written bare: `not true`, not `equal (not true) false`. The
build writes the value beneath it, so the source records what the code
does, and a change shows up in the diff as the old value and the new one.
An `equal x expected` test only ever shows `true` or `false`. It hides the
value, and when it breaks it doesn't say what came out instead. If the raw
value is unreadable, set `_to_string` to a renderer for its type before the
test; don't compare it with an expected value. Use `equal` only when
equality itself is what the code under test computes.
