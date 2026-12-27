# Load targets — <project>

Copy this file into the project's folder of the code review (next to `bindings.md`), fill it and keep it current. The code review's dimension
C5 (scalability and performance) asks "will it hold under the intended load?", and this file is where the intended load is written down, so
that the answer is a comparison and not an impression. A project with nothing that a load can hurt (no service, no queue, no store that
grows) writes one line saying so.

The tests that the method asks for (section 3.7) do not measure time. The numbers below are for the project's own load runs, whose tools and
environments the framework does not set.

**Last reviewed:** YYYY-MM-DD · **Next review:** when a target changes, or at each code review

## Targets

One row per flow, endpoint or job that has a target. Fill only the columns that matter to it; leave the others `-`.

| Flow, endpoint or job | Intended load (a rate, at the peak) | Data it works on (rows or bytes, now and in a year) | Target (an answer time at a percentile, a throughput, or the age of the oldest waiting job) | Where and how it is measured | Last measured |
| --------------------- | ----------------------------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------- | ------------- |
|                       |                                     |                                                     |                                                                                                |                              |               |

## Beyond the target

What the system does above the intended load: it waits in a queue, refuses, or sheds work, and what the caller sees. A limit that is not written
here is a surprise in use.

| Flow, endpoint or job | Above the target it … | The limit and where it is set |
| --------------------- | --------------------- | ----------------------------- |
|                       |                       |                               |

## Tests that guard the shape of the load

The tests of section 3.7 of the method (one slow job does not hold up the others; the number of queries does not grow with the number of rows)
that exist for the flows above, so that a reviewer can find them.

| Flow, endpoint or job | Test (path and name) | What it holds |
| --------------------- | -------------------- | ------------- |
|                       |                      |               |

## Not covered

What has no target yet and why (for example, "no traffic yet"), so that an empty row is read as a decision and not as an oversight.
