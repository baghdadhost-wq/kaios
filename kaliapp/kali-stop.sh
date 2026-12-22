#!/system/bin/sh
# Stop processes using the Kali chroot and unmount everything.
MNT=/data/local/kali
BB=/system/xbin/busybox
[ -x $BB ] || BB=$(command -v busybox)

for p in /proc/[0-9]*; do
    r=$(readlink $p/root 2>/dev/null)
    case "$r" in $MNT*) kill ${p#/proc/} 2>/dev/null ;; esac
done
sleep 1
for m in sdcard tmp dev/pts dev sys proc; do
    grep -q " $MNT/$m " /proc/mounts && umount $MNT/$m 2>/dev/null || true
done
if grep -q " $MNT " /proc/mounts; then
    umount $MNT || { echo "busy: $MNT"; exit 1; }
fi
[ -f /data/local/kali.loop ] && $BB losetup -d $(cat /data/local/kali.loop) 2>/dev/null
rm -f /data/local/kali.loop
echo "kali stopped"
