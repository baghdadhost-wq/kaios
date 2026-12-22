'use strict';
// Kali front-end. No network at all: it talks to a resident root worker only through
// system properties (sys.kctl.*) via navigator.engmodeExtension, exactly like the USB Host
// and Tuner apps. The worker runs each command inside the Kali chroot and streams its
// output back in base64 batches; this app reassembles and shows it live.
(function () {
  var EXT = navigator.engmodeExtension;
  var K = 'sys.kctl.';
  var $ = function (i) { return document.getElementById(i); };
  var stack = [], seq = Date.now() % 1000000, hbv = 0, hbTimer = 0;

  // ---- property bridge ----
  function sp(k, v) { try { EXT.setPropertyValue(K + k, v == null ? '' : String(v)); } catch (e) {} }
  function gp(k) { try { return String(EXT.getPropertyValue(K + k) || ''); } catch (e) { return ''; } }
  function b64enc(s) { return btoa(unescape(encodeURIComponent(s))); }
  function b64dec(b) { try { return atob(b); } catch (e) { return ''; } }
  function utf8(bin) { try { return decodeURIComponent(escape(bin)); } catch (e) { return bin; } }

  function heartbeat() { sp('hb', ++hbv); }
  function startWorker() {
    try {
      EXT.setPropertyValue('sys.usbctl.cmd', (Date.now() % 1e8) + ':kali');
      EXT.setPropertyValue('ctl.start', 'bgservice');
    } catch (e) {}
  }
  // set req with a fresh seq, wait for the worker's ack, then cb(err)
  function request(verb, arg, cb) {
    var s = ++seq;
    sp('req', s + ':' + verb + ':' + (arg == null ? '0' : arg));
    var t = 0;
    (function p() {
      if (gp('ack') === String(s)) return cb && cb();
      if (++t > 300) return cb && cb('timeout');      // ~9s
      setTimeout(p, 30);
    })();
  }
  function stopJob() { sp('kill', ++seq); }   // dedicated channel, never races with reads
  function sendRun(cmd, cb) {
    var b = b64enc(cmd), n = 0;
    for (var i = 0; i < b.length; i += 88) { sp('c' + n, b.slice(i, i + 88)); n++; }
    request('run', n, cb);
  }

  // ---- command presets ----
  function esc(s) { return "'" + String(s).replace(/'/g, "'\\''") + "'"; }
  var CATS = [
    { t: 'شبكة', items: [
      { n: 'nmap سريع (منافذ شائعة)', f: [['target', 'الهدف: IP أو دومين']], c: function (v) { return 'nmap -T4 -F --stats-every 5s ' + esc(v.target); } },
      { n: 'nmap مع كشف الخدمات', f: [['target', 'الهدف']], c: function (v) { return 'nmap -sV --top-ports 100 --stats-every 5s ' + esc(v.target); } },
      { n: 'من يعمل على الشبكة', f: [['net', 'النطاق مثل 192.168.1.0/24']], c: function (v) { return 'nmap -sn ' + esc(v.net); } },
      { n: 'arp-scan للشبكة المحلية', f: [], c: function () { return 'lan scan'; } },
      { n: 'اكتشاف حي (netdiscover)', f: [], c: function () { return 'lan disc'; } },
      { n: 'التقاط حزم حي (tcpdump)', f: [], c: function () { return 'lan sniff'; } },
      { n: 'MITM + تنصّت (bettercap)', f: [['target', 'جهاز هدف IP (فارغ=الكل)', '']], c: function (v) { return v.target ? 'lan mitm ' + esc(v.target) : 'lan mitm'; } },
      { n: 'MITM (ettercap)', f: [], c: function () { return 'ettercap -T -i wlan0 -M arp:remote /// ///'; } },
      { n: 'التقاط تجزئات LLMNR/NBT (responder)', f: [], c: function () { return 'lan hashes'; } },
      { n: 'انتحال DNS (dnsspoof)', f: [], c: function () { return 'lan dns'; } },
      { n: 'بحث نصّي في الحزم (ngrep)', f: [['pat', 'نص/نمط (فارغ=الكل)', '']], c: function (v) { return v.pat ? 'lan ngrep ' + esc(v.pat) : 'lan ngrep'; } },
      { n: 'استخراج الصور (driftnet)', f: [], c: function () { return 'lan images'; } },
      { n: 'إسقاط HTTPS→HTTP (sslstrip)', f: [], c: function () { return 'lan sslstrip'; } },
      { n: 'تتبّع المسار', f: [['target', 'الهدف']], c: function (v) { return 'traceroute -m 20 ' + esc(v.target); } }
    ] },
    { t: 'Hotspot/AP', items: [
      { n: '— نقطة وصول على الشريحة الداخلية —', note: 'الرقاقة تدعم AP عبر nl80211 على واجهة مخصّصة ap0 (192.168.50.1) مع بقاء اتصالك قائماً. hostapd+dnsmasq. اضغط «إيقاف» أو شغّل «إيقاف AP» للتنظيف الكامل. الأدوات بالأسفل تعمل على ap0 ضد الأجهزة المتصلة.' },
      { n: 'نقطة وصول WPA2 (مشاركة إنترنت)', f: [['ssid', 'الاسم', 'MyAP'], ['pass', 'كلمة المرور (8+)', '12345678'], ['ch', 'القناة', '6']], c: function (v) { return 'apctl ap ' + esc(v.ssid) + ' ' + esc(v.pass) + ' ' + esc(v.ch); } },
      { n: 'نقطة وصول مفتوحة', f: [['ssid', 'الاسم', 'FreeWiFi'], ['ch', 'القناة', '6']], c: function (v) { return 'apctl openap ' + esc(v.ssid) + ' ' + esc(v.ch); } },
      { n: 'بوّابة أسر (كل DNS→الهاتف)', f: [['ssid', 'الاسم', 'FreeWiFi'], ['ch', 'القناة', '6']], c: function (v) { return 'apctl portal ' + esc(v.ssid) + ' ' + esc(v.ch); } },
      { n: 'الأجهزة المتصلة', f: [], c: function () { return 'apctl clients'; } },
      { n: 'التقاط حركة العملاء (حي)', f: [], c: function () { return 'tcpdump -i ap0 -n -e -l'; } },
      { n: 'التقاط العملاء إلى ملف', f: [['name', 'الاسم', 'apcap']], c: function (v) { return 'tcpdump -i ap0 -w /sdcard/' + esc(v.name) + '.pcap'; } },
      { n: 'إيقاف AP (تنظيف كامل)', f: [], c: function () { return 'apctl stop'; } }
    ] },
    { t: 'ويب', items: [
      { n: 'whatweb (معلومات الموقع)', f: [['url', 'الرابط']], c: function (v) { return 'whatweb ' + esc(v.url); } },
      { n: 'nikto (فحص ثغرات)', f: [['url', 'الرابط']], c: function (v) { return 'nikto -h ' + esc(v.url); } },
      { n: 'sslscan (فحص TLS)', f: [['host', 'المضيف:443']], c: function (v) { return 'sslscan ' + esc(v.host); } },
      { n: 'مجلدات (gobuster)', f: [['url', 'الرابط'], ['wl', 'ملف الكلمات', '/usr/share/wordlists/dirb/common.txt']], c: function (v) { return 'gobuster dir -u ' + esc(v.url) + ' -w ' + esc(v.wl) + ' -q'; } }
    ] },
    { t: 'DNS', items: [
      { n: 'whois', f: [['d', 'الدومين']], c: function (v) { return 'whois ' + esc(v.d); } },
      { n: 'dig', f: [['d', 'الدومين']], c: function (v) { return 'dig ' + esc(v.d) + ' ANY +noall +answer'; } },
      { n: 'dnsrecon', f: [['d', 'الدومين']], c: function (v) { return 'dnsrecon -d ' + esc(v.d); } },
      { n: 'خادم DNS مزيّف (dnschef)', f: [['ip', 'IP المزيّف (فارغ=الهاتف)', '']], c: function (v) { return v.ip ? 'lan dnschef ' + esc(v.ip) : 'lan dnschef'; } }
    ] },
    { t: 'كلمات المرور', items: [
      { n: 'hydra SSH', f: [['host', 'المضيف'], ['user', 'المستخدم'], ['wl', 'ملف كلمات', '/usr/share/wordlists/rockyou.txt']], c: function (v) { return 'hydra -l ' + esc(v.user) + ' -P ' + esc(v.wl) + ' -t4 ssh://' + v.host; } },
      { n: 'توليد قائمة (crunch)', f: [['min', 'أقل طول', '4'], ['max', 'أكبر طول', '4'], ['set', 'الأحرف', '0123456789']], c: function (v) { return 'crunch ' + (+v.min) + ' ' + (+v.max) + ' ' + esc(v.set) + ' | head -200'; } }
    ] },
    { t: 'WiFi', items: [
      { n: '— الشريحة الداخلية (wlan0): مسح فقط —', note: 'الشريحة الداخلية تدعم المسح وكسر كلمات المرور دون اتصال فقط (لا monitor/حقن — قيد مُشغّل Qualcomm Prima). أوامر «محوّل» تحتاج محوّل USB خارجي عبر USB Host. النواة تدعم ath9k_htc و rtl8187 و rtl8xxxu و mt7601u.' },
      { n: 'مسح الشبكات (الداخلية)', f: [], c: function () { return 'wifiscan wlan0'; } },
      { n: 'مسح خام (iw scan)', f: [], c: function () { return 'iw dev wlan0 scan | grep -E "SSID|signal:|freq:|RSN:|WPA:"'; } },
      { n: '— monitor داخلي (wlan0): التقاط 802.11 (استقبال فقط) —', note: 'يلتقط إطارات 802.11 خام عبر الشريحة الداخلية (con_mode=4). شرط أساسي: أوقف WiFi من إعدادات الهاتف أولاً (يُفرّغ المُشغّل)، ثم «تفعيل monitor». استقبال فقط — لا حقن (لا deauth). الاستعادة بـ«إعادة التشغيل» فقط.' },
      { n: 'تفعيل monitor (اختر القناة)', f: [['ch', 'القناة', '6']], c: function (v) { return 'wifimon on ' + esc(v.ch); } },
      { n: 'التقاط حي (beacons/إطارات)', f: [], c: function () { return 'wifimon cap'; } },
      { n: 'التقاط إلى ملف pcap', f: [['name', 'اسم الملف', 'capture']], c: function (v) { return 'wifimon capfile ' + esc(v.name); } },
      { n: 'قفز القنوات: التقاط حي', f: [['dwell', 'المكوث بالثواني', '0.3']], c: function (v) { return 'wifimon hopcap _ ' + esc(v.dwell); } },
      { n: 'قفز القنوات: إلى ملف pcap', f: [['name', 'اسم الملف', 'sweep'], ['dwell', 'المكوث بالثواني', '0.3']], c: function (v) { return 'wifimon hopfile ' + esc(v.name) + ' ' + esc(v.dwell); } },
      { n: 'حالة monitor', f: [], c: function () { return 'wifimon status'; } },
      { n: 'استعادة (إعادة تشغيل الهاتف)', f: [], c: function () { return 'wifimon restore'; } },
      { n: '— كسر/معالجة دون اتصال (تعمل على الداخلية) —', note: 'هذه لا تحتاج WiFi: تعمل على ملف capture مُلتقَط مسبقاً. ملفات monitor محفوظة في /sdcard/<الاسم>.pcap.' },
      { n: 'كسر handshake (aircrack-ng)', f: [['cap', 'ملف ‎.cap/.pcap'], ['wl', 'ملف كلمات', '/usr/share/wordlists/rockyou.txt']], c: function (v) { return 'aircrack-ng -w ' + esc(v.wl) + ' ' + esc(v.cap); } },
      { n: 'كسر WPA (hashcat 22000)', f: [['f', 'ملف ‎.hc22000'], ['wl', 'ملف كلمات', '/usr/share/wordlists/rockyou.txt']], c: function (v) { return 'hashcat -m 22000 ' + esc(v.f) + ' ' + esc(v.wl) + ' --potfile-disable'; } },
      { n: 'تنظيف capture (wpaclean)', f: [['out', 'ملف الخرج out.cap'], ['in', 'ملف الدخل in.cap']], c: function (v) { return 'wpaclean ' + esc(v.out) + ' ' + esc(v['in']); } },
      { n: 'فكّ تشفير capture (airdecap-ng)', f: [['cap', 'ملف ‎.cap'], ['essid', 'اسم الشبكة'], ['pass', 'كلمة المرور']], c: function (v) { return 'airdecap-ng -e ' + esc(v.essid) + ' -p ' + esc(v.pass) + ' ' + esc(v.cap); } },
      { n: '— محوّل USB خارجي (wlan1): مراقبة/هجوم —', note: 'وصّل المحوّل عبر USB Host أولاً، فعّل monitor mode، ثم استخدم بقية الأوامر. استخدم زر «إيقاف» لوقف الأوامر المستمرة.' },
      { n: 'محوّل: الواجهات (airmon-ng)', f: [], c: function () { return 'airmon-ng'; } },
      { n: 'محوّل: تفعيل monitor', f: [['if', 'الواجهة', 'wlan1']], c: function (v) { return 'airmon-ng start ' + esc(v.if); } },
      { n: 'محوّل: مسح airodump', f: [['if', 'واجهة monitor', 'wlan1mon']], c: function (v) { return 'timeout 30 airodump-ng ' + esc(v.if); } },
      { n: 'محوّل: التقاط handshake', f: [['if', 'واجهة monitor', 'wlan1mon'], ['ch', 'القناة'], ['bssid', 'BSSID'], ['out', 'اسم ملف الخرج', '/root/cap']], c: function (v) { return 'timeout 180 airodump-ng -c ' + esc(v.ch) + ' --bssid ' + esc(v.bssid) + ' -w ' + esc(v.out) + ' ' + esc(v.if); } },
      { n: 'محوّل: deauth (aireplay-ng)', f: [['if', 'واجهة monitor', 'wlan1mon'], ['bssid', 'BSSID الشبكة'], ['count', 'العدد (0=مستمر)', '10'], ['client', 'جهاز محدد (اختياري)', '']], c: function (v) { return 'aireplay-ng -0 ' + esc(v.count) + ' -a ' + esc(v.bssid) + (v.client ? ' -c ' + esc(v.client) : '') + ' ' + esc(v.if); } },
      { n: 'محوّل: deauth إغراق (mdk4)', f: [['if', 'واجهة monitor', 'wlan1mon'], ['ch', 'القناة']], c: function (v) { return 'mdk4 ' + esc(v.if) + ' d -c ' + esc(v.ch); } },
      { n: 'محوّل: beacon flood (mdk4)', f: [['if', 'واجهة monitor', 'wlan1mon']], c: function (v) { return 'mdk4 ' + esc(v.if) + ' b'; } },
      { n: 'محوّل: التقاط تلقائي (besside-ng)', f: [['if', 'واجهة monitor', 'wlan1mon']], c: function (v) { return 'besside-ng ' + esc(v.if); } },
      { n: 'محوّل: WPS (reaver)', f: [['if', 'واجهة monitor', 'wlan1mon'], ['bssid', 'BSSID'], ['ch', 'القناة']], c: function (v) { return 'reaver -i ' + esc(v.if) + ' -b ' + esc(v.bssid) + ' -c ' + esc(v.ch) + ' -vv'; } },
      { n: 'محوّل: WPS (bully)', f: [['if', 'واجهة monitor', 'wlan1mon'], ['bssid', 'BSSID'], ['ch', 'القناة']], c: function (v) { return 'bully ' + esc(v.if) + ' -b ' + esc(v.bssid) + ' -c ' + esc(v.ch); } }
    ] },
    { t: 'ملفات', items: [
      { n: 'exiftool', f: [['file', 'مسار الملف']], c: function (v) { return 'exiftool ' + esc(v.file); } },
      { n: 'binwalk', f: [['file', 'مسار الملف']], c: function (v) { return 'binwalk ' + esc(v.file); } }
    ] },
    { t: 'النظام', items: [
      { n: 'المساحة', f: [], c: function () { return 'df -h /'; } },
      { n: 'فحص الأدوات المثبّتة', f: [], c: function () { return 'for t in nmap masscan nikto whatweb sqlmap gobuster ffuf hydra john hashcat aircrack-ng bettercap tshark dnsrecon wpscan reaver; do printf "%-14s" $t; command -v $t >/dev/null && echo ok || echo -; done'; } },
      { n: 'تحديث القوائم (apt update)', f: [], c: function () { return 'apt-get update'; } }
    ] }
  ];

  function menuMain() {
    var it = CATS.map(function (c) { return { label: c.t, go: function () { push(menuCat(c)); } }; });
    it.push({ label: '>_ سطر الأوامر', go: function () { push(term()); } });
    return { title: 'Kali', items: it, sel: 0 };
  }
  function menuCat(c) {
    return { title: c.t, items: c.items.map(function (tool) {
      return { label: tool.n, go: function () {
        if (tool.note) push({ title: tool.n, note: tool.note, items: [], sel: 0 });
        else if (!tool.f || !tool.f.length) run(tool.c({}));
        else push(form(tool));
      } };
    }), sel: 0 };
  }
  function form(tool) {
    var vals = {}; tool.f.forEach(function (f) { vals[f[0]] = f[2] || ''; });
    return { title: tool.n, form: tool.f, vals: vals, fi: 0, sel: 0, items: [], tool: tool };
  }
  // persistent terminal: keeps its output and a command history across commands
  function term() { return { title: 'سطر الأوامر', isTerm: true, out: '', bin: '', off: 0, alive: 0, hist: [], hidx: 0, items: [], sel: 0 }; }
  function runTerm(scr, cmd) {
    scr.hist.push(cmd); scr.hidx = scr.hist.length;
    scr.bin += (scr.bin ? '\n' : '');            // visual gap between commands
    scr.alive = 1; draw();
    sendRun(cmd, function (err) {
      if (err) { scr.bin += '\n[تعذّر تشغيل الأمر]\n'; scr.out = utf8(scr.bin); scr.alive = 0; draw(); return; }
      pump(scr);
    });
  }

  function top() { return stack[stack.length - 1]; }
  function push(s) { stack.push(s); draw(); }
  function pop() {
    var s = top();
    if (s && s.out !== undefined && s.alive) stopJob();   // kill the running tool
    stack.pop();
    if (!stack.length) { try { window.close(); } catch (e) {} } else draw();
  }

  // ---- run a command and stream its output ----
  function run(cmd) {
    var scr = { title: 'تنفيذ', out: '', bin: '', off: 0, alive: 1, cmd: cmd };
    push(scr);
    sendRun(cmd, function (err) {
      if (err) { scr.out = 'تعذّر تشغيل الأمر (لا استجابة من المنفّذ).'; scr.alive = 0; draw(); return; }
      pump(scr);
    });
  }
  function pump(scr) {
    if (top() !== scr) return;
    request('read', scr.off, function (err) {
      if (top() !== scr) return;
      if (err) { setTimeout(function () { pump(scr); }, 600); return; }
      var raw = parseInt(gp('olen'), 10) || 0, done = gp('done') === '1', oc = parseInt(gp('ocnt'), 10) || 0;
      if (raw > 0) {
        var enc = '', i; for (i = 0; i < oc; i++) enc += gp('o' + i);
        scr.bin += b64dec(enc); scr.off += raw;
        if (scr.bin.length > 200000) scr.bin = scr.bin.slice(-200000);   // keep tail, bound memory
        scr.out = utf8(scr.bin);
        draw();
      }
      if (done) { scr.alive = 0; draw(); return; }
      setTimeout(function () { pump(scr); }, raw > 0 ? 250 : 600);
    });
  }

  // ---- rendering ----
  function draw() {
    var s = top(), B = $('body'), I = $('inp');
    B.textContent = ''; B.className = '';
    $('head').textContent = s.title;
    I.hidden = true;
    if (s.isTerm) {                     // persistent terminal: input on top, output below
      B.className = 'withinp';
      var tp = document.createElement('pre'); tp.id = 'out';
      tp.textContent = s.out || 'طرفية كالي — اكتب أمراً ثم اضغط إدخال.\nالأسهم أعلى/أسفل: استرجاع الأوامر السابقة.';
      B.appendChild(tp); B.scrollTop = B.scrollHeight;
      I.hidden = false; I.placeholder = 'أمر، مثل: nmap -F 127.0.0.1'; I.disabled = !!s.alive;
      if (!s.alive) I.focus();
      $('kl').textContent = 'رجوع'; $('kc').textContent = s.alive ? '' : 'تنفيذ'; $('kr').textContent = s.alive ? 'إيقاف' : '';
      return;
    }
    if (s.out !== undefined) {
      var pre = document.createElement('pre'); pre.id = 'out';
      pre.textContent = s.out || (s.alive ? 'جارٍ التنفيذ ...' : '(لا مخرجات)');
      B.appendChild(pre);
      if (s.autoscroll !== false) B.scrollTop = B.scrollHeight;
      $('kl').textContent = 'رجوع'; $('kc').textContent = ''; $('kr').textContent = s.alive ? 'إيقاف' : '';
      return;
    }
    if (s.note) { var n = document.createElement('div'); n.className = 'note'; n.textContent = s.note; B.appendChild(n); }
    if (s.form) {
      B.className = 'withinp';
      s.form.forEach(function (f, i) {
        var d = document.createElement('div'); d.className = 'it' + (i === s.fi ? ' sel' : '');
        d.textContent = f[1] + ': ' + (s.vals[f[0]] || '—'); B.appendChild(d);
      });
      I.hidden = false; I.value = s.vals[s.form[s.fi][0]] || ''; I.placeholder = s.form[s.fi][1]; I.focus();
      $('kl').textContent = 'رجوع'; $('kc').textContent = 'تشغيل'; $('kr').textContent = 'التالي';
      return;
    }
    s.items.forEach(function (it, i) {
      var d = document.createElement('div'); d.className = 'it' + (i === s.sel ? ' sel' : '');
      d.textContent = it.label; B.appendChild(d);
      if (i === s.sel) d.scrollIntoView(false);
    });
    $('kl').textContent = stack.length > 1 ? 'رجوع' : 'خروج';
    $('kc').textContent = s.items.length ? 'اختيار' : ''; $('kr').textContent = '';
  }

  // ---- keys ----
  window.addEventListener('keydown', function (e) {
    var s = top(), k = e.key, I = $('inp');
    if (s.isTerm) {
      if (s.alive) {                         // a command is running
        if (k === 'SoftRight') { stopJob(); }
        else if (k === 'SoftLeft') { e.preventDefault(); pop(); }
        else if (k === 'ArrowDown') { $('body').scrollTop += 60; }
        else if (k === 'ArrowUp') { $('body').scrollTop -= 60; }
        return;
      }
      if (k === 'Enter') { e.preventDefault(); var cc = I.value.trim(); if (cc) { I.value = ''; runTerm(s, cc); } }
      else if (k === 'ArrowUp') { e.preventDefault(); if (s.hist.length) { s.hidx = Math.max(0, s.hidx - 1); I.value = s.hist[s.hidx] || ''; } }
      else if (k === 'ArrowDown') { e.preventDefault(); if (s.hist.length) { s.hidx = Math.min(s.hist.length, s.hidx + 1); I.value = s.hist[s.hidx] || ''; } }
      else if (k === 'SoftLeft') { e.preventDefault(); if (!I.value) pop(); }
      // printable keys and Backspace fall through to the native input (keypad/IME works normally)
      return;
    }
    if (s.out !== undefined) {
      if (k === 'SoftLeft' || k === 'Backspace') { e.preventDefault(); pop(); }
      else if (k === 'SoftRight') { if (s.alive) { stopJob(); } }
      else if (k === 'ArrowDown') { s.autoscroll = false; $('body').scrollTop += 60; }
      else if (k === 'ArrowUp') { s.autoscroll = false; $('body').scrollTop -= 60; }
      return;
    }
    if (s.form) {
      if (k === 'ArrowDown' || k === 'SoftRight') { e.preventDefault(); s.vals[s.form[s.fi][0]] = I.value; s.fi = (s.fi + 1) % s.form.length; draw(); }
      else if (k === 'ArrowUp') { e.preventDefault(); s.vals[s.form[s.fi][0]] = I.value; s.fi = (s.fi + s.form.length - 1) % s.form.length; draw(); }
      else if (k === 'Enter') { e.preventDefault(); s.vals[s.form[s.fi][0]] = I.value; run(s.tool.c(s.vals)); }
      else if (k === 'SoftLeft') { e.preventDefault(); pop(); }
      return;
    }
    if (k === 'ArrowDown') { e.preventDefault(); if (s.items.length) { s.sel = (s.sel + 1) % s.items.length; draw(); } }
    else if (k === 'ArrowUp') { e.preventDefault(); if (s.items.length) { s.sel = (s.sel + s.items.length - 1) % s.items.length; draw(); } }
    else if (k === 'Enter') { e.preventDefault(); var it = s.items[s.sel]; if (it && it.go) it.go(); }
    else if (k === 'SoftLeft' || k === 'Backspace') { e.preventDefault(); pop(); }
  });
  window.addEventListener('beforeunload', function () { clearInterval(hbTimer); });

  // ---- boot ----
  function fail(m) { clearInterval(hbTimer); stack = [{ title: 'Kali', note: m, items: [], sel: 0 }]; draw(); }
  function boot() {
    if (!EXT) { fail('هذا التطبيق يحتاج صلاحية النظام (engmode) وهي غير متاحة.'); return; }
    sp('ack', ''); sp('req', '');
    startWorker();
    heartbeat(); hbTimer = setInterval(heartbeat, 3000);
    var attempts = 0;
    (function ping() {
      var s = ++seq; sp('req', s + ':ping:0');
      var t = 0;
      (function w() {
        if (gp('ack') === String(s)) { stack = [menuMain()]; draw(); return; }
        if (++t > 40) {
          if (++attempts > 12) { fail('تعذّر تشغيل منفّذ كالي.\nتأكد أن بطاقة الذاكرة مُركّبة، ثم أعد فتح التطبيق.'); return; }
          startWorker(); return ping();
        }
        setTimeout(w, 40);
      })();
    })();
  }
  stack = [{ title: 'Kali', note: 'جارٍ تشغيل منفّذ كالي ...', items: [], sel: 0 }];
  draw(); boot();
})();
