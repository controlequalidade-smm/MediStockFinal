# Auditoria canónica — Status de Requisitions & Transfers

**Data:** 2026-05-20  
**Scope:** drift entre BD, TypeScript, frontend, RPCs, stores, analytics, UI  
**Regra:** sem alterações de código nesta fase — apenas inventário e plano.

---

## 1. Estados canónicos de referência (authority: PostgreSQL)

### 1.1 `public.requisitions.status` (CHECK actual: `20260504140000`)

| Estado | Semântica operacional |
|--------|----------------------|
| `draft` | Rascunho local; ainda não submetido |
| `submitted` | Na fila de aprovação |
| `approved` | Aprovada; transfer draft criada |
| `rejected` | Rejeitada na aprovação |
| `partially_fulfilled` | Expedição parcial (qty dispatched < approved agregado) |
| `fulfilled` | Expedição completa (qty dispatched ≥ approved) |
| `partially_received` | Recepção parcial confirmada |
| `received` | Recepção completa / encerrada |
| `cancelled` | Cancelada (domínio BD; **sem RPC activo**) |

### 1.2 `public.transfers.status` (CHECK actual)

| Estado | Semântica operacional |
|--------|----------------------|
| `draft` | Transfer criada; pode ter dispatch parcial (header ainda `draft`) |
| `dispatched` | Total dispatched ≥ total approved (cabeçalho) |
| `partially_received` | Recepção parcial |
| `received` | Recepção completa |
| `rejected` | Domínio BD; **sem RPC/UI** |
| `cancelled` | Domínio BD; **sem RPC/UI** |

---

## 2. Lista completa de estados encontrados no codebase

### 2.1 Requisitions — valores por camada

| Valor | BD CHECK | TS union (`src/types`) | `domainStatusPresentation` | Legacy alias | RPC activo | UI badge |
|-------|----------|------------------------|----------------------------|--------------|------------|----------|
| `draft` | ✅ | ✅ | ✅ | — | — (create bloqueado) | ✅ |
| `submitted` | ✅ | ✅ | ✅ | — | submit | ✅ |
| `approved` | ✅ | ✅ | ✅ | — | approve | ✅ |
| `rejected` | ✅ | ✅ | ✅ | — | reject | ✅ |
| `partially_fulfilled` | ✅ | ✅ | ✅ | — | dispatch (sync) | ✅ |
| `fulfilled` | ✅ | ✅ | ✅ | — | dispatch (sync) | ✅ |
| `partially_received` | ✅ | ✅ | ✅ | — | receive (sync) | ✅ |
| `received` | ✅ | ✅ | ✅ | — | receive / close_remaining | ✅ |
| `cancelled` | ✅ | ✅ | ✅ | — | **nenhum** | ✅ |
| `pending` | ❌ (migrado) | ❌ | via alias→`submitted` | ✅ | RLS legado / migração antiga | normalizado |
| `completed` | ❌ (migrado→`fulfilled`) | ❌ | ❌ | migração 4b | — | → `draft` se aparecer |

### 2.2 Transfers — valores por camada

| Valor | BD CHECK | TS union | `domainStatusPresentation` | Legacy alias | RPC activo | UI badge |
|-------|----------|--------|----------------------------|--------------|------------|----------|
| `draft` | ✅ | ✅ | ✅ | — | approve cria; dispatch parcial | ✅ |
| `dispatched` | ✅ | ✅ | ✅ | — | dispatch (full) | ✅ |
| `partially_received` | ✅ | ✅ | ✅ | — | receive parcial | ✅ |
| `received` | ✅ | ✅ | ✅ | ✅ | receive full | ✅ |
| `rejected` | ✅ | ✅ | ✅ | — | **nenhum** | ✅ |
| `cancelled` | ✅ | ✅ | ✅ | — | **nenhum** | ✅ |
| `pending` | ❌ | ❌ | via alias→`draft` | ✅ | — | normalizado |
| `confirmed` | ❌ | ❌ | via alias→`received` | ✅ | — | normalizado |

### 2.3 Outros domínios (não confundir)

| Contexto | Valores `pending` | Risco de confusão |
|----------|-------------------|-------------------|
| `import_stock_init` jobs/rows | `pending`, `processing`, `completed` | Baixo — tabela diferente |
| `requisitions` originais (20260109133337) | `pending`, `approved`, `rejected`, `completed` | Histórico pré-canónico |
| `EventType.TRANSFER_CONFIRMED` | Nome legacy | Não é `transfers.status` |

---

## 3. Inconsistências (drift) por categoria

### 3.1 BD ↔ Generated types (`src/integrations/supabase/types.ts`)

| Issue | Severidade | Detalhe |
|-------|------------|---------|
| `requisitions.status: string` | **Alta** | Sem union/enum gerado; TS manual em `src/types` é a única fonte forte no frontend |
| `transfers.status: string` | **Alta** | Idem |
| RPC returns `status: string` | Média | Args/returns não reforçam domínio |

### 3.2 BD ↔ RPCs activos (frontend)

| Issue | Severidade | Detalhe |
|-------|------------|---------|
| `rpc_requisition_fulfill` ainda existe na BD | **Alta** | Caminho paralelo: `approved`→`fulfilled` + movimentos imediatos; **não usado** pelo frontend actual |
| `cancelled` sem RPC | Média | CHECK permite; nenhuma transição documentada/implementada |
| `transfers.rejected/cancelled` sem RPC | Média | Estados no CHECK sem motor |
| Receive com header `draft` | Média | RPC permite receive se `status IN (draft, dispatched, partially_received)` e `sum(dispatched)>0` — cabeçalho `draft` com linhas já despachadas |
| Dispatch parcial → header `draft` | **Info** | Intencional no RPC; pode confundir analytics “in transit” |

### 3.3 BD ↔ Migrations históricas

| Issue | Severidade | Detalhe |
|-------|------------|---------|
| `phase4b` CHECK antigo (6 estados) | Baixa | Substituído por `20260504140000` |
| `enforce_requisition_status_transition` antigo (grafo fixo) | Baixa | Substituído por trigger safety-only (`20260513120000`) |
| RLS `r.status = 'pending'` | Média | `20260115124358`, `20260117094200` — pode estar obsoleto se políticas não foram dropadas |
| `rpc_requisition_approve` (phase2) usa `pending` | Baixa | Função sobrescrita por `20260508142000` / `20260520130000` |

### 3.4 TypeScript ↔ Frontend

| Issue | Severidade | Detalhe |
|-------|------------|---------|
| Duplicado `DashboardStats` | Média | `src/types/index.ts` tem `pending_transfers`; `src/lib/stockStore.ts` **não** — dashboard usa contadores separados |
| `normalize*Status` desconhecido → `draft` | **Alta** | Mascara drift silenciosamente (`domainStatusPresentation.ts`) |
| `OPEN_REQUISITION_STATUSES` omite `fulfilled`, `received` | Info | Intencional; stats `open` ≠ “não terminal” |
| `IN_TRANSIT_TRANSFER_STATUSES` inclui `draft` | Média | Conta transfers ainda não despachadas como “em trânsito” |
| `backupStore` cast `status as Requisition['status']` | Média | Sem normalização |

### 3.5 UI / Analytics

| Issue | Severidade | Detalhe |
|-------|------------|---------|
| `RequisitionsPage` cards: só Total, Submitted, Approved, Fulfilled | Média | `partially_*`, `received`, `rejected`, `cancelled` só no counter interno/stats object |
| Sem acção UI para `cancelled` | Média | Badge existe; sem fluxo |
| Sem acção para `transfer.rejected/cancelled` | Média | Badge/tab existe; sem RPC |
| `EventType` usa `TRANSFER_CONFIRMED`, `REQUISITION_FULFILLED` | Baixa | Nomenclatura pré-Phase 3; não alinhada 1:1 com status actuais |
| Dashboard: `submitted` + `getInTransitTransfersCountAsync` | ✅ | Alinhado canónico |

### 3.6 Stores / Guards

| Ficheiro | Padrão | Notas |
|----------|--------|-------|
| `requisitionStore.ts` | `normalize` + RPC | Stats por status canónico ✅ |
| `transferStore.ts` | `normalize` + `canDispatch/Receive` | Receive permite `draft` (alinha RPC) |
| `RequisitionDetailPage` | `===` guards | Falta `received` em close? CLOSE inclui partially_* + fulfilled, não `received` ✅ |
| `transferStore` | `getPendingTransfersCountAsync` alias | Nome legacy; query usa `IN_TRANSIT` |

---

## 4. Estados mortos / legacy

| Estado / artefacto | Onde aparece | Activo? |
|--------------------|--------------|---------|
| `pending` (requisition) | Migração 4b, RLS antigas, alias TS | Dados migrados; alias UI |
| `completed` (requisition) | Migração 4b → `fulfilled` | Não |
| `confirmed` (transfer) | Alias TS → `received` | Só leitura legacy |
| `pending` (transfer) | Alias TS → `draft` | Só leitura legacy |
| `rpc_requisition_fulfill` | 5+ migrations, types.ts | **BD sim / UI não** |
| `TRANSFER_CONFIRMED` event | `EventType` | Semântica antiga |
| `pending_transfers` em `types/index.ts` | Interface morta? | Não usada por `stockStore` |
| `transfers.rejected/cancelled` | CHECK BD | Sem motor |

---

## 5. Ficheiros afectados (inventário)

### 5.1 Fonte de verdade / registry (parcial)

- `src/types/index.ts` — unions canónicas
- `src/lib/domainStatusPresentation.ts` — **registry de facto** (presentation + aliases + métricas)

### 5.2 Stores

- `src/lib/requisitionStore.ts`
- `src/lib/transferStore.ts`
- `src/lib/backupStore.ts`
- `src/lib/stockStore.ts` (dashboard metrics, não status union)

### 5.3 UI

- `src/pages/requisitions/RequisitionsPage.tsx`
- `src/pages/requisitions/RequisitionDetailPage.tsx`
- `src/pages/transfers/TransfersPage.tsx`
- `src/pages/transfers/TransferDetailPage.tsx`
- `src/pages/dashboard/DashboardPage.tsx`
- `src/components/domain/RequisitionStatusBadge.tsx`
- `src/components/domain/TransferStatusBadge.tsx`

### 5.4 Generated types

- `src/integrations/supabase/types.ts` (`requisitions`, `transfers`, RPC signatures)

### 5.5 SQL / Migrations (authority)

- `20260504120000` — criação transfers + CHECK inicial
- `20260504140000` — CHECK canónico final
- `20260508142000` — submit/approve
- `20260511092000` — reject
- `20260512085100` — close_remaining
- `20260512110600` / `20260520120000` — dispatch/receive (+ ledger)
- `20260513120000` — trigger safety + `rpc_requisition_fulfill` (legacy path)
- `20260520130000` — approve source/target fix
- `20260128120000` — migração pending/completed + trigger antigo (histórico)

### 5.6 Tests

- `supabase/tests/phase43_transfer_operational_integrity_test.sql`

### 5.7 Hooks

- Nenhum hook de domínio de status (apenas `use-toast`, `use-mobile`)

### 5.8 Edge functions

- Nenhuma encontrada

---

## 6. Unions divergentes

| Camada A | Camada B | Divergência |
|----------|----------|-------------|
| PostgreSQL CHECK requisitions (9) | TS `RequisitionStatus` (9) | **Alinhado** |
| PostgreSQL CHECK transfers (6) | TS `TransferStatus` (6) | **Alinhado** |
| Supabase `Row.status` | TS unions | **`string` vs union** |
| `phase4b` CHECK antigo (6 sem partials) | CHECK actual | Histórico |
| `OPEN_REQUISITION_STATUSES` (6) | Todos os não-terminais (8) | Subconjunto intencional |
| `IN_TRANSIT_TRANSFER_STATUSES` | “Em trânsito” negócio | Inclui `draft` |

---

## 7. Possíveis bugs causados por drift

| # | Bug potencial | Causa |
|---|---------------|-------|
| 1 | Contagem “em trânsito” inflada | `IN_TRANSIT` inclui `draft` sem movimento |
| 2 | Status desconhecido mostra “Rascunho” | `normalize*Status` fallback `draft` |
| 3 | Chamada manual a `rpc_requisition_fulfill` contorna transfer engine | RPC legacy na BD |
| 4 | Dados `pending` em DB antiga aparecem como Submetida | Alias — OK se migrado |
| 5 | `confirmed` transfer lido como Recebida | Alias pode ocultar estado intermédio real |
| 6 | Receive com badge “Rascunho” no header | Dispatch parcial + regra de status header |
| 7 | Stats `open` não inclui `approved` pós-dispatch? | Inclui `approved` — OK |
| 8 | RLS antiga com `pending` bloqueia leitura | Se política ainda activa |
| 9 | Tipos RPC não impedem status inválido em runtime | `string` loose |

---

## 8. Switch statements / guards incompletos

Não há `switch(status)` extensivos; o padrão é `===` e `includes()`.

| Local | Cobertura | Gap |
|-------|-----------|-----|
| `REQUISITION_STATUS_PRESENTATION` | 9/9 | Completo para badge |
| `TRANSFER_STATUS_PRESENTATION` | 6/6 | Completo para badge |
| `RequisitionDetailPage` actions | `draft`, `submitted`, CLOSE set | Sem ramo `rejected`/`received` read-only OK |
| `transferStore.canDispatch` | `draft`, `dispatched` | Não verifica `rejected/cancelled` |
| `transferStore.canReceive` | `draft`, `dispatched`, `partially_received` | Não exclui `rejected/cancelled/received` explicitamente |
| `normalize*Status` default | cai em `draft` | **Incompleto para valores inválidos** — deveria flagged/unknown |

---

## 9. Filtros / tabs inconsistentes

| UI | Mecanismo | Consistência |
|----|-----------|-------------|
| Requisitions filtros | `REQUISITION_STATUS_FILTER_OPTIONS` (todos os 9) | ✅ |
| Transfers tabs | `TRANSFER_STATUS_TAB_OPTIONS` (all + 6) | ✅ |
| Dashboard requisitions | hardcoded `submitted` | ✅ canónico |
| Dashboard transfers | `getInTransitTransfersCountAsync` | ⚠️ inclui `draft` |
| Requisitions stats cards | subset 4 métricas | ⚠️ incompleto vs stats object |

---

## 10. Status sem badge/label

Todos os valores em `RequisitionStatus` e `TransferStatus` têm entrada em `*_STATUS_PRESENTATION`.

**Gap:** valores **inválidos** ou **legacy não mapeados** (`completed`, typos) recebem label “Desconhecido” via fallback parcial (só quando passam por `get*Presentation`; `normalize` mapeia para `draft` antes).

---

## 11. RPCs — transições e consistência

### 11.1 Requisitions (motor activo UI)

| RPC | From (guard) | To (SET) | Sync transfer/requisition items |
|-----|--------------|----------|--------------------------------|
| `rpc_requisition_submit` | `draft` | `submitted` | — |
| `rpc_requisition_approve` | `submitted` | `approved` | cria `transfers` draft + items |
| `rpc_requisition_reject` | `submitted` | `rejected` | — |
| `rpc_requisition_close_remaining` | `partially_fulfilled`, `fulfilled`, `partially_received` | `received` | — |
| `rpc_transfer_dispatch` | — | req: `partially_fulfilled`/`fulfilled` | qty dispatched |
| `rpc_transfer_receive` | — | req: `partially_received`/`received` | qty received |

### 11.2 Requisitions (legacy na BD, não UI)

| RPC | From | To | Conflito |
|-----|------|-----|----------|
| `rpc_requisition_fulfill` | `approved` | `fulfilled` | Bypass transfer lifecycle; movimentos directos |

### 11.3 Transfers

| RPC | Header status logic | Conflito |
|-----|---------------------|----------|
| `rpc_transfer_dispatch` | `draft` se parcial; `dispatched` se full | OK com partials |
| `rpc_transfer_receive` | `partially_received` / `received` | OK |

### 11.4 Transições **não implementadas**

| Transição | BD permite? | RPC? | UI? |
|-----------|-------------|------|-----|
| → `cancelled` (req/transfer) | ✅ | ❌ | ❌ |
| → `rejected` (transfer) | ✅ | ❌ | ❌ |
| `approved` → `partially_fulfilled` directo | ❌ | só via dispatch | ✅ |

---

## 12. Modelo de workflow canónico (as-is)

```mermaid
stateDiagram-v2
  direction LR
  state "Requisition" as R {
    [*] --> draft
    draft --> submitted: submit
    submitted --> approved: approve
    submitted --> rejected: reject
    approved --> partially_fulfilled: dispatch partial
    approved --> fulfilled: dispatch full
    partially_fulfilled --> partially_received: receive partial
    partially_fulfilled --> received: receive full / close
    fulfilled --> partially_received: receive partial
    fulfilled --> received: receive full / close
    partially_received --> received: close_remaining
  }
  state "Transfer" as T {
    [*] --> t_draft: approve
    t_draft --> t_dispatched: dispatch full
    t_draft --> t_draft: dispatch partial
    t_dispatched --> t_partial: receive partial
    t_dispatched --> t_received: receive full
    t_partial --> t_received: receive full
  }
```

---

## 13. Plano de cleanup (fases sugeridas)

### Phase S1 — Contract hardening (sem mudar workflow)

1. Regenerar `types.ts`; adicionar tipos derivados `Tables<'requisitions'>['status']` branded ou const arrays exportados.
2. Substituir `normalize` fallback `draft` por `unknown` + log/telemetry + badge “Estado inválido”.
3. Remover/deprecar `DashboardStats.pending_transfers` de `types/index.ts` ou alinhar com dashboard.
4. Documentar `OPEN_REQUISITION` e `IN_TRANSIT` como métricas de produto.

### Phase S2 — SQL / RPC hygiene

1. `REVOKE` ou wrap `rpc_requisition_fulfill` com guard que force uso do transfer engine.
2. Migração de limpeza: `pending`/`completed`/`confirmed` residual em dados.
3. Auditar RLS antigas (`status = 'pending'`) e dropar/reescrever.
4. `VALIDATE CONSTRAINT chk_transfers_source_target_distinct` quando dados limpos.

### Phase S3 — UI / analytics alignment

1. Requisitions stats cards ↔ todos os contadores de `RequisitionStats`.
2. Renomear métricas: `inTransit` vs `awaitingDispatch` (excluir `draft` opcional).
3. Event types alinhados a status canónicos (ou marcar legacy).

### Phase S4 — Estados terminais opcionais

1. RPC `cancel` / `transfer_reject` **só se** produto exigir — senão remover do CHECK.

---

## 14. Proposta — Registry canónico centralizado

**Objectivo:** uma única exportação usada por TS, UI, stores e validação runtime.

### 14.1 Ficheiro proposto: `src/domain/statusRegistry.ts`

```ts
// Conceito — não implementado nesta auditoria
export const REQUISITION_STATUS = [
  'draft','submitted','approved','rejected',
  'partially_fulfilled','fulfilled','partially_received','received','cancelled',
] as const;
export type RequisitionStatus = typeof REQUISITION_STATUS[number];

export const TRANSFER_STATUS = [
  'draft','dispatched','partially_received','received','rejected','cancelled',
] as const;
export type TransferStatus = typeof TRANSFER_STATUS[number];

export const REQUISITION_STATUS_DB_CHECK = REQUISITION_STATUS; // assert equal
export const TRANSFER_STATUS_DB_CHECK = TRANSFER_STATUS;

export const LEGACY_STATUS_ALIASES = { ... } as const;

export const REQUISITION_TRANSITIONS = {
  submit: { from: ['draft'], to: 'submitted' },
  approve: { from: ['submitted'], to: 'approved' },
  // ...
} as const;
```

### 14.2 Regras do registry

| Regra | Descrição |
|-------|-----------|
| R1 | `src/types` re-exporta do registry (não duplicar unions) |
| R2 | `domainStatusPresentation` importa labels/icons do registry |
| R3 | CI test: arrays TS === CHECK SQL (query `pg_constraint`) |
| R4 | `isRequisitionStatus(x)` type guard com aliases |
| R5 | Proibido `as RequisitionStatus` em stores (usar guard) |
| R6 | Métricas (`OPEN_*`, `IN_TRANSIT_*`) vivam no registry com comentário de negócio |

### 14.3 Teste de contrato SQL

```sql
-- pg_constraint def deve parsear para mesmo set que REQUISITION_STATUS
SELECT conname, pg_get_constraintdef(oid)
FROM pg_constraint
WHERE conname IN ('requisitions_status_check','transfers_status_check');
```

---

## 15. Recomendações antes de produção

1. Correr `rpc_run_operational_integrity_checks()` após deploy 4.2/4.3.
2. Inventariar chamadas a `rpc_requisition_fulfill` na BD (pg_stat / logs).
3. Confirmar zero rows com `status NOT IN (...canónico...)`.
4. Validar transfers com `source = target` (view `v_integrity_transfer_invalid_logistics`).
5. Treinar UI: “Cumprida” = expedida; “Recebida” = recepção confirmada.

---

## 16. Resumo executivo

| Dimensão | Estado |
|----------|--------|
| CHECK BD vs TS unions | **Alinhados (9 + 6)** |
| Supabase generated types | **Fracos (`string`)** |
| Registry UI (`domainStatusPresentation`) | **Bom — mas duplicado vs `types`** |
| RPC motor UI | **Coerente (submit/approve/reject/dispatch/receive/close)** |
| RPC legacy | **`rpc_requisition_fulfill` ainda perigoso** |
| Estados sem motor | **`cancelled`, `transfer.rejected`** |
| Normalização | **Mascara erros → `draft`** |
| Analytics | **`IN_TRANSIT` inclui draft** |

**Conclusão:** O domínio canónico está **estável no CHECK e no frontend activo**, mas ainda há **drift de contrato** (`string` gerado, normalização permissiva, RPC legacy, métricas ambíguas) que justifica o registry centralizado e cleanup S1–S3 sem alterar o workflow de negócio.
