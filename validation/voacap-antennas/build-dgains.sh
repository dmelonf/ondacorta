#!/bin/bash
# Builds dgains (validation 8.2, configuration A) against a built voacapl source tree:
#   validation/voacap-antennas/build-dgains.sh VOACAPL_SRC OUT_BIN
# VOACAPL_SRC is the voacapl 0.7.5 source directory after `make` (its src/*/lib*.a are linked).
# dirgain.for is voacapl's own; only its progress-bar calls (a Windows compiler extension) are
# removed, into a temporary copy. Nothing of voacapl is kept in this repository.
set -euo pipefail
src=$(cd "$1" && pwd); out=$2
here=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d)
sed -e '/window_update@/d' -e '/if(iv.ne.0 .and. mod(iv,60).eq.0) then/,/^        end if/d' \
  "$src/src/wp10dwin/dirgain.for" > "$tmp/dirgain_nw.for"
gfortran -O2 -std=legacy -w -o "$out" "$here/dgains.for" "$tmp/dirgain_nw.for" \
  "$src/src/wp10dwin/libwp10dwin.a" "$src/src/voa_lib/libvoa.a" "$src/src/modules/libmodules.a"
rm -rf "$tmp"
echo "built $out"
