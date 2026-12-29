/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect } from 'react';
import { motion } from 'motion/react';
import {
  Sparkles,
  X,
  Check,
  RefreshCcw,
  ArrowRight,
  MapPin,
  TrendingUp,
  CheckCircle2,
} from 'lucide-react';
import { cleanFilialName, formatFullCurrency } from '../utils/processFile';
import {
  PurchaseSweepCandidate,
  analyzePurchaseCartSweep,
  getRegionLabel,
  formatMonths,
} from '../utils/transferIntelligence';

export interface PurchaseSweepModalProps {
  purchaseItems: any[];
  inventoryRecords: any[];
  cartItems: Record<string, { item: any; qty: number; sourceFilial?: string; reason?: string }>;
  filterAno?: string;
  onClose: () => void;
  onApplySweep: (selectedCandidates: PurchaseSweepCandidate[]) => void;
}

export function PurchaseSweepModal({
  purchaseItems,
  inventoryRecords,
  cartItems,
  filterAno,
  onClose,
  onApplySweep,
}: PurchaseSweepModalProps) {
  const [includeOtherRegion, setIncludeOtherRegion] = useState(false);

  const sweep = useMemo(
    () =>
      analyzePurchaseCartSweep(
        purchaseItems,
        inventoryRecords,
        cartItems,
        filterAno,
        includeOtherRegion
      ),
    [purchaseItems, inventoryRecords, cartItems, filterAno, includeOtherRegion]
  );

  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);

  useEffect(() => {
    setSelectedKeys(sweep.candidates.map((c) => c.cartKey));
  }, [sweep.candidates.length, includeOtherRegion]);

  const toggleKey = (key: string) => {
    setSelectedKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const selectedCandidates = useMemo(
    () => sweep.candidates.filter((c) => selectedKeys.includes(c.cartKey)),
    [sweep.candidates, selectedKeys]
  );

  const selectedStats = useMemo(() => {
    return {
      count: selectedCandidates.length,
      units: selectedCandidates.reduce((acc, c) => acc + c.plan.totalTransferQty, 0),
      savings: selectedCandidates.reduce((acc, c) => acc + c.plan.totalSavingsValue, 0),
      semGiro: selectedCandidates.reduce((acc, c) => acc + c.plan.semGiroUnitsRescued, 0),
    };
  }, [selectedCandidates]);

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
        className="bg-brand-container border border-brand-border w-full max-w-4xl max-h-[88vh] overflow-hidden rounded-[2rem] shadow-2xl flex flex-col premium-glass"
      >
        {/* Header */}
        <div className="px-6 py-5 border-b border-brand-border bg-emerald-500/[0.06] flex justify-between items-start gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 bg-brand-green/15 rounded-2xl flex items-center justify-center border border-brand-green/30">
              <Sparkles className="w-5 h-5 text-brand-green" />
            </div>
            <div>
              <h3 className="text-base font-black text-brand-text-primary dark:text-white uppercase tracking-tight">
                Varredura de Sobras na Rede (Pré-Compra)
              </h3>
              <p className="text-[11px] text-brand-text-secondary font-medium mt-0.5">
                Analisamos seu carrinho de compras respeitando prioridade regional (SP × MG), cobertura das doadoras e reservas da sessão.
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

        {/* Summary & Controls */}
        <div className="px-6 py-4 border-b border-brand-border/50 bg-black/[0.015] dark:bg-white/[0.02] flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4">
            <div className="px-3.5 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25">
              <div className="text-[8px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400 font-mono">
                Economia Selecionada
              </div>
              <div className="text-sm font-black text-emerald-600 dark:text-emerald-400 font-mono tabular-nums">
                {selectedStats.savings > 0
                  ? formatFullCurrency(selectedStats.savings)
                  : `${selectedStats.units.toLocaleString('pt-BR')} un.`}
              </div>
            </div>
            <div className="px-3.5 py-2 rounded-xl bg-brand-blue/10 border border-brand-blue/20">
              <div className="text-[8px] font-black uppercase tracking-wider text-brand-blue font-mono">
                Itens Otimizáveis
              </div>
              <div className="text-sm font-black text-brand-blue font-mono">
                {selectedStats.count} / {sweep.optimizableCount}
              </div>
            </div>
            {selectedStats.semGiro > 0 && (
              <div className="px-3.5 py-2 rounded-xl bg-amber-500/10 border border-amber-500/25">
                <div className="text-[8px] font-black uppercase tracking-wider text-amber-600 dark:text-amber-400 font-mono">
                  Sem Giro Resgatado
                </div>
                <div className="text-sm font-black text-amber-600 dark:text-amber-400 font-mono">
                  {selectedStats.semGiro.toLocaleString('pt-BR')} un.
                </div>
              </div>
            )}
          </div>

          <label className="flex items-center gap-2 text-[10px] font-black uppercase tracking-wider text-brand-text-primary dark:text-white cursor-pointer select-none px-3 py-2 rounded-xl border border-brand-border/60 bg-white/50 dark:bg-black/30">
            <input
              type="checkbox"
              checked={includeOtherRegion}
              onChange={(e) => setIncludeOtherRegion(e.target.checked)}
              className="w-3.5 h-3.5 rounded accent-brand-green cursor-pointer"
            />
            <span>Incluir outra região (além de SP × MG)</span>
          </label>
        </div>

        {/* Candidate List */}
        <div className="p-6 overflow-y-auto flex-1 space-y-3 custom-scrollbar">
          {sweep.candidates.length === 0 ? (
            <div className="py-16 text-center space-y-2 opacity-70">
              <CheckCircle2 className="w-12 h-12 mx-auto text-brand-green" />
              <p className="text-sm font-black uppercase text-brand-text-primary dark:text-white">
                Seu pedido de compras já está otimizado!
              </p>
              <p className="text-xs text-brand-text-secondary max-w-md mx-auto">
                {includeOtherRegion
                  ? 'Não há sobra segura disponível em nenhuma outra filial para os itens deste pedido.'
                  : 'Não encontramos sobras seguras na mesma região (SP × MG). Ative "Incluir outra região" acima se desejar avaliar transferências inter-regionais.'}
              </p>
            </div>
          ) : (
            sweep.candidates.map((cand) => {
              const isSelected = selectedKeys.includes(cand.cartKey);
              return (
                <div
                  key={cand.cartKey}
                  onClick={() => toggleKey(cand.cartKey)}
                  className={`p-4 rounded-2xl border transition-all cursor-pointer ${
                    isSelected
                      ? 'border-brand-green bg-brand-green/[0.05] dark:bg-brand-green/[0.08]'
                      : 'border-brand-border/50 dark:border-white/10 opacity-65 hover:opacity-100'
                  }`}
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                          isSelected
                            ? 'border-brand-green bg-brand-green text-white'
                            : 'border-brand-border'
                        }`}
                      >
                        {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-black text-brand-text-primary dark:text-white uppercase line-clamp-1">
                            {cand.purchaseItem.desc}
                          </span>
                          <span className="text-[9px] font-mono text-brand-text-secondary">
                            #{cand.purchaseItem.cod}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mt-1 text-[10px] font-bold text-brand-text-secondary">
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-brand-blue" />
                            Destino: <strong className="text-brand-text-primary dark:text-white">{cleanFilialName(cand.purchaseItem.filial)}</strong> ({getRegionLabel(cand.targetRegion)})
                          </span>
                          <span>•</span>
                          <span>
                            Pedido atual: <strong className="text-brand-red font-mono">{cand.requestedQty} {cand.purchaseItem.un || 'UN'}</strong>
                          </span>
                        </div>

                        {/* Donors breakdown */}
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          {cand.plan.allocations.map((alloc, i) => (
                            <span
                              key={i}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[9px] font-mono font-bold bg-white dark:bg-black/40 border border-brand-green/30 text-brand-text-primary dark:text-white"
                            >
                              <span className="text-brand-green font-black">
                                {alloc.donor.filialClean} ({getRegionLabel(alloc.donor.region)})
                              </span>
                              <span>→ +{alloc.qty}</span>
                              <span className="text-brand-text-secondary opacity-70">
                                (Cob. {formatMonths(alloc.donorSim.beforeMonths)}
                                <ArrowRight className="w-2.5 h-2.5 inline mx-0.5" />
                                {formatMonths(alloc.donorSim.afterMonths)})
                              </span>
                              {alloc.donor.isSemGiro && (
                                <span className="px-1 py-0.2 bg-brand-green text-white text-[7px] font-black rounded uppercase">
                                  SEM GIRO
                                </span>
                              )}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Right side impact */}
                    <div className="text-left md:text-right shrink-0 pl-8 md:pl-0">
                      <div className="text-[11px] font-black font-mono text-brand-green">
                        Transferir {cand.plan.totalTransferQty.toLocaleString('pt-BR')} {cand.purchaseItem.un || 'UN'}
                      </div>
                      <div className="text-[10px] font-bold font-mono text-brand-text-secondary">
                        {cand.plan.remainingPurchaseQty > 0
                          ? `Comprar só ${cand.plan.remainingPurchaseQty.toLocaleString('pt-BR')} un.`
                          : 'Compra zerada (100% atendido)'}
                      </div>
                      {cand.plan.totalSavingsValue > 0 && (
                        <div className="text-[10px] font-black text-emerald-600 dark:text-emerald-400 font-mono mt-0.5 inline-flex items-center gap-1">
                          <TrendingUp className="w-3 h-3" /> {formatFullCurrency(cand.plan.totalSavingsValue)}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-black/[0.02] dark:bg-black/30 border-t border-brand-border flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl border border-brand-border text-[10px] font-black uppercase tracking-wider text-brand-text-secondary hover:text-brand-text-primary cursor-pointer"
          >
            Fechar
          </button>

          {sweep.candidates.length > 0 && (
            <button
              type="button"
              disabled={selectedCandidates.length === 0}
              onClick={() => {
                onApplySweep(selectedCandidates);
                onClose();
              }}
              className="px-6 py-2.5 rounded-xl bg-brand-green text-white text-[10px] font-black uppercase tracking-wider hover:brightness-110 active:scale-95 transition-all shadow-lg shadow-brand-green/25 flex items-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <RefreshCcw className="w-4 h-4" />
              Converter {selectedStats.count} {selectedStats.count === 1 ? 'Item' : 'Itens'} em Transferência
              {selectedStats.savings > 0 ? ` (${formatFullCurrency(selectedStats.savings)})` : ''}
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
}
