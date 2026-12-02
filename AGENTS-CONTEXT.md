# OSINT Suite — Contexto Interno para Agentes

> **⚠️ AVISO DE PRIVACIDADE**: Este arquivo é interno ao projeto e contém contexto sensível de arquitetura, decisões técnicas e planos de implementação. Não deve ser compartilhado publicamente ou incluído em documentação externa. Adicione ao `.gitignore` se desejar mantê-lo privado.

---

## 1. ESTADO ATUAL DO PROJETO (Dez/2026)

### ✅ Concluído — Remoção de Cache Server-Side
**Commit**: `4771a0f` (ainda não deployado em produção — produção roda `17253d1`)

**Mudanças aplicadas**:
- Removido `getCachedResult()` / `setCachedResult()` de `job-queue.ts` e `scan/route.ts`
- Removido campo `cached: boolean` de `ScanResult` em `types.ts`
- Removido cache Redis interno de `email-validation.ts` e `breach-check.ts`
- Removido `cached: false` hardcoded de `scanners/index.ts`
- Atualizado i18n (`en.json`, `pt.json`): `privacy.data`, `about.flow4` refletem "sem cache"

**Regra de ouro atual**: **Zero dados de target (domínio, IP, email) persistem no VPS após job completar**. Redis só mantém:
- Job ativo (TTL 1h = `TTL.job = 3600`)
- Rate-limit keys (`ratelimit:IP`, `daily:IP`) — obrigatórios para abuse prevention

### ✅ Testes Frontend Validados
| Target | Tipo | Módulos | Status |
|--------|------|---------|--------|
| `clicksign.com` | domain | 19/19 | ✅ Validado contra fontes externas |
| `8.8.8.8` | ip | 10/10 | ✅ Validado contra fontes externas |
| `user@clicksign.com` | email | 2/2 | 🔄 Iniciado, não concluído |

**Validações-chave realizadas**:
- DNSSEC: "NOT ENABLED" ✓ (sem DNSKEY no Google DNS)
- security.txt: "NOT FOUND" ✓ (HTTP 404 em `/.well-known/security.txt`)
- IP 8.8.8.8: todos os 10 módulos batem com fontes externas (WHOIS Google LLC, SSL WR2, portas 53/443, geo Ashburn/Google, traceroute 8 hops, reverse IP dns.google, CDN não detectado, Wayback 0 snapshots)

### 📦 Produção
- **URL**: `https://osintsuite.com`
- **Redis**: `REDIS_URL=redis://:x4LbmnrAU_uFcOtFqSPsjM6haerofttLFB1CguQjmQY@redis:6379`
- **Deploy**: Dokploy (precisa trigger manual para subir `4771a0f`)

---

## 2. ARQUITETURA DE SCANNERS (Resumo)

### Tipos de Target (`TargetType`)
```typescript
"domain" | "ip" | "email"
```

### Módulos Atuais (21 total)
| Target | Módulos (ordem) |
|--------|-----------------|
| domain | dns, whois, ssl, http, ports, subdomains, ctLogs, securityTxt, robotsTxt, dnssec, emailSecurity, asnLookup, techFingerprint, cdnDetection, reverseIp, traceroute, wayback, axfr, emailHarvest |
| ip | dns, whois, ssl, http, ports, ipGeo, asnLookup, cdnDetection, reverseIp, traceroute, wayback |
| email | emailValidation, breachCheck |

### Estrutura de Arquivos Crítica
```
src/
├── scanners/
│   ├── index.ts              # Orquestrador principal (runScan, MODULES array)
│   ├── dns.ts
│   ├── whois.ts
│   ├── ssl.ts
│   ├── http.ts
│   ├── ports.ts
│   ├── subdomains.ts
│   ├── ip-geo.ts
│   ├── ct-logs.ts
│   ├── security-txt.ts
│   ├── robots-txt.ts
│   ├── dnssec.ts
│   ├── email-security.ts
│   ├── asn-lookup.ts
│   ├── tech-fingerprint.ts
│   ├── cdn-detection.ts
│   ├── reverse-ip.ts
│   ├── traceroute.ts
│   ├── wayback.ts
│   ├── axfr.ts
│   ├── email-harvest.ts
│   ├── email-validation.ts
│   └── breach-check.ts       # USA HIBP_API_KEY (env) — sem key = unchecked
├── lib/
│   ├── types.ts              # Tipos centrais (ScanResult, ModuleResult, etc.)
│   ├── job-queue.ts          # Redis job queue (TTL 1h, sem cache de resultado)
│   ├── rate-limit.ts         # 5/min, 50/dia por IP
│   ├── redis.ts              # Cliente Redis singleton
│   └── validate.ts           # Validação de input (domain, ip, email)
├── app/
│   ├── api/
│   │   ├── scan/route.ts     # POST cria job, GET polling
│   │   └── export/[id]/route.ts  # JSON/CSV export
│   ├── scan/[id]/page.tsx    # UI de resultados (client-side polling)
│   └── page.tsx              # Home com formulário de scan
└── i18n/dicts/
    ├── en.json
    └── pt.json
```

---

## 3. PLANO APROVADO — 3 NOVOS MÓDULOS

### DECISÕES CONFIRMADAS (02/Dez/2026)

| Decisão | Escolha | Status |
|---------|---------|--------|
| TargetType para username | Novo `"username"` | ✅ Confirmado |
| CPF no breach check | Sem API paga — usar métodos open-source/free como ferramentas grandes fazem | ✅ Confirmado |
| Relatório | HTML + `window.print()` E PDF real via Puppeteer, com paywall para download | ✅ Confirmado |
| Prioridade | Mais fácil → mais difícil | ✅ Confirmado |

---

### MÓDULO A: Enumeração de Usernames (`usernameEnum`)
**Novo TargetType**: `"username"`

**Arquivos a criar/modificar**:
- `src/scanners/username-enum.ts` (NOVO)
- `src/lib/types.ts` — adicionar `UsernameEnumResult`, `"usernameEnum"` em `ModuleName`, `"username"` em `TargetType`
- `src/scanners/index.ts` — import + `MODULES` array + case no `runScan`
- `src/app/scan/[id]/page.tsx` — ícone/label + renderização
- `src/app/page.tsx` — opção "Username" no formulário
- `src/i18n/dicts/en.json` + `pt.json` — labels

**Plataformas alvo** (HTTP HEAD/GET, 200=existe, 404=não existe):
- GitHub (`github.com/{user}`)
- X/Twitter (`x.com/{user}`)
- Instagram (`instagram.com/{user}`)
- LinkedIn (`linkedin.com/in/{user}`)
- TikTok (`tiktok.com/@{user}`)
- YouTube (`youtube.com/@{user}`)
- Reddit (`reddit.com/user/{user}`)
- + outras (configurável)

**Rate limiting interno**: delay 200-500ms entre requests, User-Agent customizado, respeitar 429/403.

---

### MÓDULO B: Breach Check Expandido (CPF/Documentos)
**Modifica existente**: `src/scanners/breach-check.ts`

**Mudanças no tipo** (`types.ts`):
```typescript
export interface BreachResult {
  email?: string;
  cpf?: string;
  document?: string;
  breached: boolean;
  breaches: Array<{ name: string; count: number; description: string; type: "email" | "cpf" | "document" }>;
  totalBreaches: number;
  checked: boolean;
  // por tipo:
  emailBreaches?: typeof breaches;
  cpfBreaches?: typeof breaches;
  documentBreaches?: typeof breaches;
}
```

**Lógica**:
- `scanBreachCheck(input: { email?: string; cpf?: string; document?: string })`
- Email: usa HIBP (já implementado, requer `HIBP_API_KEY`)
- CPF/Documento: **não há API pública gratuita confiável (LGPD)**
  - Opção implementada: retornar `checked: false` + aviso "Consulta de CPF/documentos requer serviço especializado pago"
  - Futuro: integrar `leakcheck.io`, `dehashed.com`, `intelx.io` via env vars

**UI** (`page.tsx`): campos opcionais CPF/Documento aparecem quando targetType="email"

**Privacy**: CPF não persiste além do TTL 1h do job (já garantido pelo job-queue).

---

### MÓDULO C: Relatório Visual (HTML/PDF + Paywall)
**Arquivos**:
- `src/app/api/report/[id]/route.ts` (NOVO) — GET retorna HTML formatado
- `src/lib/report-generator.ts` (NOVO) — `generateReportHtml(result: ScanResult): string`
- `src/app/scan/[id]/page.tsx` — botão "Gerar Relatório" / "Imprimir" / "Baixar PDF"
- `src/app/api/export/[id]/route.ts` — adicionar `format=pdf` usando Puppeteer
- `src/app/api/paywall/` (NOVO) — endpoints de verificação de pagamento

**HTML features**:
- Semântico, CSS print-friendly (`@media print`)
- Seções: Resumo, Target Info, Módulos executados, Detalhes por módulo, Timestamp
- Botão frontend: `window.print()` → PDF nativo do browser (sem dependência pesada)

**PDF real**: `format=pdf` via Puppeteer + `@sparticuz/chromium` se PDF real for necessário server-side.

**Paywall**:
- Download de relatório (HTML completo ou PDF) bloqueado até confirmação de pagamento
- Endpoint `/api/paywall/verify/[id]` verifica se usuário pagou
- Fluxo futuro: integração Stripe/MercadoPago (não implementar agora — deixar hooks prontos)

---

## 4. ORDEM DE IMPLEMENTAÇÃO (Fácil → Difícil)

### 1º — Módulo A (username enum) — FÁCIL
- Novo arquivo isolado, lógica simples (HTTP check por URL)
- Mudanças previsíveis em types.ts, index.ts, page.tsx
- Sem dependências externas, sem API keys
- Estimativa: ~30 min

### 2º — Módulo B (breach expandido) — MÉDIO
- Modifica código existente (menos risco de quebrar)
- CPF/documento: sem API gratuita viável → aviso na UI
- Precisa mudar types.ts, breach-check.ts, route.ts, page.tsx, i18n
- Estimativa: ~45 min

### 3º — Módulo C (relatório + paywall) — DIFÍCIL
- Maior escopo: gerar HTML/PDF, paywall, botões na UI
- Puppeteer adiciona dependência pesada ao projeto
- Paywall precisa estrutura de pagamento (futuro)
- Estimativa: ~2 horas

---

## 5. REGRAS DE OURO PARA AGENTES FUTUROS

1. **NUNCA** hardcode API keys, senhas, tokens. Use `process.env.*`
2. **NUNCA** crie arquivos `.bak` ou backups não versionados
3. **NUNCA** escreva fora de `/home/aquelepc/projetos/osintsuite/`
4. **SEMPRE** valide/sanitize input externo (já existe `validate.ts`)
5. **SEMPRE** mantenha rate limiting (5/min, 50/dia por IP) em `rate-limit.ts`
6. **SEMPRE** TTL de job = 1h (`TTL.job = 3600`) — não aumente
7. **SEMPRE** chame `browser_close_all` ao finalizar testes browser-use
8. **SEMPRE** configure `allowed_domains` em `retry_with_browser_use_agent`
9. **TESTES**: Use modelos baratos (gpt-4o-mini, gemini-flash, llama local) — **NUNCA DeepSEEK**
10. **DOCS**: Atualize apenas o que mudou na sessão (skill `docs`)

---

## 6. COMANDOS ÚTEIS

```bash
# TypeScript check
cd /home/aquelepc/projetos/osintsuite && npx tsc --noEmit

# Testes
npm test

# Build
npm run build

# Dev server
npm run dev

# Verificar commit atual
git log --oneline -5
```

---

## 7. HISTÓRICO RECENTE DE DECISÕES

| Data | Decisão | Commit |
|------|---------|--------|
| Dez/2026 | Remoção total de cache server-side | `4771a0f` |
| Dez/2026 | Validação frontend domain/IP contra fontes reais | — |
| 02/Dez/2026 | Plano 3 módulos confirmado (username novo targetType, breach sem API paga, relatório+paywall) | Este doc |

---

**Fim do documento** — Este contexto deve ser lido no início de qualquer nova sessão neste projeto.
