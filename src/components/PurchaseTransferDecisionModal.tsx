/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect } from 'react';
import { motion } from 'motion/react';
import {
  RefreshCcw,
  X,
  Check,
  ShoppingCart,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  MapPin,
  ArrowRight,
  Lock,
  TrendingUp,
} from 'lucide-react';
import { cleanFilialName, formatFullCurrency } from '../utils/processFile';
import {
  DonorBranchOption,
  getBranchRegion,
  getRegionLabel,
  getUnitCost,
  simulateCoverage,
  formatMonths,
  buildOptimalSplitPlan,
} from '../utils/transferIntelligence';

export interface DecisionTransferAction {
  mode: 'optimize' | 'transfer_only' | 'purchase_all';
  allocations: { sourceFilial: string; qty: number; isSemGiro: boolean }[];
  remainingPurchaseQty: number;
  totalSavingsValue: number;
}

export interface PurchaseTransferDecisionModalProps {
  item: any;
  requestedQty: number;
  donorOptions: DonorBranchOption[];
  onClose: () => void;
  onConfirm: (action: DecisionTransferAction) => void;
}

export function PurchaseTransferDecisionModal({
  item,
  requestedQty,
  donorOptions,
  onClose,
  onConfirm,
}: PurchaseTransferDecisionModalProps) {
  const targetRegion = getBranchRegion(item.filial);
  const unitCost = getUnitCost(item);
  const destMedia = Number(item?.media || Number(item?.total_mov || 0) / 12);
  const destSaldo = Number(item?.saldo || 0);

  const [protectDonor, setProtectDonor] = useState<boolean>(true);
  const [showOtherRegion, setShowOtherRegion] = useState<boolean>(() => {
    // Se não houver nenhuma filial na mesma região com saldo, já mostra outra região aberta
    const hasSameRegion = donorOptions.some((d) => d.sameRegion && d.netSaldo > 0);
    return !hasSameRegion;
  });

  // Auto-seleciona o plano ótimo da mesma região ao abrir
  const [selectedFiliais, setSelectedFiliais] = useState<string[]>(() => {
    const initialPlan = buildOptimalSplitPlan(item, requestedQty, donorOptions, {
      sameRegionOnly: true,
      respectDonorSafety: true,
    });
    if (initialPlan.allocations.length > 0) {
      return initialPlan.allocations.map((a) => a.donor.filial);
    }
    // Se mesma região não tem excedente seguro, tenta mesma região com saldo líquido
    const sameRegFallback = buildOptimalSplitPlan(item, requestedQty, donorOptions, {
      sameRegionOnly: true,
      respectDonorSafety: false,
    });
    if (sameRegFallback.allocations.length > 0) {
      return sameRegFallback.allocations.map((a) => a.donor.filial);
    }
    return [];
  });

  // Re-calcula seleção automática quando o usuário alterna "proteger origem" se nada estiver selecionado
  useEffect(() => {
    if (selectedFiliais.length === 0) {
      const plan = buildOptimalSplitPlan(item, requestedQty, donorOptions, {
        sameRegionOnly: !showOtherRegion,
        respectDonorSafety: protectDonor,
      });
      if (plan.allocations.length > 0) {
        setSelectedFiliais(plan.allocations.map((a) => a.donor.filial));
      }
    }
  }, [protectDonor]);

  const sameRegionOptions = useMemo(
    () => donorOptions.filter((d) => d.sameRegion),
    [donorOptions]
  );
  const otherRegionOptions = useMemo(
    () => donorOptions.filter((d) => !d.sameRegion),
    [donorOptions]
  );

  // Calcula alocação viva com base nas filiais selecionadas (na ordem de prioridade)
  const liveAllocation = useMemo(() => {
    let remaining = Math.max(1, requestedQty);
    const orderedSelected = donorOptions.filter((d) => selectedFiliais.includes(d.filial));
    const allocations: {
      donor: DonorBranchOption;
      qty: number;
      savingsValue: number;
      donorSim: ReturnType<typeof simulateCoverage>;
    }[] = [];

    let semGiroUnits = 0;

    orderedSelected.forEach((donor) => {
      if (remaining <= 0) return;
      const cap = protectDonor ? donor.safeSurplus : donor.netSaldo;
      const effectiveCap = cap > 0 ? cap : donor.netSaldo;
      const take = Math.min(remaining, effectiveCap);
      if (take > 0) {
        const donorSim = simulateCoverage(donor.netSaldo, donor.media, -take);
        const effCost = unitCost || donor.unitCost || 0;
        allocations.push({
          donor,
          qty: take,
          savingsValue: take * effCost,
          donorSim,
        });
        if (donor.isSemGiro) semGiroUnits += take;
        remaining -= take;
      }
    });

    const totalTransferQty = Math.max(1, requestedQty) - remaining;
    const totalSavingsValue = allocations.reduce((acc, a) => acc + a.savingsValue, 0);
    const destSimTransferOnly = simulateCoverage(destSaldo, destMedia, totalTransferQty);
    const destSimFullPlan = simulateCoverage(destSaldo, destMedia, requestedQty);
    const hasDonorRisk = allocations.some((a) => a.donorSim.risk === 'CRITICAL');

    return {
      allocations,
      totalTransferQty,
      remainingPurchaseQty: remaining,
      totalSavingsValue,
      semGiroUnits,
      destSimTransferOnly,
      destSimFullPlan,
      hasDonorRisk,
    };
  }, [donorOptions, selectedFiliais, requestedQty, protectDonor, unitCost, destSaldo, destMedia]);

  const toggleFilial = (filial: string) => {
    setSelectedFiliais((prev) =>
      prev.includes(filial) ? prev.filter((f) => f !== filial) : [...prev, filial]
    );
  };

  const renderDonorCard = (opt: DonorBranchOption) => {
    const isSelected = selectedFiliais.includes(opt.filial);
    const alloc = liveAllocation.allocations.find((a) => a.donor.filial === opt.filial);
    const cap = protectDonor ? opt.safeSurplus : opt.netSaldo;
    const simPreview = alloc
      ? alloc.donorSim
      : simulateCoverage(opt.netSaldo, opt.media, -Math.min(requestedQty, cap > 0 ? cap : opt.netSaldo));

    const riskBadgeColor =
      simPreview.risk === 'SEM_GIRO' || simPreview.risk === 'SAFE'
        ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
        : simPreview.risk === 'WARNING'
        ? 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/20'
        : 'text-rose-600 dark:text-rose-400 bg-rose-500/10 border-rose-500/20';

    return (
      <button
        key={opt.filial}
        type="button"
        onClick={() => toggleFilial(opt.filial)}
        className={`w-full text-left p-4 rounded-2xl border transition-all relative overflow-hidden cursor-pointer ${
          isSelected
            ? 'border-brand-green bg-brand-green/[0.06] dark:bg-brand-green/[0.1] shadow-sm'
            : 'border-brand-border/60 dark:border-white/10 hover:border-brand-green/40 hover:bg-black/[0.02] dark:hover:bg-white/[0.03]'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                isSelected
                  ? 'border-brand-green bg-brand-green text-white'
                  : 'border-brand-border bg-transparent'
              }`}
            >
              {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
            </div>

            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-black text-brand-text-primary dark:text-white uppercase tracking-tight">
                  {opt.filialClean}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[8px] font-black uppercase tracking-wider border ${
                    opt.sameRegion
                      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
                      : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25'
                  }`}
                >
                  {opt.sameRegion ? `Mesma Região (${getRegionLabel(opt.region)})` : `Outra Região (${getRegionLabel(opt.region)})`}
                </span>
                {opt.isSemGiro && (
                  <span className="px-1.5 py-0.5 rounded bg-brand-green text-white text-[8px] font-black uppercase tracking-wider">
                    SEM GIRO NA ORIGEM
                  </span>
                )}
                {opt.reservedInSession > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20 text-[8px] font-black uppercase tracking-wider inline-flex items-center gap-1">
                    <Lock className="w-2.5 h-2.5" /> Reservado: {opt.reservedInSession}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-mono text-brand-text-secondary">
                <span>
                  Disponível:{' '}
                  <strong className="text-brand-text-primary dark:text-white">
                    {opt.netSaldo.toLocaleString('pt-BR')} {item.un || 'UN'}
                  </strong>
                </span>
                <span>•</span>
                <span>
                  Excedente seguro:{' '}
                  <strong className="text-brand-green">
                    {opt.safeSurplus.toLocaleString('pt-BR')}
                  </strong>
                </span>
                <span>•</span>
                <span>Mov 12M: {Math.round(opt.totalMov).toLocaleString('pt-BR')}</span>
              </div>

              {/* Simulador Antes x Depois na Doadora */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className={`px-2 py-0.5 rounded-md border text-[9px] font-bold font-mono inline-flex items-center gap-1.5 ${riskBadgeColor}`}>
                  <span>Cobertura origem:</span>
                  <strong>{formatMonths(simPreview.beforeMonths)}</strong>
                  <ArrowRight className="w-2.5 h-2.5" />
                  <strong>{formatMonths(simPreview.afterMonths)}</strong>
                  <span className="opacity-80">({simPreview.label})</span>
                </span>
              </div>
            </div>
          </div>

          {alloc && (
            <div className="text-right shrink-0">
              <div className="text-xs font-black text-brand-green font-mono">
                +{alloc.qty.toLocaleString('pt-BR')} {item.un || 'UN'}
              </div>
              {alloc.savingsValue > 0 && (
                <div className="text-[9px] font-bold text-emerald-600 dark:text-emerald-400 font-mono">
                  Econ. {formatFullCurrency(alloc.savingsValue)}
                </div>
              )}
            </div>
          )}
        </div>
      </button>
    );
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-md"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 16 }}
        onClick={(e) => e.stopPropagation()}
        className="bg-brand-container border border-brand-border w-full max-w-2xl max-h-[90vh] overflow-hidden rounded-[2rem] shadow-2xl flex flex-col premium-glass"
      >
        {/* Header */}
        <div className="px-6 py-5 border-b border-brand-border bg-emerald-500/[0.06] flex justify-between items-start gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 bg-brand-green/15 rounded-2xl flex items-center justify-center border border-brand-green/30 shrink-0">
              <Sparkles className="w-5 h-5 text-brand-green" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-0.5">
                <span className="px-2 py-0.5 bg-brand-green text-white text-[8px] font-black rounded uppercase tracking-widest">
                  ALERTA DE EXCEDENTE NA REDE
                </span>
                <span className="text-[10px] font-mono text-brand-text-secondary font-bold">
                  #{item.cod}
                </span>
              </div>
              <h3 className="text-sm md:text-base font-black text-brand-text-primary dark:text-white uppercase tracking-tight line-clamp-1">
                {item.desc}
              </h3>
              <p className="text-[10px] text-brand-text-secondary font-bold mt-0.5">
                Destino:{' '}
                <strong className="text-brand-text-primary dark:text-white uppercase">
                  {cleanFilialName(item.filial)}
                </strong>{' '}
                <span className="px-1.5 py-0.5 rounded bg-brand-blue/10 text-brand-blue text-[8px] font-black uppercase ml-1">
                  {getRegionLabel(targetRegion)}
                </span>{' '}
                • Necessidade:{' '}
                <strong className="text-brand-blue font-mono">
                  {requestedQty.toLocaleString('pt-BR')} {item.un || 'UN'}
                </strong>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-black/5 dark:hover:bg-white/10 rounded-xl transition-colors text-brand-text-secondary cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 overflow-y-auto flex-1 custom-scrollbar">
          {/* Resumo de Economia + Cobertura Destino (Antes x Depois) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-2xl bg-emerald-500/[0.08] border border-emerald-500/25">
              <div className="text-[9px] font-black text-emerald-600 dark:text-emerald-400 uppercase tracking-wider font-mono flex items-center gap-1">
                <TrendingUp className="w-3 h-3" /> Economia de Caixa
              </div>
              <div className="text-lg font-black text-emerald-600 dark:text-emerald-400 font-mono mt-1 tabular-nums">
                {liveAllocation.totalSavingsValue > 0
                  ? formatFullCurrency(liveAllocation.totalSavingsValue)
                  : `${liveAllocation.totalTransferQty.toLocaleString('pt-BR')} ${item.un || 'UN'}`}
              </div>
              <div className="text-[9px] text-brand-text-secondary font-bold mt-0.5">
                {liveAllocation.totalSavingsValue > 0
                  ? `${liveAllocation.totalTransferQty.toLocaleString('pt-BR')} un. evitadas na compra`
                  : 'Unidades evitadas na compra'}
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-brand-blue/[0.06] border border-brand-blue/20">
              <div className="text-[9px] font-black text-brand-blue uppercase tracking-wider font-mono">
                Divisão Híbrida
              </div>
              <div className="text-xs font-black text-brand-text-primary dark:text-white mt-1.5 space-y-0.5 font-mono">
                <div className="flex justify-between">
                  <span className="text-brand-green">Transferir:</span>
                  <span className="text-brand-green">{liveAllocation.totalTransferQty.toLocaleString('pt-BR')}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-brand-red">Comprar saldo:</span>
                  <span className="text-brand-red">{liveAllocation.remainingPurchaseQty.toLocaleString('pt-BR')}</span>
                </div>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-black/[0.03] dark:bg-white/[0.03] border border-brand-border/50">
              <div className="text-[9px] font-black text-brand-text-secondary uppercase tracking-wider font-mono">
                Cobertura Destino
              </div>
              <div className="flex items-center gap-1.5 mt-1.5 font-mono text-sm font-black text-brand-text-primary dark:text-white">
                <span className="text-brand-red">{formatMonths(liveAllocation.destSimFullPlan.beforeMonths)}</span>
                <ArrowRight className="w-3.5 h-3.5 text-brand-text-secondary" />
                <span className="text-brand-green">
                  {formatMonths(
                    liveAllocation.remainingPurchaseQty > 0
                      ? liveAllocation.destSimFullPlan.afterMonths
                      : liveAllocation.destSimTransferOnly.afterMonths
                  )}
                </span>
              </div>
              <div className="text-[9px] text-brand-text-secondary font-bold mt-0.5">
                Só transf.: {formatMonths(liveAllocation.destSimTransferOnly.afterMonths)}
              </div>
            </div>
          </div>

          {/* Controles de segurança e região */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-black/[0.02] dark:bg-white/[0.03] border border-brand-border/40">
            <label className="flex items-center gap-2 text-[10px] font-bold text-brand-text-primary dark:text-white cursor-pointer select-none">
              <input
                type="checkbox"
                checked={protectDonor}
                onChange={(e) => setProtectDonor(e.target.checked)}
                className="w-3.5 h-3.5 rounded accent-brand-green cursor-pointer"
              />
              <span>Proteger filial doadora (manter ≥ 2,5 meses ou apenas Sem Giro)</span>
            </label>

            {otherRegionOptions.length > 0 && (
              <button
                type="button"
                onClick={() => setShowOtherRegion((prev) => !prev)}
                className="text-[10px] font-black uppercase tracking-wider text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
              >
                {showOtherRegion
                  ? `Ocultar outra região (${otherRegionOptions.length})`
                  : `Ver outra região (${otherRegionOptions.length})`}
              </button>
            )}
          </div>

          {/* Alerta se alguma doadora ficar crítica */}
          {liveAllocation.hasDonorRisk && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-[11px] font-bold flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>
                Atenção: uma das filiais doadoras selecionadas ficará com cobertura abaixo de 1,5 mês após esta saída.
              </span>
            </div>
          )}

          {/* Lista Prioritária: Mesma Região */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-widest text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5 font-mono">
                <MapPin className="w-3.5 h-3.5" />
                Prioridade 1 — Mesma Região ({getRegionLabel(targetRegion)})
              </span>
              <span className="text-[9px] font-mono text-brand-text-secondary">
                {sameRegionOptions.length} {sameRegionOptions.length === 1 ? 'filial' : 'filiais'}
              </span>
            </div>

            {sameRegionOptions.length === 0 ? (
              <div className="p-4 rounded-xl border border-dashed border-brand-border/60 text-center text-[11px] text-brand-text-secondary font-medium">
                Nenhuma filial da mesma região ({getRegionLabel(targetRegion)}) possui saldo disponível para transferência.
              </div>
            ) : (
              <div className="space-y-2">{sameRegionOptions.map(renderDonorCard)}</div>
            )}
          </div>

          {/* Lista Secundária: Outra Região */}
          {showOtherRegion && otherRegionOptions.length > 0 && (
            <div className="space-y-2.5 pt-2 border-t border-brand-border/40">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-widest text-amber-600 dark:text-amber-400 flex items-center gap-1.5 font-mono">
                  <MapPin className="w-3.5 h-3.5" />
                  Prioridade 2 — Outra Região (Transferência Inter-regional)
                </span>
                <span className="text-[9px] font-mono text-brand-text-secondary">
                  {otherRegionOptions.length} {otherRegionOptions.length === 1 ? 'filial' : 'filiais'}
                </span>
              </div>
              <div className="space-y-2">{otherRegionOptions.map(renderDonorCard)}</div>
            </div>
          )}
        </div>

        {/* Footer — 3 Ações Diretas */}
        <div className="px-6 py-4 bg-black/[0.02] dark:bg-black/30 border-t border-brand-border flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() =>
              onConfirm({
                mode: 'purchase_all',
                allocations: [],
                remainingPurchaseQty: requestedQty,
                totalSavingsValue: 0,
              })
            }
            className="px-4 py-2.5 rounded-xl bg-brand-red/10 text-brand-red border border-brand-red/25 hover:bg-brand-red hover:text-white text-[10px] font-black uppercase tracking-wider transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            Comprar Tudo ({requestedQty})
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {liveAllocation.totalTransferQty > 0 && liveAllocation.remainingPurchaseQty > 0 && (
              <button
                type="button"
                onClick={() =>
                  onConfirm({
                    mode: 'transfer_only',
                    allocations: liveAllocation.allocations.map((a) => ({
                      sourceFilial: a.donor.filial,
                      qty: a.qty,
                      isSemGiro: a.donor.isSemGiro,
                    })),
                    remainingPurchaseQty: 0,
                    totalSavingsValue: liveAllocation.totalSavingsValue,
                  })
                }
                className="px-4 py-2.5 rounded-xl bg-brand-green/10 text-brand-green border border-brand-green/30 hover:bg-brand-green hover:text-white text-[10px] font-black uppercase tracking-wider transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCcw className="w-3.5 h-3.5" />
                Transferir Apenas ({liveAllocation.totalTransferQty})
              </button>
            )}

            <button
              type="button"
              disabled={liveAllocation.totalTransferQty === 0}
              onClick={() =>
                onConfirm({
                  mode: 'optimize',
                  allocations: liveAllocation.allocations.map((a) => ({
                    sourceFilial: a.donor.filial,
                    qty: a.qty,
                    isSemGiro: a.donor.isSemGiro,
                  })),
                  remainingPurchaseQty: liveAllocation.remainingPurchaseQty,
                  totalSavingsValue: liveAllocation.totalSavingsValue,
                })
              }
              className="px-5 py-2.5 rounded-xl bg-brand-green text-white text-[10px] font-black uppercase tracking-wider hover:brightness-110 active:scale-95 transition-all shadow-lg shadow-brand-green/25 flex items-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ShieldCheck className="w-4 h-4" />
              {liveAllocation.remainingPurchaseQty > 0
                ? `Otimizar: Transf. ${liveAllocation.totalTransferQty} + Comprar ${liveAllocation.remainingPurchaseQty}`
                : `Transferir Tudo (${liveAllocation.totalTransferQty})`}
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
