#!/usr/bin/env bash
set -euo pipefail

# Oracle Cloud Always Free Ubuntu (22.04 / 24.04, ARM64 or x64) setup for LOCKD.IN
APP_DIR="/var/www/lockdin"
REPO_URL="https://github.com/Maaz-Rafi/lockdin.git"

echo "==> 1. Updating system packages..."
sudo apt-get update -y
sudo apt-get install -y curl git ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https build-essential

if [ ! -f /swapfile ]; then
  echo "==> 2. Creating 4G swapfile..."
  sudo fallocate -l 4G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

echo "==> 3. Opening ports 80 and 443 in Oracle iptables / ufw..."
sudo iptables -C INPUT -p tcp --dport 80 -j ACCEPT 2>/dev/null || sudo iptables -I INPUT 1 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -C INPUT -p tcp --dport 443 -j ACCEPT 2>/dev/null || sudo iptables -I INPUT 1 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y iptables-persistent
sudo netfilter-persistent save || true
if command -v ufw >/dev/null 2>&1 && sudo ufw status | grep -q "Status: active"; then
  sudo ufw allow 22/tcp
  sudo ufw allow 80/tcp
  sudo ufw allow 443/tcp
fi

if ! command -v node >/dev/null 2>&1 || [ "$(node -v | cut -d. -f1 | tr -d v)" -lt 20 ]; then
  echo "==> 4. Installing Node.js 22 LTS..."
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi

echo "==> 5. Installing PM2..."
sudo npm install -g pm2

if ! command -v caddy >/dev/null 2>&1; then
  echo "==> 6. Installing Caddy (HTTPS reverse proxy)..."
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  sudo apt-get update -y
  sudo apt-get install -y caddy
fi

echo "==> 7. Cloning/updating LOCKD.IN repository into ${APP_DIR}..."
sudo mkdir -p /var/www
sudo chown -R "$USER":"$USER" /var/www
if [ ! -d "${APP_DIR}/.git" ]; then
  git clone --branch master "${REPO_URL}" "${APP_DIR}"
else
  git -C "${APP_DIR}" fetch origin master
  git -C "${APP_DIR}" checkout master
  git -C "${APP_DIR}" pull --ff-only origin master
fi

echo "==> 8. Installing Caddyfile..."
sudo cp "${APP_DIR}/deploy/oracle/Caddyfile" /etc/caddy/Caddyfile
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl enable caddy
sudo systemctl restart caddy

echo "==> 8b. Installing document & media worker prerequisites (LibreOffice, OCR, ffmpeg, venv)..."
sudo apt-get install -y --no-install-recommends libreoffice-impress libreoffice-writer tesseract-ocr ffmpeg python3-venv
if [ ! -d "${APP_DIR}/.venv-worker" ]; then
  python3 -m venv "${APP_DIR}/.venv-worker"
fi
"${APP_DIR}/.venv-worker/bin/pip" install --disable-pip-version-check --no-cache-dir -q -r "${APP_DIR}/worker/requirements.txt"

echo "==> 9. Configuring PM2 startup on reboot..."
STARTUP_CMD=$(pm2 startup systemd -u "$USER" --hp "$HOME" | grep -E "sudo " | tail -n 1 || true)
if [ -n "${STARTUP_CMD}" ]; then
  eval "${STARTUP_CMD}"
fi

echo ""
echo "=================================================================="
echo "Setup complete! Next steps:"
echo "  1. Create ${APP_DIR}/.env.local with your Production env vars"
echo "     from Vercel (make sure VERCEL_ENV=production is included!)."
echo "  2. Run: cd ${APP_DIR} && bash deploy/oracle/deploy.sh"
echo "=================================================================="
