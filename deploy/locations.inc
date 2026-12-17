location = /codexqueue { return 308 /codexqueue/; }
location = /codexqueue/_deploy {
    client_max_body_size 2m;
    proxy_pass http://127.0.0.1:4186/_deploy;
    proxy_set_header Authorization $http_authorization;
}
location = /codexqueue/ {
    root /var/www;
    try_files /codexqueue/index.html =404;
    default_type text/html;
    add_header Cache-Control "no-cache";
    add_header Content-Security-Policy "sandbox allow-scripts allow-downloads; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";
    add_header X-Content-Type-Options nosniff;
}
location = /codexqueue/AutoWork-mac-arm64.zip {
    alias /opt/codexqueue/AutoWork-mac-arm64.zip;
    default_type application/octet-stream;
    add_header Content-Disposition 'attachment; filename="AutoWork-mac-arm64.zip"';
}
location ^~ /codexqueue/ { return 404; }
