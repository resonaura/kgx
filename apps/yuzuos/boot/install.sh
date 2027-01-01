#!/bin/sh
# SPDX-License-Identifier: Apache-2.0
# One-shot test on the x86_64 CachyOS LTS showcase. Keep GRUB and its initramfs intact.
set -eu
cd "$1"
test "$(id -u)" = 0
test "$(findmnt -n -o SOURCE /boot/efi)" = /dev/nvme0n1p3
test -s /boot/efi/EFI/cachyos/grubx64.efi
test ! -e /boot/efi/EFI/Yuzu
test ! -e /etc/initcpio/post/yuzu
test ! -e /usr/share/plymouth/themes/yuzu
test ! -e /usr/share/icons/hicolor/256x256/apps/yuzuos.png
test -s Yuzu.efi
cmp /boot/vmlinuz-linux-cachyos-lts "/usr/lib/modules/$(uname -r)/vmlinuz"
efibootmgr | grep -qx 'BootOrder: 0000'
if efibootmgr | grep -q '^BootNext:'; then exit 1; fi
backup=/var/backups/yuzu-$(date +%Y%m%d-%H%M%S)
install -d -m700 "$backup"
echo "$backup"
efibootmgr -v > "$backup/entries"
cp -a /boot/efi/EFI /etc/os-release /etc/plymouth/plymouthd.conf /etc/mkinitcpio.conf "$backup/"
cp /boot/initramfs-linux-cachyos-lts.img /boot/vmlinuz-linux-cachyos-lts "$backup/"
awk '{for(i=1;i<=NF;i++) if($i !~ /^(BOOT_IMAGE=|initrd=|quiet$|splash$|loglevel=|yuzu[.]boot=|vt.global_cursor_default=|systemd.show_status=|rd.systemd.show_status=|logo.nologo$|udev.log_level=|rd.udev.log_level=)/) printf "%s ", $i; print "yuzu.boot=1"}' /proc/cmdline > "$backup/options.txt"
grep -q 'root=UUID=' "$backup/options.txt"
test "$(wc -c < "$backup/options.txt")" -lt 1536
theme=/usr/share/plymouth/themes/yuzu
install -d "$theme"
install -m644 yuzu.plymouth yuzu.script base.png bar.png "$theme/"
trap 'cp -a "$backup/plymouthd.conf" /etc/plymouth/plymouthd.conf' EXIT
plymouth-set-default-theme yuzu
nice -n12 mkinitcpio --nopost -k "$(uname -r)" -g "$backup/initrd.img"
lsinitcpio "$backup/initrd.img" > "$backup/contents"
for file in yuzu.script base.png bar.png yuzu.plymouth; do
    grep -q "themes/yuzu/$file" "$backup/contents"
done
grep -q 'plymouth/script.so' "$backup/contents"
dir=/boot/efi/EFI/Yuzu
mkdir "$dir"
cp Yuzu.efi "$backup/initrd.img" "$backup/options.txt" "$dir/"
cp "$backup/vmlinuz-linux-cachyos-lts" "$dir/linux.efi"
sync -f "$dir"
cmp "$backup/vmlinuz-linux-cachyos-lts" "$dir/linux.efi"
cmp "$backup/initrd.img" "$dir/initrd.img"
efibootmgr --create-only -d /dev/nvme0n1 -p 3 -L Yuzu -l '\EFI\Yuzu\Yuzu.efi'
entry=$(efibootmgr | awk '/^Boot....[*] Yuzu[ \t]/{print substr($1,5,4)}')
test "${#entry}" = 4
efibootmgr -n "$entry"
efibootmgr | grep -qx 'BootOrder: 0000'
install -Dm644 yuzuos.png /usr/share/icons/hicolor/256x256/apps/yuzuos.png
sed -i -e 's/^NAME=.*/NAME="YuzuOS"/' -e 's/^PRETTY_NAME=.*/PRETTY_NAME="YuzuOS"/' -e 's/^LOGO=.*/LOGO=yuzuos/' /etc/os-release
trap - EXIT
