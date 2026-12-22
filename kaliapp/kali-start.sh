#!/system/bin/sh
# Mount the Kali chroot (if not mounted) and open a shell or run a command inside it.
# Usage:  sh /data/local/kali-start.sh            -> interactive bash
#         sh /data/local/kali-start.sh nmap -h    -> run one command
IMG=/mnt/media_rw/6331-6330/kali/kali.img
MNT=/data/local/kali
BB=/system/xbin/busybox
[ -x $BB ] || BB=/system/bin/busybox
[ -x $BB ] || BB=$(command -v busybox)

if ! grep -q " $MNT " /proc/mounts; then
    [ -f "$IMG" ] || { echo "image not found: $IMG"; exit 1; }
    mkdir -p $MNT
    LOOP=""
    for i in 0 1 2 3 4 5 6 7; do
        if [ "$(cat /sys/block/loop$i/size)" = "0" ]; then LOOP=/dev/block/loop$i; break; fi
    done
    [ -n "$LOOP" ] || { echo "no free loop device"; exit 1; }
    $BB losetup $LOOP $IMG || exit 1
    mount -t ext4 -o noatime $LOOP $MNT || { $BB losetup -d $LOOP; exit 1; }
    echo $LOOP > /data/local/kali.loop
    mount -t proc proc $MNT/proc
    mount -t sysfs sysfs $MNT/sys
    $BB mount --bind /dev $MNT/dev
    $BB mount --bind /dev/pts $MNT/dev/pts
    mount -t tmpfs -o size=32m tmpfs $MNT/tmp
    mkdir -p $MNT/sdcard
    $BB mount --bind /mnt/media_rw/6331-6330 $MNT/sdcard
    # Expose Android /system read-only so tools inside the chroot can read the WLAN
    # kernel module (/system/lib/modules/pronto/pronto_wlan.ko) for monitor mode.
    mkdir -p $MNT/system
    $BB mount --bind /system $MNT/system
    $BB mount -o remount,ro,bind $MNT/system 2>/dev/null
fi

ENV="HOME=/root USER=root LANG=C.UTF-8 TERM=${TERM:-xterm} PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
# Android "paranoid network": sockets need group inet(3003)/net_raw(3004) once a tool drops capabilities.
IN="/usr/sbin/chroot --groups=0,3003,3004,3005,3001,3002 / /usr/bin/env -i $ENV"
if [ $# -eq 0 ]; then
    exec $BB chroot $MNT $IN /bin/bash -l
else
    exec $BB chroot $MNT $IN "$@"
fi
