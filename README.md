# kaios — Nokia 6300 4G (TA-1287 "leo") tooling

Custom tooling for a **Nokia 6300 4G** (codename `leo`, KaiOS, Qualcomm **MSM8909**,
WiFi **WCN36xx**/Prima, custom Linux kernel **4.9.240-perf**). Two parts:

1. **`kaliapp/`** — a certified KaiOS app ("Kali") that runs Linux security tools
   from the phone's keypad UI. It talks to a resident root worker **only through
   Android system properties** (`sys.kctl.*`) — no network, no sockets — and the
   worker runs each command inside a **Kali Linux chroot**, streaming output back
   in base64 batches that the app reassembles and shows live.
2. **`kernel/`** — build scripts, configs and notes for the custom 4.9.240 kernel
   (adds Layer-2/bridging/tc, USB-host storage + Ethernet, and USB-WiFi adapter
   drivers as modules, while preserving ABI for the stock binary `pronto_wlan.ko`).

## kaliapp layout

```
kaliapp/
  src/        app.js (UI + property bridge), index.tpl, style.css, manifest.webapp, icons/
  phone/      worker.sh      resident root worker (property protocol)
              server.sh, cgi-bin/run   optional localhost HTTP control path
              wifiscan       managed-mode scan (internal chip), decodes Arabic SSIDs
              wifimon        internal 802.11 monitor via Prima con_mode=4 (RX only)
              apctl          real AP (hostapd) on a dedicated ap0 vif (internal chip)
              lan            LAN recon + MITM (nmap/arp-scan/bettercap/responder/...)
  kali-start.sh / kali-stop.sh   mount/unmount the chroot (binds /dev,/proc,/sys,
                                 /sdcard and /system ro for the WLAN module)
  install.py  build the webapp zip and push it over the ADB debugger socket
  sim/hid_sim.py  virtual HID keyboard/mouse via /dev/uinput (for testing)
```

## Internal WiFi chip — what works

| Capability | Internal WCN36xx/Prima |
|---|---|
| Managed scan | ✅ `wifiscan` / `iw scan` |
| Monitor (RX capture) | ✅ `wifimon` — load `pronto_wlan.ko con_mode=4`; **reboot to restore** |
| Packet injection | ❌ full-MAC + closed firmware (needs external USB adapter) |
| Access Point (hostapd) | ✅ `apctl` — native `NL80211_IFTYPE_AP` on `ap0`, concurrent with the station |
| LAN recon / MITM | ✅ `lan` on the managed connection |

See [`docs/wifi-research.md`](docs/wifi-research.md) for the full investigation,
including why the mainline `wcn36xx` driver (for injection) is not feasible on
this vendor kernel.

## Notes

- The app's Google API keys (`keys.js`) are intentionally **not** in this repo.
- Commands pass through system properties readable by other processes on the
  phone — do not put real secrets in command arguments.
- These are offensive-security tools for the owner's **own** device and network.
