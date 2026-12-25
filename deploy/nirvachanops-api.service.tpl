[Unit]
Description=NirvachanOps FastAPI API (Uvicorn)
After=network.target postgresql.service
Wants=postgresql.service

[Service]
Type=simple
User=nirvachan
Group=nirvachan
WorkingDirectory=/opt/nirvachanops/backend
EnvironmentFile=/opt/nirvachanops/backend/.env
ExecStart=/opt/nirvachanops/backend/.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000 --workers __WORKERS__ --proxy-headers --forwarded-allow-ips=127.0.0.1
Restart=always
RestartSec=3
StandardOutput=journal
StandardError=journal
SyslogIdentifier=nirvachanops-api

# Hardening
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ReadWritePaths=/var/backups/nirvachanops /opt/nirvachanops/backend

[Install]
WantedBy=multi-user.target
