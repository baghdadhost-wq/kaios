# Internal WiFi (WCN36xx / Prima) — capability research

Device: Nokia 6300 4G, MSM8909, kernel `4.9.240-perf-g4f9e270fd77f` (armv7l),
WiFi driver = stock binary `pronto_wlan.ko` (Prima, QWLAN version 3.0.10.085).

## 1. Monitor mode — WORKS (RX only)

The Prima driver does **not** support nl80211 `iw set type monitor` (returns -95).
Instead monitor is a **load-time module mode**:

```sh
# WiFi must be OFF first (KaiOS Settings) so the module is unloaded.
insmod /system/lib/modules/pronto/pronto_wlan.ko con_mode=4   # 4 = MONITOR
ifconfig wlan0 up
iwpriv wlan0 MonitorModeConf <ch> 20 0 111 0 0 0 0 0 0
iwpriv wlan0 monitor 1
tcpdump -i wlan0 -e            # radiotap, /sys/class/net/wlan0/type = 803
```

`MonitorModeConf` args: `ch, bw_MHz(20/40/80), crcCheckOnly(0/1),
type/subtype(ones=mgmt, tens=ctrl, hundreds=data; 111=all), to803(0=radiotap)`.
Channel hopping = re-issue `MonitorModeConf <ch> ...` while state is START
(each call retunes the firmware in ~10 ms). Implemented in `kaliapp/phone/wifimon`.

**Restore = reboot only.** `rmmod wlan` crashes the WCNSS subsystem.

## 2. Packet injection — NOT possible on the internal chip

Proven three independent ways: Prima is a **full-MAC** driver (the 802.11 MAC is
in closed firmware); the monitor netdev drops TX ("Packet Rcvd at Monitor
interface, Dropping the packet"); and there is no HAL/WMI inject path. Rebuilding
the driver cannot add injection because the capability must exist in firmware.
Injection requires an **external USB adapter** (the kernel ships ath9k_htc,
rtl8187, rtl8xxxu, mt7601u, rt2800usb as modules).

## 3. Access Point — WORKS natively

`iw phy` reports supported interface modes **AP, managed, IBSS, P2P**, with
combinations `#{managed}<=3, #{IBSS,AP}<=1, total<=3, #channels<=2`. So a
dedicated `ap0` vif can run **hostapd** (WPA2/open/captive-portal) while the
station stays connected. Verified: `ap0 type AP`, hostapd + dnsmasq serving,
`iptables-legacy` MASQUERADE for internet sharing. Implemented in
`kaliapp/phone/apctl`. (Android's kernel uses legacy xtables, not nft.)

## 4. Mainline `wcn36xx` driver (for injection) — NO-GO

- `wcn36xx.ko` **compiles cleanly** against this kernel (vermagic matches,
  depends only on `mac80211`). But it is a `platform_driver` needing a `wcn36xx`
  platform device created by the mainline wcnss remoteproc + SMD stack.
- That stack requires **mainline `QCOM_SMEM`/`QCOM_SMD`**, which **conflicts
  irreconcilably** with the vendor `MSM_SMEM`/`MSM_SMD`/`GLINK`/`IPC_ROUTER`
  that this kernel is built on and that the **modem, RPM and ADSP** depend on.
- Switching would mean mainlining the whole SoC IPC layer (breaking telephony)
  and KaiOS would not run on it. Conclusion: not worth it; use a USB adapter.
