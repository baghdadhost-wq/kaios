#!/usr/bin/env python3
# Simulate a real HID keyboard/mouse by creating a virtual device through /dev/uinput.
# This is the SAME path a Bluetooth keyboard/mouse uses: uinput -> evdev -> Android
# InputReader -> B2G/Gecko. Run inside the Kali chroot (python3) as root.
import os, struct, time, fcntl, sys

UINPUT = '/dev/uinput'
EV_SYN, EV_KEY, EV_REL = 0x00, 0x01, 0x02
SYN_REPORT = 0
REL_X, REL_Y = 0x00, 0x01
BTN_LEFT = 0x110

def _IOW(nr, size):  # dir=1 (write), type='U'
    return (1 << 30) | (size << 16) | (ord('U') << 8) | nr
UI_SET_EVBIT  = _IOW(100, 4)
UI_SET_KEYBIT = _IOW(101, 4)
UI_SET_RELBIT = _IOW(103, 4)
UI_DEV_CREATE  = (ord('U') << 8) | 1          # _IO('U',1)
UI_DEV_DESTROY = (ord('U') << 8) | 2          # _IO('U',2)

# US keymap: char -> (keycode, shift?)
K = {'a':30,'b':48,'c':46,'d':32,'e':18,'f':33,'g':34,'h':35,'i':23,'j':36,
     'k':37,'l':38,'m':50,'n':49,'o':24,'p':25,'q':16,'r':19,'s':31,'t':20,
     'u':22,'v':47,'w':17,'x':45,'y':21,'z':44,
     '1':2,'2':3,'3':4,'4':5,'5':6,'6':7,'7':8,'8':9,'9':10,'0':11,
     ' ':57,'\n':28,'-':12,'=':13,'.':52,'/':53,';':39}
SHIFT = {'!':'1','@':'2','#':'3','$':'4','%':'5','^':'6','&':'7','*':'8','(':'9',')':'0',
         '_':'-','+':'=',':':';','?':'/','>':'.'}
KEY_LEFTSHIFT = 42

def emit(fd, etype, code, val):
    t = time.time(); sec = int(t); usec = int((t - sec) * 1000000)
    os.write(fd, struct.pack('llHHi', sec, usec, etype, code, val))
def syn(fd):
    emit(fd, EV_SYN, SYN_REPORT, 0)

def make_keyboard(fd):
    fcntl.ioctl(fd, UI_SET_EVBIT, EV_KEY)
    fcntl.ioctl(fd, UI_SET_EVBIT, EV_SYN)
    for kc in range(1, 128):
        fcntl.ioctl(fd, UI_SET_KEYBIT, kc)
    name = b'VirtHID Keyboard'
    # uinput_user_dev: name[80], input_id(bustype,vendor,product,version), ff_effects_max, abs arrays[256]
    dev = struct.pack('80sHHHHi', name, 0x03, 0x1234, 0x5678, 1, 0) + struct.pack('i'*256, *([0]*256))
    os.write(fd, dev)
    fcntl.ioctl(fd, UI_DEV_CREATE)

def make_mouse(fd):
    fcntl.ioctl(fd, UI_SET_EVBIT, EV_KEY)
    fcntl.ioctl(fd, UI_SET_EVBIT, EV_REL)
    fcntl.ioctl(fd, UI_SET_EVBIT, EV_SYN)
    fcntl.ioctl(fd, UI_SET_KEYBIT, BTN_LEFT)
    fcntl.ioctl(fd, UI_SET_RELBIT, REL_X)
    fcntl.ioctl(fd, UI_SET_RELBIT, REL_Y)
    name = b'VirtHID Mouse'
    dev = struct.pack('80sHHHHi', name, 0x03, 0x1234, 0x9abc, 1, 0) + struct.pack('i'*256, *([0]*256))
    os.write(fd, dev)
    fcntl.ioctl(fd, UI_DEV_CREATE)

def type_text(fd, text):
    for ch in text:
        sh = False
        if ch in SHIFT: ch = SHIFT[ch]; sh = True
        if ch.isupper(): ch = ch.lower(); sh = True
        kc = K.get(ch)
        if kc is None: continue
        if sh: emit(fd, EV_KEY, KEY_LEFTSHIFT, 1); syn(fd)
        emit(fd, EV_KEY, kc, 1); syn(fd)
        emit(fd, EV_KEY, kc, 0); syn(fd)
        if sh: emit(fd, EV_KEY, KEY_LEFTSHIFT, 0); syn(fd)
        time.sleep(0.03)

def move_mouse(fd, steps):
    for dx, dy in steps:
        emit(fd, EV_REL, REL_X, dx); emit(fd, EV_REL, REL_Y, dy); syn(fd)
        time.sleep(0.02)
def click(fd):
    emit(fd, EV_KEY, BTN_LEFT, 1); syn(fd); time.sleep(0.05)
    emit(fd, EV_KEY, BTN_LEFT, 0); syn(fd)

if __name__ == '__main__':
    mode = sys.argv[1] if len(sys.argv) > 1 else 'kbd'
    fd = os.open(UINPUT, os.O_WRONLY | os.O_NONBLOCK)
    if mode == 'kbd':
        make_keyboard(fd); time.sleep(1.5)       # let Android enumerate
        payload = sys.argv[2] if len(sys.argv) > 2 else 'echo hidtest\n'
        print('typing:', repr(payload)); type_text(fd, payload)
        time.sleep(0.5)
    elif mode == 'mouse':
        make_mouse(fd); time.sleep(1.5)
        move_mouse(fd, [(10, 6)] * 20)            # drift down-right
        click(fd)
        print('mouse moved + clicked')
    time.sleep(0.3)
    fcntl.ioctl(fd, UI_DEV_DESTROY); os.close(fd)
    print('done')
