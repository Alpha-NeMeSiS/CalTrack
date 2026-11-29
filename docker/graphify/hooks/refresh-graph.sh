#!/bin/sh
# Met à jour la carte graphify en arrière-plan, sans bloquer Git.
# Appelé par les hooks post-commit, post-merge et post-checkout.
# Ne fait rien si Docker n'est pas lancé. Journal : graphify-out/hook.log

cd "$(git rev-parse --show-toplevel)" || exit 0

# Docker absent ou arrêté : on ne fait rien.
command -v docker >/dev/null 2>&1 || exit 0
docker info >/dev/null 2>&1 || exit 0

mkdir -p graphify-out
LOCK=graphify-out/.hook.lock
LOG=graphify-out/hook.log

# Une seule mise à jour à la fois (mkdir est atomique).
mkdir "$LOCK" 2>/dev/null || exit 0

(
  echo "=== $(date '+%Y-%m-%d %H:%M:%S') : mise à jour ($1)"
  docker compose -f docker/graphify/compose.yml run --rm -T extract
  echo "=== fin (code $?)"
  rmdir "$LOCK"
) >"$LOG" 2>&1 </dev/null &

exit 0
