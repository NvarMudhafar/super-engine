#!/bin/bash
# Screenshots of the iPhone app, taken in the iOS Simulator from the demo
# agency. Two sets:
#   - marketing (the default): English and Kurdish, light and dark, iPhone 16 Pro;
#   - SET=appstore: what App Store Connect needs, 1320 × 2868 (the 6.9-inch
#     size it requires), in English and Arabic, the store's listings for Iraq
#     (it has no Kurdish), into ../marketing/screenshots/appstore/<lang>/.
#
# Needs a Mac with Xcode, a Debug build of the app for the Simulator ($APP),
# and a Folio server running the marketing demo (scripts/marketing-demo.ts),
# whose output names the bookings to show. GitHub runs all of it:
# .github/workflows/folio-ios-screenshots.yml.
#
#   APP=…/Debug-iphonesimulator/Folio.app BOOKING=61 UNPAID=101 ./screenshots.sh
set -euo pipefail
cd "$(dirname "$0")"

APP=${APP:?the Debug build of Folio.app for the Simulator}
BOOKING=${BOOKING:?a booking to show, e.g. one half paid}
UNPAID=${UNPAID:?a dollar booking not paid yet, to pay in dinars}
SERVER=${SERVER:-http://localhost:3000}
SET=${SET:-marketing}
if [ "$SET" = appstore ]; then
  OUT=${OUT:-../marketing/screenshots/appstore}
  DEVICE_TYPE=${DEVICE_TYPE:-com.apple.CoreSimulator.SimDeviceType.iPhone-16-Pro-Max}
fi
OUT=${OUT:-../marketing/screenshots/iphone}
DEVICE_TYPE=${DEVICE_TYPE:-com.apple.CoreSimulator.SimDeviceType.iPhone-16-Pro}
WAIT=${WAIT:-8}
BUNDLE=com.folioiraq.app

udid=$(xcrun simctl create "Folio screenshots" "$DEVICE_TYPE")
trap 'xcrun simctl shutdown "$udid" >/dev/null 2>&1 || true; xcrun simctl delete "$udid" >/dev/null 2>&1 || true' EXIT
xcrun simctl boot "$udid"
xcrun simctl bootstatus "$udid" -b >/dev/null
# 9:41, full battery and signal: the clean status bar of Apple's own pictures.
xcrun simctl status_bar "$udid" override --time 9:41 --dataNetwork wifi --wifiMode active --wifiBars 3 \
  --cellularMode active --cellularBars 4 --batteryState charged --batteryLevel 100
xcrun simctl install "$udid" "$APP"

# shot <en|ckb> <light|dark> <screen> <file name> [booking id]
shot() {
  local lang=$1 look=$2 screen=$3 name=$4 booking=${5:-}
  local dir="$OUT/$lang"
  [ "$look" = dark ] && dir="$dir-dark"
  mkdir -p "$dir"
  xcrun simctl ui "$udid" appearance "$look"
  SIMCTL_CHILD_FOLIO_SHOT="$screen" \
  SIMCTL_CHILD_FOLIO_SHOT_LANG="$lang" \
  SIMCTL_CHILD_FOLIO_SHOT_SERVER="$SERVER" \
  SIMCTL_CHILD_FOLIO_SHOT_EMAIL=demo@agencyledger.test \
  SIMCTL_CHILD_FOLIO_SHOT_PASSWORD=demo-password \
  SIMCTL_CHILD_FOLIO_SHOT_BOOKING="$booking" \
    xcrun simctl launch --terminate-running-process "$udid" "$BUNDLE" >/dev/null
  sleep "$WAIT"
  xcrun simctl io "$udid" screenshot --type=png "$dir/$name.png" >/dev/null
  echo "$dir/$name.png"
}

if [ "$SET" = appstore ]; then
  # In the order the store shows them: what Folio is, then the screens that sell it.
  for lang in en ar; do
    shot "$lang" light onboarding 01-welcome
    shot "$lang" light home       02-home
    shot "$lang" light booking    03-booking-part-paid "$BOOKING"
    shot "$lang" light pay        04-customer-paid-in-dinars "$UNPAID"
    shot "$lang" light people     05-customers
    shot "$lang" light report     06-profit-report
    shot "$lang" light newbooking 07-new-booking
  done
  exit 0
fi

for lang in en ckb; do
  shot "$lang" light onboarding 00-welcome
  shot "$lang" light signin     00-sign-in
  shot "$lang" light home       01-home
  shot "$lang" light bookings   02-bookings
  shot "$lang" light booking    03-booking-part-paid "$BOOKING"
  shot "$lang" light newbooking 04-new-booking
  shot "$lang" light pay        05-customer-paid-in-dinars "$UNPAID"
  shot "$lang" light people     06-customers
  shot "$lang" light money      07-money
  shot "$lang" light report     08-profit-report
  shot "$lang" dark  home       01-home
  shot "$lang" dark  booking    03-booking-part-paid "$BOOKING"
  shot "$lang" dark  pay        05-customer-paid-in-dinars "$UNPAID"
done
