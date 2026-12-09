#!/bin/sh
# Make a year's invite the homepage: ./set-current.sh 2027
set -e
Y="$1"; [ -f "$Y/index.html" ] || { echo "usage: $0 YEAR (needs YEAR/index.html)"; exit 1; }
sed "s#src=\"img/#src=\"$Y/img/#g" "$Y/index.html" > index.html
echo "Homepage now shows $Y"
