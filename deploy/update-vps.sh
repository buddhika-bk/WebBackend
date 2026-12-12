#!/usr/bin/env bash
# Updates webpoint.lk on the VPS from GitHub: backend, frontend and Nginx.
# Run as root:  bash update-vps.sh
# It finds the running backend itself, makes a backup first, and puts the old
# version back if the new one does not start. It never prints secrets.
set -Eeuo pipefail

SITE="${SITE:-https://webpoint.lk}"
FE_DIR="${FE_DIR:-/var/www/webpoint/frontend}"
FE_REPO="https://github.com/buddhika-bk/webfrontend"
BE_REPO="https://github.com/buddhika-bk/WebBackend"
PORT="${PORT:-3000}"
BACKUP="${BACKUP:-/root/webpoint-backup-$(date +%Y%m%d-%H%M%S)}"
# SHA-256 of the login secret that was published on GitHub; it must not stay in use.
LEAKED_JWT_SHA="285f7ee3c8a7062c332d27b4787fc03c6bdec637f808fbdda247fba3cf3c0241"

say()  { printf '\n== %s\n' "$*"; }
stop() { printf '\nSTOPPED: %s\n' "$*" >&2; exit 1; }
trap 'printf "\nSTOPPED at line %s. Backup: %s\n" "$LINENO" "$BACKUP" >&2' ERR

for c in git node npm curl nginx ss; do command -v "$c" >/dev/null || stop "'$c' is not installed."; done
[ "$(node -p 'parseInt(process.versions.node)')" -ge 20 ] || stop "Node 20 or newer is needed; this server has $(node -v)."

say "1/6 Finding the running backend"
PID="$(ss -ltnpH "sport = :$PORT" | grep -oP 'pid=\K[0-9]+' | head -1 || true)"
[ -n "$PID" ] || stop "Nothing is listening on port $PORT."
BE_DIR="${BE_DIR:-$(readlink -f "/proc/$PID/cwd")}"
[ -f "$BE_DIR/index.js" ] && [ -d "$BE_DIR/.git" ] || stop "$BE_DIR is not a git copy of the backend."
[ -d "$FE_DIR/.git" ] || stop "$FE_DIR is not a git copy of the frontend."
[ -f "$BE_DIR/.env" ] || stop "$BE_DIR/.env is missing."

MANAGER=""; UNIT=""
if command -v pm2 >/dev/null; then
  UNIT="$(pm2 jlist 2>/dev/null | PID="$PID" node -e '
    let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{
      let l=[];try{l=JSON.parse(s.slice(s.indexOf("[{")))}catch{}
      const p=l.find(x=>String(x.pid)===process.env.PID);if(p)console.log(p.name)})' || true)"
  [ -z "$UNIT" ] || MANAGER=pm2
fi
if [ -z "$MANAGER" ]; then
  UNIT="$(grep -oP '[^/]+\.service' "/proc/$PID/cgroup" | tail -1 || true)"
  case "$UNIT" in ""|user@*|ssh*|pm2-*) ;; *) MANAGER=systemd ;; esac
fi
[ -n "$MANAGER" ] || stop "The backend (process $PID) was started by hand, not by PM2 or a service. Nothing was changed."
echo "backend: $BE_DIR   run by: $MANAGER ($UNIT)"

restart_backend() { if [ "$MANAGER" = pm2 ]; then pm2 restart "$UNIT" --update-env >/dev/null; else systemctl restart "$UNIT"; fi; }
# The new version answers 401 here; the old one answers 404.
healthy() {
  local i
  for i in $(seq 1 20); do
    [ "$(curl -s -m 5 -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/api/notifications" || true)" = 401 ] && return 0
    sleep 1
  done
  return 1
}

say "2/6 Backing up to $BACKUP"
mkdir -p "$BACKUP"; chmod 700 "$BACKUP"
cp -p "$BE_DIR/.env" "$BACKUP/backend.env"
for d in uploads private_uploads; do [ ! -d "$BE_DIR/$d" ] || cp -a "$BE_DIR/$d" "$BACKUP/$d"; done
OLD_BE="$(git -C "$BE_DIR" rev-parse HEAD)"
git -C "$BE_DIR" diff HEAD -- . ':!node_modules' ':!.env' > "$BACKUP/backend-local-changes.patch"
git -C "$FE_DIR" diff HEAD -- . ':!node_modules' ':!.env' > "$BACKUP/frontend-local-changes.patch"
DB="$(sed -n 's/^MONGODB_URI=//p' "$BE_DIR/.env" | tr -d "\r\"'" | head -1)"
if command -v mongodump >/dev/null && [ -n "$DB" ]; then
  mongodump --quiet --uri="$DB" --archive="$BACKUP/database.gz" --gzip && echo "database saved"
else echo "note: mongodump is not installed, so the database was not copied (this update does not change it)"; fi

restore_files() {
  cp -p "$BACKUP/backend.env" "$BE_DIR/.env"
  for d in uploads private_uploads; do [ ! -d "$BACKUP/$d" ] || { mkdir -p "$BE_DIR/$d"; cp -a "$BACKUP/$d/." "$BE_DIR/$d/"; }; done
}

say "3/6 Building the new frontend (the live site is untouched until this works)"
git -C "$FE_DIR" fetch --quiet "$FE_REPO" main
git -C "$FE_DIR" reset --hard --quiet FETCH_HEAD
cd "$FE_DIR"
npm ci --no-audit --no-fund --loglevel=error
npx vite build --outDir dist.new --emptyOutDir --logLevel error
[ -f dist.new/index.html ] || stop "The frontend build made no index.html."
grep -rqF "$SITE/api" dist.new/assets || stop "The frontend build does not point at $SITE/api."

say "4/6 Updating the backend"
git -C "$BE_DIR" fetch --quiet "$BE_REPO" main
git -C "$BE_DIR" reset --hard --quiet FETCH_HEAD
restore_files
cd "$BE_DIR"
set_env() { # name value
  if grep -q "^$1=" .env; then N="$1" V="$2" perl -i -pe 's/^\Q$ENV{N}\E=.*/$ENV{N}=$ENV{V}/' .env; else printf '\n%s=%s\n' "$1" "$2" >> .env; fi; }
set_env FRONTEND_URL "$SITE"
JWT="$(sed -n 's/^JWT_SECRET=//p' .env | tr -d "\r\"'" | head -1)"
if [ -z "$JWT" ] || [ "$(printf %s "$JWT" | sha256sum | cut -d' ' -f1)" = "$LEAKED_JWT_SHA" ]; then
  set_env JWT_SECRET "$(node -p 'require("crypto").randomBytes(64).toString("hex")')"
  echo "login secret replaced (everyone has to log in again)"
fi
chmod 600 .env
npm ci --omit=dev --no-audit --no-fund --loglevel=error
restart_backend
if ! healthy; then
  echo "The new backend did not start. Putting the old one back..." >&2
  git reset --hard --quiet "$OLD_BE"; restore_files
  npm ci --omit=dev --no-audit --no-fund --loglevel=error || npm install --omit=dev --no-audit --no-fund --loglevel=error
  restart_backend
  stop "Old backend restored; the live frontend was not changed. See the backend log for the reason."
fi
echo "backend is running the new version"

say "5/6 Putting the new frontend live"
cd "$FE_DIR"
rm -rf dist.old; [ ! -d dist ] || mv dist dist.old
mv dist.new dist
nginx -T 2>/dev/null | grep -qE "root +$FE_DIR/dist/?;" || {
  echo "WARNING: Nginx does not serve $FE_DIR/dist. It serves:"; nginx -T 2>/dev/null | grep -E '^\s*root ' | sort -u; }

say "6/6 Nginx: uploaded files and upload size"
HOST="${SITE#https://}"
CONF="$(nginx -T 2>/dev/null | awk -v h="$HOST" '/^# configuration file /{f=$4; sub(/:$/,"",f)} /server_name/ && index($0,h){print f}' | sort -u | head -1)"
if [ -z "$CONF" ] || ! grep -qE '^\s*location\s+(\^~\s+)?/api' "$CONF"; then
  echo "WARNING: no /api rule found for $HOST, so Nginx was left alone."
elif grep -qE 'location\s+(\^~\s+)?/uploads' "$CONF"; then
  echo "already set"
else
  CONF="$(readlink -f "$CONF")"; cp -p "$CONF" "$BACKUP/nginx.conf"
  SIZE=1; ! grep -q client_max_body_size "$CONF" || SIZE=0
  awk -v port="$PORT" -v size="$SIZE" '
    !done && /^[ \t]*location[ \t]+(\^~[ \t]+)?\/api/ {
      if (size) print "    client_max_body_size 15m;"
      print "    location ^~ /uploads/ {"
      print "        proxy_pass http://127.0.0.1:" port ";"
      print "        proxy_set_header Host $host;"
      print "    }\n"
      done=1 }
    {print}' "$BACKUP/nginx.conf" > "$CONF"
  if nginx -t 2>/dev/null; then systemctl reload nginx; echo "updated"
  else cp -p "$BACKUP/nginx.conf" "$CONF"; echo "WARNING: the Nginx change was not valid, so the old file was put back."; fi
fi

say "Finished"
CODE="$(curl -s -m 10 -o /dev/null -w '%{http_code}' "$SITE/api/notifications" || true)"
[ "$CODE" = 401 ] && echo "$SITE is live with the new version." || echo "WARNING: $SITE/api answered $CODE (401 was expected)."
echo "Backup: $BACKUP"
