/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { cleanFilialName } from './processFile';

export type BranchRegion = 'SP' | 'MG' | 'OUTRA';

const SP_PATTERNS = [
  'MATRIZ',
  'FRANCA',
  'PEDREGULHO',
];

const SP_CODES = new Set(['MAT', 'PED']);

const MG_PATTERNS = [
  'CAPETINGA',
  'CLARAVAL',
  'DELFINOPOLIS',
  'IBIRACI',
  'ITAMOGI',
  'SAO TOMAS',
  'TOMAS DE AQUINO',
];

const MG_CODES = new Set(['CAP', 'CLA', 'DEL', 'IBI', 'ITA', 'STA']);

function stripAccentsUpper(val: string): string {
  return String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
}

const regionCache = new Map<string, BranchRegion>();
const branchKeyCache = new Map<string, string>();
const inventoryByCodCache = new WeakMap<any[], Map<string, any[]>>();

export function getInventoryByCodMap(inventoryRecords: any[]): Map<string, any[]> {
  if (!inventoryRecords || inventoryRecords.length === 0) return new Map();
  let codMap = inventoryByCodCache.get(inventoryRecords);
  if (codMap) return codMap;
  codMap = new Map<string, any[]>();
  for (let i = 0; i < inventoryRecords.length; i++) {
    const rec = inventoryRecords[i];
    if (!rec) continue;
    const key = rec.cod;
    let bucket = codMap.get(key);
    if (!bucket) {
      bucket = [];
      codMap.set(key, bucket);
    }
    bucket.push(rec);
  }
  inventoryByCodCache.set(inventoryRecords, codMap);
  return codMap;
}

/**
 * Classifica a filial em SP ou MG conforme regra operacional:
 * - SP: Matriz (Franca) e Pedregulho
 * - MG: Capetinga, Claraval, Delfinópolis, Ibiraci, Itamogi e São Tomás de Aquino
 */
export function getBranchRegion(filial?: string): BranchRegion {
  if (!filial) return 'OUTRA';
  const cached = regionCache.get(filial);
  if (cached !== undefined) return cached;

  const rawUpper = stripAccentsUpper(filial);
  const cleanedUpper = stripAccentsUpper(cleanFilialName(filial));
  const tokens = rawUpper.split(/[\s\-_/.,()]+/).filter(Boolean);
  const firstCode = rawUpper.split(' - ')[0].trim();

  let result: BranchRegion = 'OUTRA';
  if (
    SP_PATTERNS.some((p) => rawUpper.includes(p) || cleanedUpper.includes(p)) ||
    SP_CODES.has(firstCode) ||
    tokens.some((t) => SP_CODES.has(t))
  ) {
    result = 'SP';
  } else if (
    MG_PATTERNS.some((p) => rawUpper.includes(p) || cleanedUpper.includes(p)) ||
    MG_CODES.has(firstCode) ||
    tokens.some((t) => MG_CODES.has(t))
  ) {
    result = 'MG';
  }

  regionCache.set(filial, result);
  return result;
}

export function isSameRegion(filialA?: string, filialB?: string): boolean {
  const regA = getBranchRegion(filialA);
  const regB = getBranchRegion(filialB);
  if (regA === 'OUTRA' || regB === 'OUTRA') return false;
  return regA === regB;
}

export function getRegionLabel(region: BranchRegion): string {
  if (region === 'SP') return 'SP';
  if (region === 'MG') return 'MG';
  return 'Outra Região';
}

export function normalizeBranchKey(filial?: string): string {
  if (!filial) return 'GERAL';
  const cached = branchKeyCache.get(filial);
  if (cached !== undefined) return cached;
  const key = stripAccentsUpper(cleanFilialName(filial));
  branchKeyCache.set(filial, key);
  return key;
}

export function getReservationKey(cod: string, filial: string): string {
  return `${String(cod || '').trim()}|${normalizeBranchKey(filial)}`;
}

/**
 * Calcula quanto de cada (SKU, Filial Origem) já está comprometido
 * em transferências pendentes no carrinho da sessão atual.
 */
export function computeReservedBySourceMap(
  cartItems: Record<string, { item: any; qty: number; sourceFilial?: string; reason?: string }>
): Record<string, number> {
  const map: Record<string, number> = {};
  if (!cartItems) return map;

  Object.values(cartItems).forEach((entry) => {
    if (!entry || !entry.item || !entry.sourceFilial) return;
    const destKey = normalizeBranchKey(entry.item.filial);
    const srcKey = normalizeBranchKey(entry.sourceFilial);
    if (destKey !== srcKey && entry.qty > 0) {
      const rKey = getReservationKey(entry.item.cod, entry.sourceFilial);
      map[rKey] = (map[rKey] || 0) + Number(entry.qty || 0);
    }
  });

  return map;
}

export function getUnitCost(item: any): number {
  const custo = Number(item?.custo || 0);
  if (custo > 0) return custo;
  const preco = Number(item?.preco || 0);
  if (preco > 0) return preco;
  return 0;
}

export type CoverageRisk = 'SEM_GIRO' | 'SAFE' | 'WARNING' | 'CRITICAL';

export interface CoverageSimulation {
  beforeSaldo: number;
  afterSaldo: number;
  beforeMonths: number;
  afterMonths: number;
  risk: CoverageRisk;
  label: string;
}

/**
 * Simula cobertura antes e depois de uma saída (delta < 0) ou entrada (delta > 0) de estoque.
 */
export function simulateCoverage(
  saldo: number,
  mediaMensal: number,
  deltaQty: number
): CoverageSimulation {
  const safeSaldo = Math.max(0, Number(saldo || 0));
  const safeMedia = Math.max(0, Number(mediaMensal || 0));
  const afterSaldo = Math.max(0, safeSaldo + deltaQty);

  const beforeMonths = safeMedia > 0 ? safeSaldo / safeMedia : safeSaldo > 0 ? 99 : 0;
  const afterMonths = safeMedia > 0 ? afterSaldo / safeMedia : afterSaldo > 0 ? 99 : 0;

  if (deltaQty < 0) {
    // Doadora (saída)
    if (safeMedia === 0) {
      return {
        beforeSaldo: safeSaldo,
        afterSaldo,
        beforeMonths,
        afterMonths,
        risk: 'SEM_GIRO',
        label: 'Sem giro (100% seguro)',
      };
    }
    if (afterMonths < 1.5) {
      return {
        beforeSaldo: safeSaldo,
        afterSaldo,
        beforeMonths,
        afterMonths,
        risk: 'CRITICAL',
        label: 'Risco de desabastecer origem',
      };
    }
    if (afterMonths < 2.5) {
      return {
        beforeSaldo: safeSaldo,
        afterSaldo,
        beforeMonths,
        afterMonths,
        risk: 'WARNING',
        label: 'Cobertura reduzida na origem',
      };
    }
    return {
      beforeSaldo: safeSaldo,
      afterSaldo,
      beforeMonths,
      afterMonths,
      risk: 'SAFE',
      label: 'Seguro na origem',
    };
  }

  // Destino (entrada)
  if (afterMonths >= 2.0 || (safeMedia === 0 && afterSaldo > 0)) {
    return {
      beforeSaldo: safeSaldo,
      afterSaldo,
      beforeMonths,
      afterMonths,
      risk: 'SAFE',
      label: 'Cobertura regularizada',
    };
  }
  if (afterMonths >= 1.0) {
    return {
      beforeSaldo: safeSaldo,
      afterSaldo,
      beforeMonths,
      afterMonths,
      risk: 'WARNING',
      label: 'Cobertura parcial',
    };
  }
  return {
    beforeSaldo: safeSaldo,
    afterSaldo,
    beforeMonths,
    afterMonths,
    risk: 'CRITICAL',
    label: 'Ainda requer reforço',
  };
}

export function formatMonths(months: number): string {
  if (!isFinite(months) || months >= 99) return '∞';
  return `${months.toFixed(1)}m`;
}

export interface DonorBranchOption {
  record: any;
  filial: string;
  filialCode: string;
  filialClean: string;
  region: BranchRegion;
  sameRegion: boolean;
  rawSaldo: number;
  reservedInSession: number;
  netSaldo: number;
  totalMov: number;
  media: number;
  isSemGiro: boolean;
  safeSurplus: number; // Estoque seguro p/ doar mantendo >= 2.5m na origem (ou tudo se Sem Giro)
  unitCost: number;
}

function getAdjustedMovAndMedia(record: any, filterAno?: string): { totalMov: number; media: number; meses: number[] } {
  if (filterAno && record?.mesesByYear && record.mesesByYear[parseInt(filterAno, 10)]) {
    const meses = record.mesesByYear[parseInt(filterAno, 10)] || [];
    const totalMov = meses.reduce((a: number, b: number) => a + (b || 0), 0);
    return { totalMov, media: totalMov / 12, meses };
  }
  if (!filterAno && record?.mesesByYear) {
    const years = Object.keys(record.mesesByYear).map((y) => parseInt(y, 10));
    if (years.length > 0) {
      const sumMeses = Array(12).fill(0);
      years.forEach((yr) => {
        const yrMeses = record.mesesByYear[yr];
        if (yrMeses) {
          for (let m = 0; m < 12; m++) {
            sumMeses[m] += yrMeses[m] || 0;
          }
        }
      });
      const totalMov = sumMeses.reduce((a: number, b: number) => a + (b || 0), 0);
      return { totalMov, media: totalMov / 12, meses: sumMeses };
    }
  }
  const totalMov = Number(record?.total_mov || 0);
  const media = record?.media !== undefined ? Number(record.media) : totalMov / 12;
  return { totalMov, media, meses: record?.meses || [] };
}

/**
 * Retorna todas as filiais potencialmente doadoras para um SKU, já descontando
 * reservas virtuais da sessão e priorizando:
 * 1. Mesma região (SP x MG)
 * 2. Itens Sem Giro (total_mov === 0)
 * 3. Maior excedente seguro / saldo líquido
 */
export function getDonorOptionsForItem(
  targetItem: any,
  inventoryRecords: any[],
  reservedMap: Record<string, number>,
  filterAno?: string,
  onlyPositiveNet: boolean = true
): DonorBranchOption[] {
  if (!targetItem || !inventoryRecords || inventoryRecords.length === 0) return [];

  const codMap = getInventoryByCodMap(inventoryRecords);
  const skuRecords = codMap.get(targetItem.cod);
  if (!skuRecords || skuRecords.length === 0) return [];

  const targetBranchKey = normalizeBranchKey(targetItem.filial);
  const unitCostFallback = getUnitCost(targetItem);

  const options: DonorBranchOption[] = [];

  for (let i = 0; i < skuRecords.length; i++) {
    const rec = skuRecords[i];
    const recBranchKey = normalizeBranchKey(rec.filial);
    if (recBranchKey === targetBranchKey) continue;

    const rawSaldo = Math.max(0, Number(rec.saldo || 0));
    if (rawSaldo <= 0) continue;

    const rKey = getReservationKey(rec.cod, rec.filial);
    const reservedInSession = reservedMap[rKey] || 0;
    const netSaldo = Math.max(0, rawSaldo - reservedInSession);
    if (onlyPositiveNet && netSaldo <= 0) continue;

    const { totalMov, media } = getAdjustedMovAndMedia(rec, filterAno);
    const isSemGiro = totalMov === 0;
    const safeSurplus = isSemGiro
      ? netSaldo
      : Math.max(0, Math.floor(netSaldo - media * 2.5));

    const region = getBranchRegion(rec.filial);
    const sameRegion = isSameRegion(targetItem.filial, rec.filial);
    const unitCost = getUnitCost(rec) || unitCostFallback;

    options.push({
      record: rec,
      filial: rec.filial,
      filialCode: rec.filial.split(' - ')[0].trim(),
      filialClean: cleanFilialName(rec.filial),
      region,
      sameRegion,
      rawSaldo,
      reservedInSession,
      netSaldo,
      totalMov,
      media,
      isSemGiro,
      safeSurplus,
      unitCost,
    });
  }

  options.sort((a, b) => {
    // 1. Mesma região (SP x MG) primeiro
    if (a.sameRegion !== b.sameRegion) return a.sameRegion ? -1 : 1;
    // 2. Sem giro primeiro
    if (a.isSemGiro !== b.isSemGiro) return a.isSemGiro ? -1 : 1;
    // 3. Maior excedente seguro
    if (b.safeSurplus !== a.safeSurplus) return b.safeSurplus - a.safeSurplus;
    // 4. Maior saldo líquido
    return b.netSaldo - a.netSaldo;
  });

  return options;
}

export interface TransferAllocationItem {
  donor: DonorBranchOption;
  qty: number;
  savingsValue: number;
  donorSim: CoverageSimulation;
}

export interface OptimalSplitPlan {
  requestedQty: number;
  allocations: TransferAllocationItem[];
  totalTransferQty: number;
  remainingPurchaseQty: number;
  totalSavingsValue: number;
  semGiroUnitsRescued: number;
  destSimAfterTransferOnly: CoverageSimulation;
  destSimAfterFullPlan: CoverageSimulation;
}

/**
 * Monta automaticamente o plano híbrido ótimo (Transferência + Compra da diferença)
 * respeitando prioridade SP/MG, proteção da doadora e saldo virtual da sessão.
 */
export function buildOptimalSplitPlan(
  targetItem: any,
  requestedQty: number,
  donorOptions: DonorBranchOption[],
  config: { sameRegionOnly?: boolean; respectDonorSafety?: boolean } = {}
): OptimalSplitPlan {
  const { sameRegionOnly = true, respectDonorSafety = true } = config;
  const qtyNeeded = Math.max(1, Math.round(requestedQty || 1));
  const unitCost = getUnitCost(targetItem);

  const eligibleDonors = donorOptions.filter((d) => {
    if (sameRegionOnly && !d.sameRegion) return false;
    const avail = respectDonorSafety ? d.safeSurplus : d.netSaldo;
    return avail > 0;
  });

  let remaining = qtyNeeded;
  const allocations: TransferAllocationItem[] = [];
  let semGiroUnitsRescued = 0;

  for (const donor of eligibleDonors) {
    if (remaining <= 0) break;
    const avail = respectDonorSafety ? donor.safeSurplus : donor.netSaldo;
    const take = Math.min(remaining, avail);
    if (take > 0) {
      const donorSim = simulateCoverage(donor.netSaldo, donor.media, -take);
      const effectiveCost = unitCost || donor.unitCost || 0;
      allocations.push({
        donor,
        qty: take,
        savingsValue: take * effectiveCost,
        donorSim,
      });
      if (donor.isSemGiro) semGiroUnitsRescued += take;
      remaining -= take;
    }
  }

  const totalTransferQty = qtyNeeded - remaining;
  const totalSavingsValue = allocations.reduce((acc, a) => acc + a.savingsValue, 0);
  const destMedia = Number(targetItem?.media || (Number(targetItem?.total_mov || 0) / 12));
  const destSaldo = Number(targetItem?.saldo || 0);

  return {
    requestedQty: qtyNeeded,
    allocations,
    totalTransferQty,
    remainingPurchaseQty: remaining,
    totalSavingsValue,
    semGiroUnitsRescued,
    destSimAfterTransferOnly: simulateCoverage(destSaldo, destMedia, totalTransferQty),
    destSimAfterFullPlan: simulateCoverage(destSaldo, destMedia, qtyNeeded),
  };
}

export interface PurchaseSweepCandidate {
  purchaseItem: any;
  cartKey: string;
  requestedQty: number;
  plan: OptimalSplitPlan;
  targetRegion: BranchRegion;
}

export interface PurchaseSweepSummary {
  candidates: PurchaseSweepCandidate[];
  optimizableCount: number;
  totalUnitsConvertible: number;
  totalRemainingPurchaseUnits: number;
  totalPotentialSavings: number;
  totalSemGiroRescued: number;
}

export const EMPTY_SWEEP_SUMMARY: PurchaseSweepSummary = {
  candidates: [],
  optimizableCount: 0,
  totalUnitsConvertible: 0,
  totalRemainingPurchaseUnits: 0,
  totalPotentialSavings: 0,
  totalSemGiroRescued: 0,
};

/**
 * Varre todos os itens do carrinho de compras em lote, usando reserva virtual incremental
 * para que dois itens/filiais nunca consumam o mesmo saldo da mesma filial doadora.
 */
export function analyzePurchaseCartSweep(
  purchaseItems: any[],
  inventoryRecords: any[],
  cartItems: Record<string, { item: any; qty: number; sourceFilial?: string; reason?: string }>,
  filterAno?: string,
  includeOtherRegion: boolean = false
): PurchaseSweepSummary {
  if (!purchaseItems || purchaseItems.length === 0 || !inventoryRecords || inventoryRecords.length === 0) {
    return EMPTY_SWEEP_SUMMARY;
  }
  const runningReserved = { ...computeReservedBySourceMap(cartItems) };
  const candidates: PurchaseSweepCandidate[] = [];

  for (const pItem of purchaseItems) {
    const reqQty = Math.max(1, Number(pItem.desiredQty || pItem.suggestedPurchase || 1));
    const donors = getDonorOptionsForItem(pItem, inventoryRecords, runningReserved, filterAno, true);

    // Tenta primeiro mesma região; se permitido, também considera outra região
    const plan = buildOptimalSplitPlan(pItem, reqQty, donors, {
      sameRegionOnly: !includeOtherRegion,
      respectDonorSafety: true,
    });

    if (plan.totalTransferQty > 0) {
      // Atualiza reserva virtual incremental para o próximo item da varredura
      plan.allocations.forEach((alloc) => {
        const rKey = getReservationKey(pItem.cod, alloc.donor.filial);
        runningReserved[rKey] = (runningReserved[rKey] || 0) + alloc.qty;
      });

      candidates.push({
        purchaseItem: pItem,
        cartKey: pItem.cartKey || `${pItem.cod}-${pItem.filial}`,
        requestedQty: reqQty,
        plan,
        targetRegion: getBranchRegion(pItem.filial),
      });
    }
  }

  return {
    candidates,
    optimizableCount: candidates.length,
    totalUnitsConvertible: candidates.reduce((acc, c) => acc + c.plan.totalTransferQty, 0),
    totalRemainingPurchaseUnits: candidates.reduce((acc, c) => acc + c.plan.remainingPurchaseQty, 0),
    totalPotentialSavings: candidates.reduce((acc, c) => acc + c.plan.totalSavingsValue, 0),
    totalSemGiroRescued: candidates.reduce((acc, c) => acc + c.plan.semGiroUnitsRescued, 0),
  };
}
