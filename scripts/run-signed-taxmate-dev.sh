#!/bin/bash
set -euo pipefail

binary=$1
identifier=ph.taxmate.desktop.dev
identity=$(/usr/bin/security find-identity -v -p codesigning | /usr/bin/awk '
    /"Apple Development: / && !development { development = $2 }
    /"Developer ID Application: / && !distribution { distribution = $2 }
    END { if (development) print development; else if (distribution) print distribution }
')

if [[ -n "$identity" ]]; then
    requirement="identifier \"$identifier\" and anchor apple generic and certificate leaf = H\"$identity\""
    if ! /usr/bin/codesign --verify -R="$requirement" "$binary" 2>/dev/null; then
        /usr/bin/codesign --force --sign "$identity" --identifier "$identifier" --timestamp=none "$binary"
    fi
fi

exec "$@"
