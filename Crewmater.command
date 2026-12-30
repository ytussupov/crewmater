#!/bin/bash
cd "$(dirname "$0")" || exit 1
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
[ -s "$HOME/.nvm/nvm.sh" ] && . "$HOME/.nvm/nvm.sh"
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  echo "Нужен Node.js 22 или новее. Открываю сайт: установите версию LTS и запустите этот файл ещё раз."
  open https://nodejs.org/ru/download 2>/dev/null
else
  node setup.mjs
fi
echo; read -rp "Нажмите Enter, чтобы закрыть окно."
