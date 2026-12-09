#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")/.."
if [ "$#" -eq 0 ]; then set -- all; fi
if [ "$1" = --quick ]; then shift; set -- quick "$@"; fi
exec python3 scripts/check.py "$@"
