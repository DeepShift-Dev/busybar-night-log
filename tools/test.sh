#!/bin/sh
# Night Log's rules, checked outside the BUSY Bar:   sh tools/test.sh   (or npm test)
#
# Runs tools/*.test.ts (the rules, the screen against a bar that refuses, the shared interface rules) with Node's own test runner. Needs Node 22.18 or newer, which runs .ts files as they
# are (NODE=<path> picks another Node). Nothing is installed.
set -e
cd "$(dirname "$0")/.."
"${NODE:-node}" --test tools/*.test.ts
