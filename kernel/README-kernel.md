# نواة Nokia 6300 4G المخصّصة — مصدر البناء

نواة مخصّصة مبنية لهاتف Nokia 6300 4G (TA-1287، الاسم الرمزي *leo*، شريحة Qualcomm MSM8909، معمارية armv7l 32-بت، Android 6.0.1 / API 23).

الإصدار المبني: **`4.9.240-perf-g4f9e270fd77f`** (تؤكّده `uname -a` على الهاتف: `#2 SMP PREEMPT`).

---

## 1) المصدر الأساسي (الشجرة الكاملة)

النواة ليست مكتوبة من الصفر — هي شجرة مصدر Linux 4.9.240 الرسمية من HMD/Nokia، مع تعديلات في الإعداد (`.config`) فقط (لا تعديل على كود المصدر نفسه). لاستنساخ المصدر الكامل **كما هو**:

```bash
git clone https://github.com/HMD-Nokia-OSS-Kernels/android_kernel_hmd_nokia.git kernel
cd kernel
# القاعدة المستخدمة بالضبط:
git checkout e79a406d     # "Base release import: Nokia_6300_4G_20.00.17.01_OSS"
```

- **المستودع**: `https://github.com/HMD-Nokia-OSS-Kernels/android_kernel_hmd_nokia.git`
- **الـcommit الأساسي**: `e79a406d` — *Base release import: Nokia_6300_4G_20.00.17.01_OSS*
- الشجرة الكاملة (~1.1GB مع git) موجودة محلياً في WSL على: `/home/mustapha89/nokia/kernel`

> الملفات في هذه الحزمة هي **كل ما يلزم لإعادة إنتاج النواة بالضبط**: استنسخ القاعدة أعلاه، ثم طبّق الإعداد والسكربتات أدناه.

---

## 2) سلسلة الأدوات (Toolchain)

- **arm-eabi-4.8** (GCC 4.8، كروس-كومبايلر لـ ARM)
- موجود محلياً: `/home/mustapha89/nokia/arm-eabi-4.8/`
- يمكن جلبه من Android prebuilt: `prebuilts/gcc/linux-x86/arm/arm-eabi-4.8`
- متغيّرات البناء:
  ```bash
  export ARCH=arm
  export CROSS_COMPILE=~/nokia/arm-eabi-4.8/bin/arm-eabi-
  ```

---

## 3) ملفات الإعداد (في هذه الحزمة)

| الملف | الوصف |
|---|---|
| `stock-base.config` | إعداد النواة الأصلي للهاتف (مُستخرَج من `/proc/config.gz`). نقطة البداية. |
| `kernel-final.config` | الإعداد النهائي للنواة المبنية (الطور 3) — كل الميزات مُفعّلة. |
| `build2.sh` | سكربت الطور 2 (Layer-2: الجسر/ebtables/tc). |
| `build3.sh` | سكربت الطور 3 (USB host + كل مُشغّلات WiFi) — **هذا هو النهائي المُستخدَم**. |
| `build.log`, `build2.log`, `build3.log`, `build3b.log` | سجلّات البناء الكاملة. |

---

## 4) ماذا أُضيف (أطوار البناء)

كل التعديلات عبر `scripts/config` على `.config` فقط — بدون تعديل الكود.

**الطور 1** (في `build.log`): تجاوز TTL/HL لمشاركة الإنترنت:
`NETFILTER_XT_TARGET_HL`, `IP_NF_TARGET_TTL`, `IP6_NF_TARGET_HL`.

**الطور 2** (`build2.sh`): طبقة 2 والجسر: `MACVLAN`, `VETH`, `BRIDGE_NETFILTER`, عائلة `BRIDGE_EBT_*` كاملة، `NET_ACT_*`, `NET_SCH_FQ_CODEL/TBF`.

**الطور 3** (`build3.sh`، النهائي): يضيف فوق الطور 2:
- **USB host**: `SCSI`, `BLK_DEV_SD`, `USB_STORAGE` (ذاكرة USB)، و`USB_USBNET` + `AX8817X`/`AX88179`/`CDCETHER`/`CDC_NCM`/`RTL8152`/`RNDIS_HOST` (إيثرنت USB).
- **مُشغّلات WiFi USB** (كلها وحدات `=m` لتوفير الذاكرة): `ATH9K_HTC`, `CARL9170`, `ATH6KL_USB`, `AR5523`, عائلة `RT2X00`/`RT2800USB`, `RTL8187`, `RTL8192CU`, `RTL8XXXU`, `MT7601U`, `ZD1211RW`, `P54_USB`, `AT76C50X_USB`, `BRCMFMAC`, `MWIFIEX`, `LIBERTAS_USB`, `RSI_91X`, `R8188EU`, `R8712U`, وغيرها.

### ⚠️ قيد حرج (ABI)
يجب إبقاء هذه **مُعطَّلة** وإلا تنكسر الواجهة الثنائية (ABI) التي بُني عليها مُشغّل WiFi الداخلي المغلق `pronto_wlan.ko` فيتوقف WiFi الهاتف:
```
# CONFIG_CFG80211_WEXT is not set
# CONFIG_MAC80211_MESH is not set
# CONFIG_VLAN_8021Q is not set
```
السكربت يتحقّق من ذلك ويفشل البناء لو فُعّل أحدها.

> لهذا **لا يمكن تفعيل monitor mode على الشريحة الداخلية**: مُشغّلها `pronto_wlan.ko` مغلق المصدر ولا يدعمه، ولا يمكن استبداله بـmac80211 دون كسر الـABI.

---

## 5) إعادة البناء

```bash
cd ~/nokia
export ARCH=arm CROSS_COMPILE=$HOME/nokia/arm-eabi-4.8/bin/arm-eabi-
HC="-Wall -O2 -fomit-frame-pointer -std=gnu89 -Wno-error"
MK="make -C kernel O=$HOME/nokia/out3 LOCALVERSION= CC=${CROSS_COMPILE}gcc HOSTCFLAGS=$(printf %q "$HC")"
mkdir -p out3
cp stock-base.config out3/.config      # أو phone_kconfig.txt
# ... طبّق خيارات build3.sh عبر scripts/config ...
eval $MK olddefconfig
eval $MK -j$(nproc) zImage modules
# الناتج: out3/arch/arm/boot/zImage + الوحدات *.ko
```
(استخدم `build3.sh` مباشرةً — يحتوي كل خطوات `scripts/config`.)

---

## 6) النواتج المبنية (جاهزة)

موجودة في `Nokia6300-backup/build3/`:
- `zImage` — النواة المضغوطة المبنية.
- `wifi-modules/*.ko` — كل مُشغّلات WiFi/USB المبنية (تُدفع إلى `/system/lib/modules` وتُحمّل بـ`insmod`).
- `Module.symvers`, `dtbs-patched/` (شجرة الأجهزة المعدّلة لوضع USB host)، `test-otg.img` (boot image للاختبار).
- `Nokia6300-backup/boot.img` / `recovery.img` — نسخ احتياطية أصلية.

الفلاش يتم بإعادة تجميع `boot.img` (استبدال zImage داخله) عبر fastboot — **بموافقتك على كل كتابة** كما في بقية العمل.
