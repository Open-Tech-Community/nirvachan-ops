[Unit]
Description=Run NirvachanOps daily maintenance at 02:30 Asia/Kathmandu

[Timer]
OnCalendar=*-*-* 02:30:00 Asia/Kathmandu
Persistent=true
RandomizedDelaySec=120

[Install]
WantedBy=timers.target
