# NirvachanOps Nginx Virtual Host Template
# Rendered by deploy/setup_ubuntu.sh for Option A (separate subdomains) or Option B (single domain + /api)

server {
    listen 80;
    listen [::]:80;
    server_name __FRONTEND_DOMAIN__;

    root /opt/nirvachanops/frontend/dist;
    index index.html;

    client_max_body_size 15M;

    gzip on;
    gzip_vary on;
    gzip_min_length 1024;
    gzip_types
        text/plain
        text/css
        application/javascript
        application/json
        image/svg+xml
        application/xml;

    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;

    location /assets/ {
        expires 1y;
        add_header Cache-Control "public, immutable";
        try_files $uri =404;
    }

__OPTION_B_API_LOCATION__

    location / {
        try_files $uri $uri/ /index.html;
    }
}

__OPTION_A_API_SERVER__
