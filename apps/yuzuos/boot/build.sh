#!/bin/sh
# SPDX-License-Identifier: Apache-2.0
set -eu
mkdir -p "$1"
out=$(cd "$1" && pwd)
cd "$(dirname "$0")/.."
bun --conditions=development build/boot/generate.ts "$out"
clang --target=x86_64-pc-windows-msvc -ffreestanding -fshort-wchar -fno-stack-protector \
  -fno-builtin -mno-red-zone -Oz -Wall -Wextra -Werror -I"$out" -c boot/loader.c -o "$out/loader.obj"
set -- /subsystem:efi_application /entry:efi_main /nodefaultlib /machine:x64 /opt:ref /dynamicbase \
  /out:"$out/Yuzu.efi" "$out/loader.obj"
if command -v lld-link >/dev/null; then
  lld-link "$@"
else
  rustc=$(rustup which --toolchain 1.97.1 rustc)
  host=$("$rustc" -vV | awk '/^host:/{print $2}')
  "$("$rustc" --print sysroot)/lib/rustlib/$host/bin/rust-lld" -flavor link "$@"
fi
