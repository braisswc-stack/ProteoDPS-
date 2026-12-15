#!/bin/bash
# Ayudante del copiloto de ProteoDPS para Linux (Star Citizen con Wine o Proton).
# Pulsa teclas con xdotool (X11 o XWayland). Aún no reconoce voz en Linux: las órdenes se lanzan desde la app.
# Protocolo igual que en Windows: KEY kd:<tecla> ku:<tecla> md:1 mu:1 w:<ms>, STOP, QUIT, LISTEN.
if ! command -v xdotool >/dev/null 2>&1; then echo "ERR NOXDOTOOL"; else echo "READY"; fi
while IFS= read -r line; do
  set -- $line
  cmd=$1; shift
  case "$cmd" in
    LISTEN) echo "NORECOG linux" ;;
    STOP) echo "STOPPED" ;;
    QUIT) exit 0 ;;
    KEY)
      for s in "$@"; do
        IFS=: read -r op a _ <<< "$s"
        case "$op" in
          kd) xdotool keydown --delay 0 "$a" ;;
          ku) xdotool keyup --delay 0 "$a" ;;
          md) xdotool mousedown "$a" ;;
          mu) xdotool mouseup "$a" ;;
          wh) if [ "$a" -gt 0 ]; then xdotool click 4; else xdotool click 5; fi ;;
          w) sleep "$(awk "BEGIN{print $a/1000}")" ;;
        esac
      done
      echo "DONE" ;;
  esac
done
