#!/bin/bash
# WidgetThemes installer.
#
# This script downloads WidgetThemes 1.14.2, checks it against the checksum below,
# moves it into your Applications folder and opens it. That's all it does: it doesn't
# need your password, change any settings, or install anything else.
#
#   curl -fsSL https://widgetthemes.com/install.sh | bash
#
# To uninstall, quit WidgetThemes from its menu bar icon and move it to the Trash.
set -euo pipefail

VERSION="1.14.2"
URL="https://github.com/DisturbedProphet/widgetthemes/releases/download/v1.14.2-mac/WidgetThemes-1.14.2.zip"
SHA256="2347f6fdc4812d244d605a6f6f4600c00f6082446a347a8f367408f6bc1af7a2"

fail() { printf '\n\033[31mError:\033[0m %s\n' "$1" >&2; exit 1; }

[ "$(uname -s)" = "Darwin" ] || fail "This installer is for macOS. Download Windows or Linux builds at https://widgetthemes.com/#download"
MAJOR=$(sw_vers -productVersion | cut -d. -f1)
[ "$MAJOR" -ge 14 ] || fail "WidgetThemes needs macOS 14 Sonoma or later (this Mac has $(sw_vers -productVersion))."

WORK=$(mktemp -d)
trap '/bin/rm -rf "$WORK"' EXIT

printf 'Downloading WidgetThemes %s…\n' "$VERSION"
curl --proto '=https' --tlsv1.2 -fL --progress-bar "$URL" -o "$WORK/WidgetThemes.zip" || fail "Couldn't download $URL"

printf 'Checking the download… '
ACTUAL=$(shasum -a 256 "$WORK/WidgetThemes.zip" | awk '{print $1}')
[ "$ACTUAL" = "$SHA256" ] || fail "The download doesn't match its checksum, so it wasn't installed. Please try again."
echo "OK"

/usr/bin/ditto -x -k "$WORK/WidgetThemes.zip" "$WORK/unpacked"
[ -d "$WORK/unpacked/WidgetThemes.app" ] || fail "The download didn't contain WidgetThemes.app."

# /Applications if this account can write to it (admins can), otherwise ~/Applications.
DEST="/Applications"
if [ ! -w "$DEST" ]; then
    DEST="$HOME/Applications"
    mkdir -p "$DEST"
fi

if pgrep -xq WidgetThemes; then
    echo "Quitting the running copy…"
    osascript -e 'quit app "WidgetThemes"' >/dev/null 2>&1 || true
    for _ in 1 2 3 4 5; do
        pgrep -xq WidgetThemes || break
        sleep 0.4
    done
    pkill -x WidgetThemes >/dev/null 2>&1 || true
    for _ in 1 2 3 4 5; do
        pgrep -xq WidgetThemes || break
        sleep 0.2
    done
fi

STAGING="$DEST/.WidgetThemes.app.new.$$"
BACKUP="$DEST/.WidgetThemes.app.old.$$"
/bin/rm -rf "$STAGING" "$BACKUP"
/usr/bin/ditto "$WORK/unpacked/WidgetThemes.app" "$STAGING" || { /bin/rm -rf "$STAGING"; fail "Couldn't unpack into $DEST."; }
if [ -e "$DEST/WidgetThemes.app" ]; then
    mv "$DEST/WidgetThemes.app" "$BACKUP" || { /bin/rm -rf "$STAGING"; fail "Couldn't replace existing $DEST/WidgetThemes.app."; }
fi
if ! mv "$STAGING" "$DEST/WidgetThemes.app"; then
    [ -e "$BACKUP" ] && mv "$BACKUP" "$DEST/WidgetThemes.app" || true
    /bin/rm -rf "$STAGING"
    fail "Couldn't move new WidgetThemes.app into $DEST."
fi
/bin/rm -rf "$BACKUP"
echo "Installed in $DEST."

open "$DEST/WidgetThemes.app"
echo "WidgetThemes is open. Look for its icon in your menu bar."
