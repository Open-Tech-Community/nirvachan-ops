[Unit]
Description=NirvachanOps Daily Encrypted Backup & 30-Day Retention Erasure Job
After=postgresql.service

[Service]
Type=oneshot
User=nirvachan
Group=nirvachan
WorkingDirectory=/opt/nirvachanops/backend
EnvironmentFile=/opt/nirvachanops/backend/.env
ExecStart=/opt/nirvachanops/backend/.venv/bin/python -m app.cli run-maintenance
StandardOutput=journal
StandardError=journal
SyslogIdentifier=nirvachanops-jobs
