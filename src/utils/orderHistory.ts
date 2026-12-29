/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { getUnitCost } from './transferIntelligence';

export const CART_DRAFT_STORAGE_KEY = 'cortex_cart_draft_v1';
export const ORDER_HISTORY_STORAGE_KEY = 'cortex_order_history_v1';
const MAX_HISTORY_ENTRIES = 60;

export interface CartDraftEntry {
  item: any;
  qty: number;
  sourceFilial?: string;
  reason?: string;
}

export interface OrderHistoryItemSnapshot {
  cod: string;
  desc: string;
  filial: string;
  sourceFilial?: string;
  fab?: string;
  num_cat_fab?: string;
  un?: string;
  qty: number;
  saldo: number;
  suggestedPurchase?: number;
  unitCost: number;
  originReason?: string;
  curva?: string;
  statusSignal?: string;
}

export interface OrderHistoryEntry {
  id: string;
  createdAt: string;
  type: 'Compra' | 'Transferencia';
  channel: 'Excel' | 'PDF' | 'WhatsApp' | 'Email';
  targetLabel: string;
  totalItems: number;
  totalUnits: number;
  estimatedValue: number;
  items: OrderHistoryItemSnapshot[];
}

/**
 * Strips heavy nested arrays (mesesByYear) when persisting cart draft so localStorage stays fast and tiny.
 */
function compactItemForStorage(item: any): any {
  if (!item) return item;
  const { mesesByYear, projectedDemand, ...rest } = item;
  return rest;
}

export function loadCartDraft(): Record<string, CartDraftEntry> {
  try {
    const raw = localStorage.getItem(CART_DRAFT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed;
    }
  } catch (err) {
    console.warn('Não foi possível restaurar o rascunho do carrinho:', err);
  }
  return {};
}

export function saveCartDraft(cartItems: Record<string, CartDraftEntry>): void {
  try {
    const keys = Object.keys(cartItems);
    if (keys.length === 0) {
      localStorage.removeItem(CART_DRAFT_STORAGE_KEY);
      return;
    }
    const compact: Record<string, CartDraftEntry> = {};
    for (const k of keys) {
      const entry = cartItems[k];
      if (!entry || !entry.item) continue;
      compact[k] = {
        item: compactItemForStorage(entry.item),
        qty: entry.qty,
        sourceFilial: entry.sourceFilial,
        reason: entry.reason,
      };
    }
    localStorage.setItem(CART_DRAFT_STORAGE_KEY, JSON.stringify(compact));
  } catch (err) {
    console.warn('Falha ao salvar rascunho automático do carrinho:', err);
  }
}

export function loadOrderHistory(): OrderHistoryEntry[] {
  try {
    const raw = localStorage.getItem(ORDER_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.warn('Falha ao carregar histórico de pedidos:', err);
    return [];
  }
}

export function saveOrderHistory(entries: OrderHistoryEntry[]): void {
  try {
    localStorage.setItem(
      ORDER_HISTORY_STORAGE_KEY,
      JSON.stringify(entries.slice(0, MAX_HISTORY_ENTRIES))
    );
  } catch (err) {
    console.warn('Falha ao salvar histórico de pedidos:', err);
  }
}

export function buildOrderHistoryEntry(params: {
  type: 'Compra' | 'Transferencia';
  channel: 'Excel' | 'PDF' | 'WhatsApp' | 'Email';
  targetLabel?: string;
  items: any[];
}): OrderHistoryEntry {
  const snapshots: OrderHistoryItemSnapshot[] = (params.items || []).map((r: any) => {
    const qty = Math.max(1, Number(r.desiredQty ?? r.qty ?? r.suggestedPurchase ?? 1));
    const unitCost = getUnitCost(r);
    return {
      cod: String(r.cod || ''),
      desc: String(r.desc || ''),
      filial: String(r.filial || ''),
      sourceFilial: r.sourceFilial ? String(r.sourceFilial) : undefined,
      fab: r.fab ? String(r.fab) : undefined,
      num_cat_fab: r.num_cat_fab ? String(r.num_cat_fab) : undefined,
      un: r.un ? String(r.un) : 'UN',
      qty,
      saldo: Number(r.saldo || 0),
      suggestedPurchase: Number(r.suggestedPurchase || 0),
      unitCost,
      originReason: r.originReason || r.reason || r.statusSignal || undefined,
      curva: r.curva,
      statusSignal: r.statusSignal,
    };
  });

  const totalUnits = snapshots.reduce((acc, it) => acc + it.qty, 0);
  const estimatedValue = snapshots.reduce((acc, it) => acc + it.qty * it.unitCost, 0);

  const uniqueBranches = Array.from(
    new Set(snapshots.map((it) => it.filial.split(' - ')[0].trim()).filter(Boolean))
  );
  const defaultLabel =
    uniqueBranches.length === 1
      ? uniqueBranches[0]
      : uniqueBranches.length > 1
      ? `${uniqueBranches.length} filiais`
      : 'Geral';

  return {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    createdAt: new Date().toISOString(),
    type: params.type,
    channel: params.channel,
    targetLabel: params.targetLabel || defaultLabel,
    totalItems: snapshots.length,
    totalUnits,
    estimatedValue,
    items: snapshots,
  };
}

export interface RecentOrderBadgeInfo {
  type: 'Compra' | 'Transferencia';
  daysAgo: number;
  qty: number;
  createdAt: string;
}

/**
 * Maps `${cod}-${filial}` -> most recent order/transfer in the last `withinDays` days
 * so buyers see a duplicate-prevention indicator directly in the inventory table.
 */
export function buildRecentOrderedSkuMap(
  history: OrderHistoryEntry[],
  withinDays: number = 7
): Map<string, RecentOrderBadgeInfo> {
  const map = new Map<string, RecentOrderBadgeInfo>();
  const nowMs = Date.now();
  const limitMs = withinDays * 24 * 60 * 60 * 1000;

  for (const entry of history) {
    const ts = new Date(entry.createdAt).getTime();
    if (!ts || nowMs - ts > limitMs) continue;
    const daysAgo = Math.max(0, Math.floor((nowMs - ts) / (24 * 60 * 60 * 1000)));
    for (const it of entry.items) {
      const key = `${it.cod}-${it.filial}`;
      if (!map.has(key)) {
        map.set(key, {
          type: entry.type,
          daysAgo,
          qty: it.qty,
          createdAt: entry.createdAt,
        });
      }
    }
  }
  return map;
}
