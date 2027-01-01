#!/bin/sh
# SPDX-License-Identifier: Apache-2.0
# mkinitcpio post hook for the CachyOS LTS preset only.
set -eu
test "$2" = /boot/initramfs-linux-cachyos-lts.img || exit 0
mountpoint -q /boot/efi
dir=/boot/efi/EFI/Yuzu
test -s "$dir/Yuzu.efi"
test -s "$1" && test -s "$2" || exit 1
cp "$1" "$dir/linux.new"
cp "$2" "$dir/initrd.new"
sync -f "$dir"
mv -f "$dir/initrd.new" "$dir/initrd.img"
mv -f "$dir/linux.new" "$dir/linux.efi"
sync -f "$dir"
