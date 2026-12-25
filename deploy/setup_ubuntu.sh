#!/usr/bin/env bash
set -euo pipefail

# NirvachanOps Interactive Ubuntu Server Installer (Ubuntu 22.04 / 24.04 LTS)
# Sets up PostgreSQL, FastAPI + Uvicorn (systemd), React/Vite build, Nginx, UFW, and Certbot SSL.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
APP_ROOT="/opt/nirvachanops"
BACKUP_DEFAULT_DIR="/var/backups/nirvachanops"

if [[ "${EUID}" -ne 0 ]]; then
  echo "ERROR: Please run this installer as root (e.g. sudo bash deploy/setup_ubuntu.sh)." >&2
  exit 1
fi

if [[ -f /etc/os-release ]]; then
  # shellcheck source=/dev/null
  source /etc/os-release
  if [[ "${ID:-}" != "ubuntu" ]]; then
    echo "WARNING: Detected OS '${ID:-unknown}'. This script is designed for Ubuntu 22.04 / 24.04 LTS."
  fi
fi

prompt_default() {
  local prompt_text="$1"
  local default_val="$2"
  local reply=""
  read -r -p "${prompt_text} [${default_val}]: " reply
  if [[ -z "${reply}" ]]; then
    echo "${default_val}"
  else
    echo "${reply}"
  fi
}

prompt_secret() {
  local prompt_text="$1"
  local default_val="$2"
  local reply=""
  read -r -s -p "${prompt_text} [Enter for auto-generated/default]: " reply
  echo "" >&2
  if [[ -z "${reply}" ]]; then
    echo "${default_val}"
  else
    echo "${reply}"
  fi
}

echo "======================================================================"
echo "  NirvachanOps — Ubuntu Server Interactive Setup"
echo "======================================================================"
echo ""

# 1. Hosting topology
echo "1) Hosting topology:"
echo "   [A] Option A (Recommended): Separate subdomains (e.g. app.yourdomain.org.np + api.yourdomain.org.np)"
echo "   [B] Option B: Single domain with /api proxy (e.g. yourdomain.org.np + /api)"
TOPOLOGY=$(prompt_default "Choose hosting topology (A or B)" "A")
TOPOLOGY=$(echo "${TOPOLOGY}" | tr '[:lower:]' '[:upper:]')
if [[ "${TOPOLOGY}" != "A" && "${TOPOLOGY}" != "B" ]]; then
  TOPOLOGY="A"
fi

# 2. Frontend domain
if [[ "${TOPOLOGY}" == "A" ]]; then
  FRONTEND_DOMAIN=$(prompt_default "2) Frontend domain name" "app.kirtipur2084.org.np")
  DEFAULT_API_DOMAIN="api.${FRONTEND_DOMAIN#app.}"
  API_DOMAIN=$(prompt_default "3) Backend API domain name" "${DEFAULT_API_DOMAIN}")
  VITE_API_BASE_URL="https://${API_DOMAIN}"
  CORS_ORIGINS="[\"https://${FRONTEND_DOMAIN}\",\"http://${FRONTEND_DOMAIN}\"]"
else
  FRONTEND_DOMAIN=$(prompt_default "2) Single domain name (serves frontend + /api)" "kirtipur2084.org.np")
  API_DOMAIN=""
  VITE_API_BASE_URL=""
  CORS_ORIGINS="[\"https://${FRONTEND_DOMAIN}\",\"http://${FRONTEND_DOMAIN}\"]"
fi

# 4. SSL / Certbot
ENABLE_SSL=$(prompt_default "4) Configure SSL/HTTPS with Let's Encrypt Certbot? (yes/no)" "yes")
CERTBOT_EMAIL=""
if [[ "${ENABLE_SSL,,}" == "yes" || "${ENABLE_SSL,,}" == "y" ]]; then
  CERTBOT_EMAIL=$(prompt_default "   Certbot renewal email address" "admin@${FRONTEND_DOMAIN#app.}")
fi

# 5. PostgreSQL credentials
PG_DB=$(prompt_default "5) PostgreSQL database name" "nirvachanops")
PG_USER=$(prompt_default "   PostgreSQL database user" "nirvachan_user")
GEN_PG_PASS=$(openssl rand -base64 24 | tr -dc 'A-Za-z0-9' | head -c 24)
PG_PASS=$(prompt_secret "   PostgreSQL password" "${GEN_PG_PASS}")

# 6. JWT & 2FA keys
GEN_JWT_KEY=$(openssl rand -hex 32)
GEN_TOTP_KEY=$(openssl rand -hex 32)
GEN_BACKUP_KEY=$(openssl rand -hex 24)
JWT_SECRET=$(prompt_secret "6) JWT Secret Key (recommended: Enter to auto-generate)" "${GEN_JWT_KEY}")
TOTP_KEY=$(prompt_secret "   2FA TOTP Encryption Key (recommended: Enter to auto-generate)" "${GEN_TOTP_KEY}")
BACKUP_PASSPHRASE=$(prompt_secret "   Encrypted pg_dump backup passphrase" "${GEN_BACKUP_KEY}")

# 7. Initial Campaign Admin & Municipality details
ADMIN_EMAIL=$(prompt_default "7) Initial Campaign Admin email" "admin@kirtipur2084.org.np")
ADMIN_PASS=$(prompt_secret "   Initial Campaign Admin password (Enter to auto-generate)" "$(openssl rand -base64 16 | tr -dc 'A-Za-z0-9' | head -c 16)")
ADMIN_NAME=$(prompt_default "   Initial Campaign Admin display name" "Campaign Admin")
MUNI_EN=$(prompt_default "   Municipality / Local Level Name (English)" "Kirtipur Municipality")
MUNI_NE=$(prompt_default "   Municipality / Local Level Name (Nepali)" "कीर्तिपुर नगरपालिका")
DISTRICT_EN=$(prompt_default "   District (English)" "Kathmandu")
ELECTION_DATE=$(prompt_default "   Election Date (YYYY-MM-DD AD)" "2027-04-28")
NUM_WARDS=$(prompt_default "   Number of wards to pre-create" "6")

# 8. Production safety toggles
DEMO_AUTH=$(prompt_default "8) Enable Demo Quick-Login & Simulated Clock? (false recommended for production)" "false")
ALLOW_CLOCK_SIM="${DEMO_AUTH}"

# 9. Platform Operator Console
PLATFORM_CONSOLE=$(prompt_default "9) Enable multi-tenant Platform Operator Console (/platform/)? (true/false)" "false")

# 10. Uvicorn workers & backup directory
CPU_COUNT=$(nproc 2>/dev/null || echo 2)
DEFAULT_WORKERS=2
if [[ "${CPU_COUNT}" -ge 4 ]]; then
  DEFAULT_WORKERS=4
fi
WORKERS=$(prompt_default "10) Uvicorn worker count" "${DEFAULT_WORKERS}")
BACKUP_DIR=$(prompt_default "    Backup directory (14-day retention)" "${BACKUP_DEFAULT_DIR}")

# 11. UFW Firewall
ENABLE_UFW=$(prompt_default "11) Enable UFW firewall (OpenSSH 22, HTTP 80, HTTPS 443)? (yes/no)" "yes")

echo ""
echo ">>> Installing system packages..."
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y \
  python3 python3-venv python3-pip \
  postgresql postgresql-contrib \
  nginx certbot python3-certbot-nginx \
  ufw curl git openssl gnupg dnsutils rsync

# Install Node.js 22 LTS if missing or < 20
NEED_NODE=true
if command -v node >/dev/null 2>&1; then
  NODE_MAJOR=$(node -v | sed 's/^v//' | cut -d. -f1)
  if [[ "${NODE_MAJOR}" -ge 20 ]]; then
    NEED_NODE=false
  fi
fi
if [[ "${NEED_NODE}" == "true" ]]; then
  echo ">>> Installing Node.js 22 LTS..."
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

echo ">>> Creating nirvachan system user and application directories..."
if ! id -u nirvachan >/dev/null 2>&1; then
  useradd --system --home-dir "${APP_ROOT}" --shell /usr/sbin/nologin nirvachan
fi
mkdir -p "${APP_ROOT}/frontend" "${APP_ROOT}/backend" "${BACKUP_DIR}"
chown -R nirvachan:nirvachan "${APP_ROOT}" "${BACKUP_DIR}"
chmod 0700 "${BACKUP_DIR}"

echo ">>> Syncing repository files to ${APP_ROOT}..."
rsync -a --delete --exclude '.venv' --exclude '__pycache__' --exclude '.pytest_cache' \
  "${REPO_ROOT}/backend/" "${APP_ROOT}/backend/"
rsync -a --delete --exclude 'node_modules' --exclude 'dist' \
  "${REPO_ROOT}/frontend/" "${APP_ROOT}/frontend/"
chown -R nirvachan:nirvachan "${APP_ROOT}"

echo ">>> Provisioning PostgreSQL user and database..."
systemctl enable --now postgresql
sudo -u postgres psql -v ON_ERROR_STOP=1 <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${PG_USER}') THEN
    CREATE ROLE ${PG_USER} WITH LOGIN PASSWORD '${PG_PASS}';
  ELSE
    ALTER ROLE ${PG_USER} WITH PASSWORD '${PG_PASS}';
  END IF;
END
\$\$;
SELECT 'CREATE DATABASE ${PG_DB} OWNER ${PG_USER} ENCODING ''UTF8'''
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = '${PG_DB}')\gexec
ALTER DATABASE ${PG_DB} SET timezone TO 'Asia/Kathmandu';
SQL

echo ">>> Setting up Python virtualenv and backend environment..."
sudo -u nirvachan python3 -m venv "${APP_ROOT}/backend/.venv"
sudo -u nirvachan "${APP_ROOT}/backend/.venv/bin/pip" install --upgrade pip
sudo -u nirvachan "${APP_ROOT}/backend/.venv/bin/pip" install -r "${APP_ROOT}/backend/requirements.txt"

cat > "${APP_ROOT}/backend/.env" <<EOF
APP_NAME=NirvachanOps API
ENV=production
DATABASE_URL=postgresql+psycopg://${PG_USER}:${PG_PASS}@127.0.0.1:5432/${PG_DB}

JWT_SECRET_KEY=${JWT_SECRET}
JWT_ALGORITHM=HS256
JWT_EXPIRE_MINUTES=720
TOTP_ENCRYPTION_KEY=${TOTP_KEY}

CORS_ORIGINS=${CORS_ORIGINS}

PLATFORM_CONSOLE_ENABLED=${PLATFORM_CONSOLE}
DEMO_AUTH_ENABLED=${DEMO_AUTH}
DEMO_OTP_CODE=208401
ALLOW_CLOCK_SIMULATION=${ALLOW_CLOCK_SIM}

BACKUP_DIR=${BACKUP_DIR}
BACKUP_ENCRYPTION_PASSPHRASE=${BACKUP_PASSPHRASE}
BACKUP_RETENTION_DAYS=14

SMS_WEBHOOK_URL=
EOF
chown nirvachan:nirvachan "${APP_ROOT}/backend/.env"
chmod 0600 "${APP_ROOT}/backend/.env"

echo ">>> Running Alembic migrations and seeding initial admin..."
cd "${APP_ROOT}/backend"
sudo -u nirvachan "${APP_ROOT}/backend/.venv/bin/alembic" upgrade head

SEED_OUTPUT=$(sudo -u nirvachan "${APP_ROOT}/backend/.venv/bin/python" -m app.cli seed-initial \
  --email "${ADMIN_EMAIL}" \
  --password "${ADMIN_PASS}" \
  --admin-name "${ADMIN_NAME}" \
  --municipality-en "${MUNI_EN}" \
  --municipality-ne "${MUNI_NE}" \
  --district-en "${DISTRICT_EN}" \
  --election-date "${ELECTION_DATE}" \
  --wards "${NUM_WARDS}")

echo ">>> Building frontend production bundle..."
cat > "${APP_ROOT}/frontend/.env.production" <<EOF
VITE_API_BASE_URL=${VITE_API_BASE_URL}
VITE_DEMO_MODE=false
VITE_PLATFORM_CONSOLE_ENABLED=${PLATFORM_CONSOLE}
EOF
chown nirvachan:nirvachan "${APP_ROOT}/frontend/.env.production"

cd "${APP_ROOT}/frontend"
sudo -u nirvachan npm ci
sudo -u nirvachan npm run build

echo ">>> Installing systemd units..."
sed "s/__WORKERS__/${WORKERS}/g" "${SCRIPT_DIR}/nirvachanops-api.service.tpl" \
  > /etc/systemd/system/nirvachanops-api.service
cp "${SCRIPT_DIR}/nirvachanops-jobs.service.tpl" /etc/systemd/system/nirvachanops-jobs.service
cp "${SCRIPT_DIR}/nirvachanops-jobs.timer.tpl" /etc/systemd/system/nirvachanops-jobs.timer

systemctl daemon-reload
systemctl enable --now nirvachanops-api.service
systemctl enable --now nirvachanops-jobs.timer

echo ">>> Configuring Nginx..."
if [[ "${TOPOLOGY}" == "A" ]]; then
  OPTION_B_API_LOCATION=""
  OPTION_A_API_SERVER=$(cat <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name ${API_DOMAIN};

    client_max_body_size 15M;

    location / {
        proxy_pass http://127.0.0.1:8000;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 60s;
    }
}
EOF
)
else
  OPTION_A_API_SERVER=""
  OPTION_B_API_LOCATION=$(cat <<'EOF'
    location /api/ {
        proxy_pass http://127.0.0.1:8000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 60s;
    }
EOF
)
fi

python3 - "${SCRIPT_DIR}/nginx-nirvachanops.conf.tpl" "/etc/nginx/sites-available/nirvachanops.conf" \
  "${FRONTEND_DOMAIN}" "${OPTION_B_API_LOCATION}" "${OPTION_A_API_SERVER}" <<'PY'
import sys
tpl_path, out_path, fe_domain, opt_b, opt_a = sys.argv[1:6]
with open(tpl_path, "r", encoding="utf-8") as fh:
    content = fh.read()
content = (
    content.replace("__FRONTEND_DOMAIN__", fe_domain)
    .replace("__OPTION_B_API_LOCATION__", opt_b)
    .replace("__OPTION_A_API_SERVER__", opt_a)
)
with open(out_path, "w", encoding="utf-8") as fh:
    fh.write(content)
PY

ln -sf /etc/nginx/sites-available/nirvachanops.conf /etc/nginx/sites-enabled/nirvachanops.conf
if [[ -L /etc/nginx/sites-enabled/default ]]; then
  rm -f /etc/nginx/sites-enabled/default
fi
nginx -t
systemctl enable --now nginx
systemctl reload nginx

if [[ "${ENABLE_UFW,,}" == "yes" || "${ENABLE_UFW,,}" == "y" ]]; then
  echo ">>> Configuring UFW firewall..."
  ufw allow OpenSSH
  ufw allow 'Nginx Full'
  ufw --force enable
fi

CERTBOT_STATUS="Skipped (SSL not requested)"
if [[ "${ENABLE_SSL,,}" == "yes" || "${ENABLE_SSL,,}" == "y" ]]; then
  SERVER_IP=$(curl -fsS --max-time 5 https://api.ipify.org 2>/dev/null || hostname -I | awk '{print $1}')
  FE_DNS_IP=$(dig +short "${FRONTEND_DOMAIN}" A | head -n1 || true)
  CERT_DOMAINS="-d ${FRONTEND_DOMAIN}"
  DNS_OK=true
  if [[ -z "${FE_DNS_IP}" || "${FE_DNS_IP}" != "${SERVER_IP}" ]]; then
    DNS_OK=false
  fi
  if [[ "${TOPOLOGY}" == "A" && -n "${API_DOMAIN}" ]]; then
    CERT_DOMAINS="${CERT_DOMAINS} -d ${API_DOMAIN}"
    API_DNS_IP=$(dig +short "${API_DOMAIN}" A | head -n1 || true)
    if [[ -z "${API_DNS_IP}" || "${API_DNS_IP}" != "${SERVER_IP}" ]]; then
      DNS_OK=false
    fi
  fi

  if [[ "${DNS_OK}" == "true" ]]; then
    echo ">>> Issuing Let's Encrypt SSL certificates via Certbot..."
    certbot --nginx --non-interactive --agree-tos -m "${CERTBOT_EMAIL}" ${CERT_DOMAINS} --redirect
    CERTBOT_STATUS="Issued and configured with HTTPS redirect"
  else
    CERTBOT_STATUS="Deferred — DNS A records do not point to ${SERVER_IP} yet"
  fi
fi

echo ""
echo "======================================================================"
echo "  NirvachanOps Deployment Summary"
echo "======================================================================"
echo "Health Check: $(curl -fsS http://127.0.0.1:8000/api/v1/health || echo 'FAILED')"
echo "API Service : $(systemctl is-active nirvachanops-api)"
echo "Nginx       : $(systemctl is-active nginx)"
echo "Backup Timer: $(systemctl is-active nirvachanops-jobs.timer)"
echo "SSL Status  : ${CERTBOT_STATUS}"
echo ""
echo "Initial Admin Seed Info (save the TOTP secret in your authenticator app!):"
echo "${SEED_OUTPUT}"
echo ""
if [[ "${CERTBOT_STATUS}" == Deferred* ]]; then
  echo "NEXT STEP (after pointing DNS A records to this server IP):"
  echo "  sudo certbot --nginx --agree-tos -m ${CERTBOT_EMAIL} -d ${FRONTEND_DOMAIN}${API_DOMAIN:+ -d ${API_DOMAIN}} --redirect"
fi
echo "======================================================================"
