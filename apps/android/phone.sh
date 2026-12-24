#!/usr/bin/env bash
# The app on an Android phone, looked at: the very file inrp2p.com hands out goes over the one before it and opens, its
# own screens are photographed on a usual phone, on a small one and with large type, and the widget at every size. It
# fails when the app does not install over the last one or crashes; how it looks is for the person reading the pictures.
#
#   phone.sh <picture folder> [the file handed out before]
#
# It wants one Android with Google's services and a root shell (an emulator's `google_apis` image) and the debug build,
# which has the widget's wall (`WidgetWall`). `.github/workflows/android.yml` runs it on every change of the app.
set -euo pipefail
cd "$(dirname "$0")"

pictures=$1
before=${2:-}
app=com.inrp2p.app
handed_out=../web/public/download/inrp2p.apk
mkdir -p "$pictures"

# Nothing the phone is asked may take longer than this: a stuck one would hold the check until its time is out.
adb() { timeout "${within:-60}" adb "$@"; }
# What the phone wrote down stays beside the pictures, however this ends.
trap 'code=$?; adb logcat -d > "$pictures/logcat.txt" 2> /dev/null || true; exit $code' EXIT

front() { adb shell dumpsys window | sed -n 's/.*mCurrentFocus=Window{[^ ]* [^ ]* \(.*\)}.*/\1/p' | tail -n 1; }
# Whether the window in front is this one, waited for: a phone drawn without a graphics card takes seconds over a screen.
until_front() { # part of its name, or of another that will do
  local i
  for i in $(seq 40); do
    case "$(front)" in *"$1"* | *"${2:-$1}"*) return ;; esac
    sleep 1
  done
  echo "::error::$1 never came to the front: $(front)"
  exit 1
}
picture() { # name, seconds to let it settle
  sleep "${2:-3}"
  adb exec-out screencap -p > "$pictures/$1.png"
  echo "$1: $(front)"
}
home() { adb shell input keyevent KEYCODE_HOME; until_front launcher; }
alive() {
  if adb logcat -d -b crash | grep -A14 "Process: $app"; then
    echo "::error::The app crashed: $1"
    exit 1
  fi
  if adb logcat -d | grep -A4 "ANR in $app"; then
    echo "::error::The app stopped answering: $1"
    exit 1
  fi
}
sms() {
  adb shell "am start -a android.intent.action.VIEW -d 'inrp2p://sms-check?ref=IX-261224-0002&amount=816000.00&back=/trades/IX-261224-0002&nonce=look' $app" > /dev/null
}
call() {
  local until=$(( ($(adb shell date +%s) + 45) * 1000 ))
  adb shell "am start -n $app/.IncomingCallActivity --es $app.extra.CALL_TITLE 'Someone took your price' --es $app.extra.CALL_TEXT '5,000 USDT for ₹5,10,200. Accept by 14:45 IST.' --el $app.extra.CALL_UNTIL $until" > /dev/null
}
both() { # name: the two screens the app draws itself
  sms; until_front SmsCheckActivity; picture "$1-sms" 10; alive "$1, bank SMS"
  call; until_front IncomingCallActivity; picture "$1-call" 8; alive "$1, call"
  home
  adb shell am force-stop "$app"
}

adb wait-for-device
adb root > /dev/null; sleep 3; adb wait-for-device
for scale in window_animation_scale transition_animation_scale animator_duration_scale; do adb shell settings put global "$scale" 0; done
# A slow phone's "isn't responding" would lie over the picture; a crash is read from the log.
adb shell settings put global hide_error_dialogs 1
adb shell svc power stayon true
adb shell wm dismiss-keyguard
# Chrome on a new phone greets first; here it goes straight to the page, as on a phone in use.
adb shell "echo 'chrome --disable-fre --no-first-run --no-default-browser-check' > /data/local/tmp/chrome-command-line"
adb shell am set-debug-app --persistent com.android.chrome
adb logcat -b crash -c
# Just switched on it is busy with itself, and its network comes last.
for i in $(seq 45); do [ "$(adb shell cut -d. -f1 /proc/loadavg)" -lt 4 ] && break; sleep 2; done
for i in $(seq 30); do adb shell ping -c 1 -W 1 app.inrp2p.com 2>&1 | grep -q '^PING' && break; sleep 2; done
echo "busy: $(adb shell cat /proc/loadavg)"
# The older phone's is from 2018 and cannot be renewed here: how the site looks in it says nothing about a phone in use.
echo "Chrome: $(adb shell dumpsys package com.android.chrome | sed -n 's/^ *versionName=//p' | head -n 1)"

# 1. Over the app people have, with its data: the same key, a version no older.
if [ -n "$before" ]; then
  within=240 adb install "$before"
  within=240 adb install -r "$handed_out"
else
  within=240 adb install "$handed_out"
fi
adb shell dumpsys package "$app" | sed -n 's/^ *\(versionCode=[0-9]*\).*/\1/p'
adb shell pm grant "$app" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true # asked for since Android 13

# 2. From the icon: the launch picture, then the site. An old Chrome takes no picture over and opens at once.
adb shell am start -n "$app/.LauncherActivity" > /dev/null
until_front "$app/" chrome; picture open-1 1
until_front chrome; picture open-2 1
picture open-3 25
alive 'opening'
home

# 3. The screens it draws itself.
both usual
adb shell settings put system font_scale 1.3
both large-type
adb shell settings put system font_scale 1.0
adb shell wm size 720x1280; adb shell wm density 320
both small-phone
adb shell wm size reset; adb shell wm density reset

# 4. The widget, as a launcher holds it.
adb uninstall "$app" > /dev/null
within=240 adb install app/build/outputs/apk/debug/app-debug.apk
adb shell appwidget grantbind --package "$app" --user 0
adb shell am start -n "$app/.WidgetWall" > /dev/null
until_front WidgetWall; picture widget-1 12
adb shell input swipe 500 1700 500 500 400
picture widget-2 2
alive 'the widget'
echo 'It installs over the last one, opens, and nothing crashed. The pictures are for a person to look at.'
