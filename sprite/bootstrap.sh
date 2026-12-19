#!/usr/bin/env bash
# Turns a fresh Fly.io Sprite (Ubuntu) into the factory box: Docker, Node,
# pnpm, the Playwright browser, the repo with its dependencies, and the
# container images the tests start. Takes no input and holds no secrets.
# Safe to run again: it updates what changed and leaves the rest.
#
#   BOOTSTRAP_REPO  repo to clone   (default: this repo on GitHub)
#   BOOTSTRAP_REF   branch to check out (default: main)
#   BOOTSTRAP_DIR   where to clone  (default: ~/<repo name>)
#
# Versions are never written here: Node comes from .nvmrc, pnpm from
# package.json, the browser from the lockfile, images from compose.yaml.
set -euo pipefail

REPO=${BOOTSTRAP_REPO:-https://github.com/topeomot2/project-tx-ind.git}
REF=${BOOTSTRAP_REF:-main}
DIR=${BOOTSTRAP_DIR:-$HOME/$(basename "$REPO" .git)}

step() { printf '\n=== %s [%s]\n' "$*" "$(date +%T)"; }
die() {
  echo "bootstrap: $*" >&2
  exit 1
}

apt_install() {
  local missing=() package
  for package in "$@"; do
    [[ $(dpkg-query -W -f '${Status}' "$package" 2>/dev/null) == *"ok installed"* ]] ||
      missing+=("$package")
  done
  [ ${#missing[@]} -eq 0 ] && return
  local apt=(sudo env DEBIAN_FRONTEND=noninteractive apt-get -qq
    -o Acquire::Retries=3 -o DPkg::Lock::Timeout=300)
  "${apt[@]}" update
  "${apt[@]}" install -y --no-install-recommends "${missing[@]}"
}

install_docker() {
  apt_install ca-certificates curl git xz-utils docker.io \
    docker-compose-v2 ripgrep
  sudo systemctl enable --now docker
  # Takes effect in the next session; this script uses sudo until then.
  sudo usermod -aG docker "$(id -un)"
  sudo docker info --format 'Docker {{.ServerVersion}}, {{.Driver}}'
}

# Detached, so the checkout never holds a branch a worktree may want. Git
# refuses to switch if that would overwrite local changes, and we stop.
fetch_repo() {
  [ -d "$DIR/.git" ] || git clone --quiet --no-checkout "$REPO" "$DIR"
  git -C "$DIR" fetch --quiet origin "$REF"
  git -C "$DIR" switch --quiet --detach FETCH_HEAD
  git -C "$DIR" log -1 --format='%h %s'
}

install_node() {
  local version arch name home tmp
  version=$(tr -d 'v[:space:]' <"$DIR/.nvmrc")
  case $(uname -m) in
    x86_64) arch=x64 ;;
    aarch64) arch=arm64 ;;
    *) die "no Node build for $(uname -m)" ;;
  esac
  name=node-v$version-linux-$arch
  home=/opt/$name
  if [ ! -x "$home/bin/node" ]; then
    tmp=$(mktemp -d)
    (
      cd "$tmp"
      curl -fsSL --retry 3 -O "https://nodejs.org/dist/v$version/$name.tar.xz"
      curl -fsSL --retry 3 -O "https://nodejs.org/dist/v$version/SHASUMS256.txt"
      grep " $name.tar.xz\$" SHASUMS256.txt | sha256sum --check --strict
      tar -xJf "$name.tar.xz"
    )
    sudo rm -rf "$home"
    sudo chown -R root:root "$tmp/$name"
    sudo mv "$tmp/$name" "$home"
    rm -rf "$tmp"
  fi

  local pnpm
  pnpm=$(PATH="$home/bin:$PATH" node -p \
    'require(process.argv[1]).packageManager.split("+")[0]' "$DIR/package.json")
  if [ "pnpm@$("$home/bin/node" "$home/bin/pnpm" --version 2>/dev/null)" != "$pnpm" ]; then
    sudo env "PATH=$home/bin:$PATH" "$home/bin/npm" install --global --silent "$pnpm"
  fi

  # The Sprite image has its own, older Node early in PATH. ~/.local/bin is
  # ahead of it in every session; /usr/local/bin covers sudo and systemd.
  local tool
  mkdir -p "$HOME/.local/bin"
  for tool in node npm npx pnpm; do
    ln -sfn "$home/bin/$tool" "$HOME/.local/bin/$tool"
    sudo ln -sfn "$home/bin/$tool" "/usr/local/bin/$tool"
  done
  export PATH="$HOME/.local/bin:$PATH"
  hash -r
  [ "$(node --version)" = "v$version" ] || die "node is $(node --version), want v$version"
  echo "Node $(node --version), pnpm $(pnpm --version)"
}

install_dependencies() {
  cd "$DIR"
  CI=true pnpm install --frozen-lockfile
  # --with-deps installs the browser's system libraries with apt.
  CI=true pnpm --filter @repo/e2e exec playwright install --with-deps chromium
}

pull_compose_images() {
  sudo docker compose --project-directory "$DIR" pull --quiet
}

# Testcontainers' cleanup container is in no compose file, so ask the
# installed package which one it starts.
pull_cleanup_image() {
  local image
  image=$(grep -rhoE 'testcontainers/ryuk:[0-9][0-9.]*[0-9]' \
    "$DIR/packages/services/node_modules/testcontainers/build" --include='*.js' |
    sort -u | head -n 1) || true
  [ -n "$image" ] || die "cannot find the Ryuk image in testcontainers"
  sudo docker pull --quiet "$image"
}

# In a function, so a half-uploaded script runs nothing.
main() {
  [ "$(id -u)" -ne 0 ] || die "run as the Sprite's normal user, not root"
  step "Docker"
  install_docker
  step "Repo"
  fetch_repo
  step "Node and pnpm, with the container images pulling alongside"
  local images
  pull_compose_images &
  images=$!
  install_node
  step "Dependencies and browser"
  install_dependencies
  step "Container images"
  wait "$images"
  pull_cleanup_image
  step "Done. Open a new session before using docker without sudo."
}

main "$@"
