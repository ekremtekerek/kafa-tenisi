#!/bin/sh
# Consistent online copy of the rankings DB (VACUUM INTO), 14 days kept.
set -eu
DIR=/srv/kafatenisi/backup
mkdir -p "$DIR"
NAME=kafa-tenisi-$(date +%Y%m%d-%H%M).db
docker exec kafatenisi-api node -e "new (require('node:sqlite').DatabaseSync)('/data/kafa-tenisi.db').exec(\"VACUUM INTO '/data/$NAME'\")"
docker cp "kafatenisi-api:/data/$NAME" "$DIR/$NAME"
docker exec kafatenisi-api rm -f "/data/$NAME"
gzip -f "$DIR/$NAME"
find "$DIR" -name 'kafa-tenisi-*.db.gz' -mtime +14 -delete
