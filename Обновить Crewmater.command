#!/bin/bash
cd "$(dirname "$0")" || exit 1
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
[ -s "$HOME/.nvm/nvm.sh" ] && . "$HOME/.nvm/nvm.sh"
ok() { command -v node >/dev/null && [ "$(node -p 'process.versions.node.split(".")[0]')" -ge 22 ]; }
[ -x .node/bin/node ] && export PATH="$PWD/.node/bin:$PATH"
if ! ok; then
  echo "Скачиваю Node.js с nodejs.org в эту папку. В систему ничего не ставится."
  base=https://nodejs.org/dist/latest-v22.x; arch=x64; [ "$(uname -m)" = arm64 ] && arch=arm64
  t=$(mktemp -d)
  if curl -fsSL "$base/SHASUMS256.txt" -o "$t/sums"; then
    line=$(grep "darwin-$arch.tar.gz\$" "$t/sums"); f=${line##* }
    if [ -n "$f" ] && curl -fL# "$base/$f" -o "$t/$f" && (cd "$t" && echo "$line" | shasum -a 256 -c - >/dev/null); then
      mkdir -p .node && tar -xzf "$t/$f" -C .node --strip-components=1 && export PATH="$PWD/.node/bin:$PATH"
    fi
  fi
  rm -rf "$t"
fi
if ok; then node update.mjs; else echo "Не удалось скачать Node.js. Проверьте интернет и запустите файл ещё раз."; fi
echo; read -rp "Нажмите Enter, чтобы закрыть окно."
