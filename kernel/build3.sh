set -e
# Phase 3 kernel: phase 2 (TTL/HL + Layer-2) + USB host-side drivers (storage, USB-Ethernet).
# The USB controller mode itself is changed in the device tree (26.dtb), not here.
cd ~/nokia
export ARCH=arm CROSS_COMPILE=$HOME/nokia/arm-eabi-4.8/bin/arm-eabi-
HC="-Wall -O2 -fomit-frame-pointer -std=gnu89 -Wno-error"
MK="make -C kernel O=$HOME/nokia/out3 LOCALVERSION= CC=${CROSS_COMPILE}gcc HOSTCFLAGS=$(printf %q "$HC")"
mkdir -p out3
cp /mnt/c/Users/baghd/Documents/Nokia6300-backup/phone_kconfig.txt out3/.config
cd kernel
scripts/config --file ../out3/.config \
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
  -e NET_SCH_FQ_CODEL -e NET_SCH_TBF \
  -e SCSI -e BLK_DEV_SD -e USB_STORAGE -e USB_ANNOUNCE_NEW_DEVICES \
  -e USB_USBNET -e USB_NET_AX8817X -e USB_NET_AX88179_178A -e USB_NET_CDCETHER \
  -e USB_NET_CDC_NCM -e USB_RTL8152 -e USB_NET_RNDIS_HOST \
  -m MAC80211 -d MAC80211_MESH -d CFG80211_WEXT
# USB WiFi adapter drivers, all as loadable modules (=m) to save RAM.
# Must keep CFG80211_WEXT and MAC80211_MESH off: both change structs/macros the binary pronto_wlan.ko was built against.
scripts/config --file ../out3/.config \
  -e WLAN_VENDOR_ATH -e WLAN_VENDOR_RALINK -e WLAN_VENDOR_REALTEK -e WLAN_VENDOR_MEDIATEK \
  -e WLAN_VENDOR_ZYDAS -e WLAN_VENDOR_INTERSIL -e WLAN_VENDOR_ATMEL -e WLAN_VENDOR_BROADCOM \
  -e WLAN_VENDOR_MARVELL -e WLAN_VENDOR_RSI \
  -m ATH9K_HTC -m CARL9170 -m ATH6KL -m ATH6KL_USB -m AR5523 \
  -m RT2X00 -m RT2500USB -m RT73USB -m RT2800USB \
  -e RT2800USB_RT33XX -e RT2800USB_RT35XX -e RT2800USB_RT3573 -e RT2800USB_RT53XX \
  -e RT2800USB_RT55XX -e RT2800USB_UNKNOWN \
  -m RTL8187 -m RTL_CARDS -m RTL8192CU -m RTL8XXXU -e RTL8XXXU_UNTESTED \
  -m MT7601U -m ZD1211RW -m P54_COMMON -m P54_USB -m AT76C50X_USB \
  -m BRCMFMAC -e BRCMFMAC_USB -m MWIFIEX -m MWIFIEX_USB \
  -m LIBERTAS -m LIBERTAS_USB -m RSI_91X -m RSI_USB -m USB_NET_RNDIS_WLAN \
  -m R8188EU -m R8712U
cd ..
eval $MK olddefconfig
grep -E "^(# )?CONFIG_(CFG80211_WEXT|MAC80211_MESH|MAC80211|VLAN_8021Q)[= ]" out3/.config
if grep -qE "^CONFIG_(CFG80211_WEXT|MAC80211_MESH|VLAN_8021Q)=" out3/.config; then echo "ABI-BREAKING OPTION ENABLED, abort"; exit 1; fi
eval $MK -s kernelrelease
eval $MK -j$(nproc) zImage modules 2>&1 | tail -40
ls -l out3/arch/arm/boot/zImage out3/Module.symvers
echo BUILD_DONE
