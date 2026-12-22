set -e
# Phase 2 kernel: TTL/HL (phase 1) + Layer-2 features. Same source (e79a406), same toolchain.
cd ~/nokia
export ARCH=arm CROSS_COMPILE=$HOME/nokia/arm-eabi-4.8/bin/arm-eabi-
HC="-Wall -O2 -fomit-frame-pointer -std=gnu89 -Wno-error"
MK="make -C kernel O=$HOME/nokia/out2 LOCALVERSION= CC=${CROSS_COMPILE}gcc HOSTCFLAGS=$(printf %q "$HC")"
mkdir -p out2
cp /mnt/c/Users/baghd/Documents/Nokia6300-backup/phone_kconfig.txt out2/.config
cd kernel
scripts/config --file ../out2/.config \
  -d LOCALVERSION_AUTO --set-str LOCALVERSION "-perf-g4f9e270fd77f" \
  -d MODULE_SIG_FORCE \
  -e NETFILTER_XT_TARGET_HL -e IP_NF_TARGET_TTL -e IP6_NF_TARGET_HL \
  -d VLAN_8021Q \
  -e MACVLAN -e VETH \
  -e BRIDGE_NETFILTER -e NETFILTER_XT_MATCH_PHYSDEV \
  -e BRIDGE_EBT_T_FILTER -e BRIDGE_EBT_T_NAT -e BRIDGE_EBT_802_3 -e BRIDGE_EBT_AMONG \
  -e BRIDGE_EBT_ARP -e BRIDGE_EBT_IP -e BRIDGE_EBT_IP6 -e BRIDGE_EBT_LIMIT -e BRIDGE_EBT_MARK \
  -e BRIDGE_EBT_PKTTYPE -e BRIDGE_EBT_STP -e BRIDGE_EBT_VLAN -e BRIDGE_EBT_ARPREPLY \
  -e BRIDGE_EBT_DNAT -e BRIDGE_EBT_MARK_T -e BRIDGE_EBT_REDIRECT -e BRIDGE_EBT_SNAT \
  -e BRIDGE_EBT_LOG -e BRIDGE_EBT_NFLOG \
  -e NET_ACT_VLAN -e NET_ACT_PEDIT -e NET_ACT_CSUM \
  -e NET_SCH_FQ_CODEL -e NET_SCH_TBF
cd ..
eval $MK olddefconfig
eval $MK -s kernelrelease
eval $MK -j$(nproc) zImage modules 2>&1 | tail -40
ls -l out2/arch/arm/boot/zImage out2/Module.symvers
echo BUILD_DONE
