#!/system/bin/sh
# Resident Kali worker. Started once by the app (via bgservice -> run.sh 'kaliworker').
# Talks to the app ONLY through system properties (no network). Streams tool output back
# in base64 batches. Exits by itself when the app stops sending heartbeats.
BASE=/data/local/kalictl; OUT=$BASE/out; PIDF=$BASE/job.pid
KS=/data/local/kali-start.sh; CROOT=/data/local/kali
P=sys.kctl
BATCH=4800          # raw bytes delivered per read
STALE=150           # loops (~30s at 0.2s) without a heartbeat change -> exit

g() { getprop $P.$1; }
s() { setprop $P.$1 "$2"; }

# ---- singleton: if another worker is already looping, do nothing ----
mkdir -p $BASE $CROOT/tmp 2>/dev/null
if [ -f $BASE/worker.pid ] && kill -0 "$(cat $BASE/worker.pid 2>/dev/null)" 2>/dev/null; then
    exit 0
fi
echo $$ > $BASE/worker.pid

LOG=$BASE/worker.log
cleanup() { echo "$(date +%T) EXIT trap" >> $LOG; kill_job; rm -f $BASE/worker.pid; s state gone; }
kill_job() {
    pid=$(cat $PIDF 2>/dev/null)
    [ -n "$pid" ] && { pg=$(cut -d' ' -f5 /proc/$pid/stat 2>/dev/null); kill -- -${pg:-$pid} 2>/dev/null; kill $pid 2>/dev/null; }
    rm -f $PIDF
}
trap cleanup EXIT

start_job() {   # $1 = number of command chunks
    kill_job
    n=$1; b64=""; i=0
    while [ $i -lt $n ]; do b64="$b64$(g c$i)"; i=$((i+1)); done
    printf '%s' "$b64" | busybox base64 -d > $CROOT/tmp/job.cmd 2>/dev/null
    : > $OUT; s jobdone 0; s state running
    # run the job in its OWN session (setsid) so that killing its process group
    # never kills this worker, which started it.
    cat > $BASE/jobrun.sh <<JR
timeout 1800 /system/bin/sh $KS /bin/bash /tmp/job.cmd >> $OUT 2>&1
rc=\$?
echo >> $OUT; echo "[exit \$rc]" >> $OUT
setprop $P.jobdone 1
JR
    busybox setsid /system/bin/sh $BASE/jobrun.sh >/dev/null 2>&1 &
    echo $! > $PIDF
}

send_read() {   # $1 = offset
    off=$1
    total=$(wc -c < $OUT 2>/dev/null); total=${total:-0}
    # extract the block to a file (never a shell var: that would strip trailing
    # newlines and cannot hold NUL bytes). Keeps streaming binary-safe.
    busybox tail -c +$((off+1)) $OUT 2>/dev/null | busybox head -c $BATCH > $BASE/blk
    raw=$(wc -c < $BASE/blk); raw=${raw:-0}
    busybox base64 < $BASE/blk | tr -d '\n' | busybox fold -w88 > $BASE/ob
    # the "|| [ -n "$ln" ]" catches a final line that fold left without a newline
    j=0; while IFS= read -r ln || [ -n "$ln" ]; do setprop $P.o$j "$ln"; j=$((j+1)); done < $BASE/ob
    s ocnt $j; s olen $raw; s ototal $total
    jd=$(g jobdone)
    if [ "$jd" = 1 ] && [ $((off+raw)) -ge $total ]; then s done 1; else s done 0; fi
}

: > $BASE/worker.log; echo "$(date +%T) worker start pid $$" >> $BASE/worker.log; s state idle; s done 0; last=""; lastkill="$(g kill)"; hbv="$(g hb)"; hbn=0
while :; do
    # heartbeat staleness
    cur=$(g hb)
    if [ "$cur" = "$hbv" ]; then hbn=$((hbn+1)); else hbv="$cur"; hbn=0; fi
    [ $hbn -ge $STALE ] && { echo "$(date +%T) stale hb exit (hbn=$hbn)" >> $LOG; break; }

    # stop has its own channel so it never races with read requests on req
    kl=$(g kill)
    if [ -n "$kl" ] && [ "$kl" != "$lastkill" ]; then echo "$(date +%T) KILL kl=$kl" >> $LOG; lastkill="$kl"; kill_job; s jobdone 1; fi

    req=$(g req)
    if [ -n "$req" ] && [ "$req" != "$last" ]; then
        last="$req"
        seq=${req%%:*}; rest=${req#*:}; verb=${rest%%:*}; arg=${rest#*:}
        case "$verb" in
            run)  echo "$(date +%T) run chunks=$arg" >> $LOG; start_job "$arg" ;;
            read) send_read "$arg" ;;
            stop) kill_job; s jobdone 1 ;;
            bye)  s ack "$seq"; break ;;
        esac
        s ack "$seq"
    fi
    busybox sleep 0.2
done
