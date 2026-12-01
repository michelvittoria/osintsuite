# 🚀 Deploy OSINT Suite — Dokploy na VPS

## 1. Gerar senha forte (uma vez)

```bash
openssl rand -base64 32
# Exemplo de saída: aB3xK9mP2vR7wQ1nY5tH8jL4cF6dS0gU
```

Copie a senha. Vai usar em todos os passos abaixo.

---

## 2. Configurar Redis no OSINTLITE (se ainda não tem auth)

No `docker-compose.yml` do **OSINTLITE**, adicione `--requirepass SUA_SENHA`:

```yaml
redis:
  image: redis:7-alpine
  command: redis-server --appendonly yes --maxmemory 256mb --maxmemory-policy allkeys-lru --requirepass SUA_SENHA_FORTE_AQUI
  volumes:
    - redis-data:/data
  healthcheck:
    test: ["CMD", "redis-cli", "-a", "SUA_SENHA_FORTE_AQUI", "ping"]
    interval: 5s
    timeout: 3s
    retries: 5
```

Depois:
```bash
cd /home/aquelepc/projetos/osintlite
docker compose down && docker compose up -d
```

---

## 3. Criar .env na VPS para OSINT Suite

```bash
mkdir -p /opt/osintsuite
cat > /opt/osintsuite/.env << 'EOF'
REDIS_URL=redis://:SUA_SENHA_FORTE_AQUI@redis:6379
REDIS_PASSWORD=SUA_SENHA_FORTE_AQUI
NODE_ENV=production
EOF
```

---

## 4. Clonar e configurar OSINT Suite na VPS

```bash
cd /opt
git clone https://github.com/michelvittoria/osintsuite.git
mv osintsuite osintsuite-app
cd osintsuite-app
```

### Atualizar docker-compose.yml para compartilhar Redis

Substitua o conteúdo de `docker-compose.yml` por:

```yaml
services:
  app:
    build: .
    ports:
      - "3001:3000"
    environment:
      - REDIS_URL=${REDIS_URL:-redis://:osintsuite-redis-pass@redis:6379}
      - NODE_ENV=production
    depends_on:
      redis:
        condition: service_healthy
    restart: unless-stopped

  redis:
    image: redis:7-alpine
    command: redis-server --appendonly yes --maxmemory 512mb --maxmemory-policy allkeys-lru --requirepass ${REDIS_PASSWORD:-osintsuite-redis-pass}
    volumes:
      - redis-data:/data
    healthcheck:
      test: ["CMD", "redis-cli", "-a", "${REDIS_PASSWORD:-osintsuite-redis-pass}", "ping"]
      interval: 5s
      timeout: 3s
      retries: 5
    restart: unless-stopped

volumes:
  redis-data:
```

> ⚠️ Se quiser usar o **mesmo Redis do OSINTLITE** (sem criar outro container), substitua o service `redis` inteiro por:
> ```yaml
>   # Redis compartilhado com OSINTLITE — sem este service, use o mesmo host
> ```
> E mude `depends_on` para apontar para o nome do container Redis do OSINTLITE.

---

## 5. Subir via Dokploy

### Opção A — Dokploy UI (recomendado)

1. Acesse `http://SEU_IP_VPS:3000` → login admin
2. **Applications** → **Add Application** → **Docker Compose**
3. Preencha:
   - **Name:** `osintsuite`
   - **Repository URL:** `https://github.com/michelvittoria/osintsuite.git`
   - **Branch:** `main`
   - **Docker Compose File:** `docker-compose.yml`
   - **Build Context:** `.`
   - **Base Directory:** `/opt/osintsuite-app`
4. **Environment Variables:**
   | Key | Value |
   |-----|-------|
   | `REDIS_URL` | `redis://:SUA_SENHA_FORTE_AQUI@redis:6379` |
   | `REDIS_PASSWORD` | `SUA_SENHA_FORTE_AQUI` |
   | `NODE_ENV` | `production` |
5. **Ports:** `3001:3000`
6. Clique **Deploy**

### Opção B — CLI Dokploy

```bash
dokploy application create \
  --name osintsuite \
  --repository-url https://github.com/michelvittoria/osintsuite.git \
  --branch main \
  --docker-compose-file docker-compose.yml \
  --build-context . \
  --base-directory /opt/osintsuite-app \
  --port-mappings 3001:3000
```

---

## 6. Domínio + SSL

1. No Dokploy: **Domains** → **Add Domain**
   - **Domain:** `osint.seudominio.com`
   - **Application:** `osintsuite`
   - **SSL:** Let's Encrypt ✅

2. Configure o DNS:
   ```
   osint.seudominio.com → SEU_IP_VPS (A record)
   ```

---

## 7. Verificar deploy

```bash
# Logs
docker logs -f osintsuite-app-1

# Health check
curl -s http://localhost:3001/api/scan -X POST \
  -H "Content-Type: application/json" \
  -d '{"target":"example.com","targetType":"domain"}'

# CSP headers (deve ter strict-dynamic, SEM unsafe-eval)
curl -I https://osint.seudominio.com

# Redis conectado
docker exec osintsuite-redis-1 redis-cli -a SUA_SENHA_FORTE_AQUI ping
# Resposta: PONG
```

---

## 8. Checklist final

| Item | Comando | Esperado |
|------|---------|----------|
| App rodando | `docker ps` | `osintsuite-app-1` UP |
| Redis rodando | `docker ps` | `osintsuite-redis-1` ou container OSINTLITE |
| Redis auth | `redis-cli -a SENHA ping` | `PONG` |
| Build limpo | `npm audit` | `found 0 vulnerabilities` |
| Scan funciona | `curl POST /api/scan` | `{jobId, status}` |
| Export JSON | `curl GET /api/export/{id}?format=json` | JSON completo |
| Export CSV | `curl GET /api/export/{id}?format=csv` | CSV Module/Type/Value |
| UI renderiza | `curl https://osint.seudominio.com` | HTML 200 |
| CSP segura | `curl -I https://...` | Sem `unsafe-eval` |
| Worker ativo | `docker logs` | `[instrumentation] scan worker started` |

---

## 9. Backup Redis

```bash
# Adicionar ao crontab da VPS
crontab -e
# Linha:
0 3 * * * docker exec osintsuite-redis-1 redis-cli -a SUA_SENHA_FORTE_AQUI BGSAVE && sleep 5 && cp /var/lib/docker/volumes/osintsuite_redis-data/_data/dump.rdb /backup/redis-osintsuite-$(date +\%F).rdb
```

---

## 10. Portas dos dois projetos

| Projeto | Porta | Domínio |
|---------|-------|---------|
| OSINTLITE | 3000 | osintlite.seudominio.com |
| OSINT Suite | 3001 | osint.seudominio.com |

---

## Troubleshooting

### Redis connection refused
```bash
# Verificar se ambos estão na mesma rede
docker network ls
# Se OSINTLITE usa rede customizada, adicionar:
docker network connect <nome-da-rede> osintsuite-app-1
```

### Build falha
```bash
cd /opt/osintsuite-app
docker compose build --no-cache
docker compose logs builder
```

### Worker não inicia
```bash
# Verificar se instrumentation.ts está sendo carregado
docker exec osintsuite-app-1 node -e "console.log(process.env.NODE_ENV)"
# Deve retornar: production
```

### TLS/SSL não ativa
```bash
# Forçar renew no Dokploy
dokploy ssl renew --application osintsuite
```
