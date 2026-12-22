#!/system/bin/sh
# Local control server for the Kali app. Binds 127.0.0.1 only. Started on demand by the app
# (through bgservice -> run.sh 'kali'); exits by itself after 10 min with no requests.
BASE=/data/local/kalictl; PORT=8100
mkdir -p $BASE/www/cgi-bin $BASE/jobs
# already running?
for p in /proc/[0-9]*; do c=$(cat $p/cmdline 2>/dev/null | tr "\0" " "); case "$c" in *"httpd -p 127.0.0.1:$PORT"*) exit 0;; esac; done
# make sure Kali is mounted
grep -q " /data/local/kali " /proc/mounts || /system/bin/sh /data/local/kali-start.sh /bin/true
[ -s $BASE/token ] || { busybox od -An -tx1 -N12 /dev/urandom | tr -d ' \n' > $BASE/token; chmod 600 $BASE/token; }
sed "s/@@TOKEN@@/$(cat $BASE/token)/" $BASE/index.tpl > $BASE/www/index.html
cp $BASE/cgi-bin/run $BASE/www/cgi-bin/run; chmod 755 $BASE/www/cgi-bin/run
date +%s > $BASE/alive
busybox httpd -p 127.0.0.1:$PORT -h $BASE/www
# idle watchdog
( while :; do sleep 60
    for p in /proc/[0-9]*; do c=$(cat $p/cmdline 2>/dev/null | tr "\0" " "); case "$c" in *"httpd -p 127.0.0.1:$PORT"*) H=${p#/proc/};; esac; done
    [ -z "$H" ] && exit 0
    LAST=$(cat $BASE/alive 2>/dev/null); NOW=$(date +%s)
    if [ $((NOW-${LAST:-0})) -gt 600 ]; then kill $H 2>/dev/null; exit 0; fi
    H=""
  done ) </dev/null >/dev/null 2>&1 &
