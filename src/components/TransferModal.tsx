/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import { RefreshCcw, X, Package, MapPin, ArrowRight, ShieldAlert, Lock, TrendingUp } from 'lucide-react';
import { motion } from 'motion/react';
import { DashboardData } from '../types';
import { cleanFilialName, formatFullCurrency } from '../utils/processFile';
import { useToast } from './Toast';
import {
  computeReservedBySourceMap,
  getReservationKey,
  getBranchRegion,
  getRegionLabel,
  isSameRegion,
  simulateCoverage,
  formatMonths,
  getUnitCost,
} from '../utils/transferIntelligence';

export interface TransferModalProps {
  item: any;
  initialQty?: number;
  data: DashboardData | null;
  allBranches: { code: string; fullName: string }[];
  onClose: () => void;
  setCartItems: React.Dispatch<React.SetStateAction<Record<string, any>>>;
  cartItems?: Record<string, { item: any; qty: number; sourceFilial?: string; reason?: string }>;
  onOpenTransfers?: () => void;
}

export function TransferModal({
  item,
  initialQty,
  data,
  allBranches,
  onClose,
  setCartItems,
  cartItems,
  onOpenTransfers
}: TransferModalProps) {
  const toast = useToast();
  const sourceCode = item.filial ? item.filial.split(' - ')[0].trim() : '';
  const originRegion = getBranchRegion(item.filial);

  const reservedInSession = useMemo(() => {
    const map = computeReservedBySourceMap(cartItems || {});
    return map[getReservationKey(item.cod, item.filial)] || 0;
  }, [cartItems, item.cod, item.filial]);

  const netOriginSaldo = Math.max(0, Number(item.saldo || 0) - reservedInSession);

  const availableDestinations = useMemo(() => {
    return allBranches
      .filter(b => b.code !== sourceCode)
      .sort((a, b) => {
        const sameA = isSameRegion(item.filial, a.fullName);
        const sameB = isSameRegion(item.filial, b.fullName);
        if (sameA !== sameB) return sameA ? -1 : 1;
        const recA = (data?.inventoryRecords || []).find((ir: any) => ir.cod === item.cod && (ir.filial.startsWith(a.code) || cleanFilialName(ir.filial) === cleanFilialName(a.fullName)));
        const recB = (data?.inventoryRecords || []).find((ir: any) => ir.cod === item.cod && (ir.filial.startsWith(b.code) || cleanFilialName(ir.filial) === cleanFilialName(b.fullName)));
        return (recB?.total_mov || 0) - (recA?.total_mov || 0);
      });
  }, [allBranches, sourceCode, item.filial, item.cod, data?.inventoryRecords]);

  const [globalQty, setGlobalQty] = useState<number>(() => {
    if (initialQty && initialQty > 0) return Math.min(initialQty, netOriginSaldo || initialQty);
    return netOriginSaldo > 0 ? netOriginSaldo : 1;
  });

  const [destSelections, setDestSelections] = useState<Record<string, { selected: boolean; qty: number }>>(() => {
    const initial: Record<string, { selected: boolean; qty: number }> = {};
    const defaultQty = initialQty || (netOriginSaldo > 0 ? netOriginSaldo : 1);
    availableDestinations.forEach((b, idx) => {
      initial[b.code] = { selected: idx === 0, qty: idx === 0 ? defaultQty : 0 };
    });
    return initial;
  });

  const handleToggleBranch = (code: string) => {
    setDestSelections(prev => {
      const current = prev[code] || { selected: false, qty: 0 };
      const nextSelected = !current.selected;
      return {
        ...prev,
        [code]: {
          selected: nextSelected,
          qty: nextSelected ? (current.qty > 0 ? current.qty : globalQty) : 0
        }
      };
    });
  };

  const handleBranchQtyChange = (code: string, newQty: number) => {
    setDestSelections(prev => ({
      ...prev,
      [code]: {
        selected: newQty > 0 ? true : (prev[code]?.selected || false),
        qty: Math.max(0, newQty)
      }
    }));
  };

  const handleDistributeEqually = () => {
    const selectedCodes = Object.entries(destSelections).filter(([_, v]) => (v as any).selected).map(([k]) => k);
    if (selectedCodes.length === 0) return;
    const share = Math.max(1, Math.floor(globalQty / selectedCodes.length));
    setDestSelections(prev => {
      const updated = { ...prev };
      selectedCodes.forEach(code => {
        updated[code] = { selected: true, qty: share };
      });
      return updated;
    });
  };

  const totalAllocated = (Object.values(destSelections) as { selected: boolean; qty: number }[]).reduce((acc, v) => acc + (v.selected ? Number(v.qty || 0) : 0), 0);
  const countSelected = Object.values(destSelections).filter((v: any) => v.selected && v.qty > 0).length;
  const originMedia = Number(item.media || (item.total_mov || 0) / 12);
  const originSim = useMemo(() => simulateCoverage(netOriginSaldo, originMedia, -totalAllocated), [netOriginSaldo, originMedia, totalAllocated]);
  const estimatedSavings = totalAllocated * getUnitCost(item);

  const handleConfirmTransfer = () => {
    if (countSelected === 0) {
      toast.warning("Selecione pelo menos uma filial de destino e defina a quantidade.");
      return;
    }

    if (totalAllocated <= 0) {
      toast.warning("A quantidade total a transferir deve ser maior que zero.");
      return;
    }

    const newEntries: Record<string, any> = {};
    const successDetails: string[] = [];

    Object.entries(destSelections).forEach(([code, dataBranch]: [string, any]) => {
      if (dataBranch.selected && dataBranch.qty > 0) {
        const branchObj = availableDestinations.find(b => b.code === code);
        const destFullName = branchObj?.fullName || `${code} - NÚCLEO`;

        const destRecord = (data?.inventoryRecords || []).find(
          (ir: any) => ir.cod === item.cod && (
            ir.filial.startsWith(code) || 
            cleanFilialName(ir.filial) === cleanFilialName(destFullName)
          )
        ) || {
          ...item,
          filial: destFullName,
          saldo: 0,
          total_mov: 0
        };

        const cartKey = `${item.cod}-${destRecord.filial}-${sourceCode}`;
        newEntries[cartKey] = {
          item: {
            ...destRecord,
            sourceSaldo: item.saldo
          },
          qty: dataBranch.qty,
          sourceFilial: item.filial,
          reason: item.total_mov === 0 ? 'Transferência - Item Sem Movimentação' : 'Transferência entre Unidades'
        };

        successDetails.push(`${dataBranch.qty} ${item.un || 'UN'} → Núcleo ${code}`);
      }
    });

    setCartItems(prev => ({
      ...prev,
      ...newEntries
    }));

    toast.success(`Transferência adicionada com sucesso! (${successDetails.join(', ')})`);
    onClose();
    if (onOpenTransfers) {
      onOpenTransfers();
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/70 backdrop-blur-md animate-in fade-in duration-200">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        className="bg-white dark:bg-[#121827] w-full max-w-3xl rounded-[2.5rem] border border-brand-border/40 dark:border-white/10 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        {/* Header */}
        <div className="p-6 bg-brand-green/10 border-b border-brand-border/30 dark:border-white/10 flex justify-between items-start">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-brand-green/20 rounded-2xl flex items-center justify-center border border-brand-green/30 shadow-inner">
              <RefreshCcw className="w-6 h-6 text-brand-green" />
            </div>
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="px-2 py-0.5 bg-brand-green text-white text-[9px] font-black rounded uppercase tracking-wider">
                  SOLICITAR TRANSFERÊNCIA
                </span>
                <span className="text-xs font-mono text-brand-text-secondary font-black">#{item.cod}</span>
              </div>
              <h3 className="text-lg font-black text-brand-text-primary dark:text-white uppercase tracking-tight line-clamp-1">
                {item.desc}
              </h3>
              <p className="text-[10px] text-brand-text-secondary font-bold uppercase tracking-widest mt-0.5">
                Origem do Produto: <span className="text-brand-green font-black">{cleanFilialName(item.filial)}</span>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-black/10 dark:hover:bg-white/10 rounded-xl transition-all text-brand-text-secondary cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1 custom-scrollbar">
          {/* Origin Item Overview Banner */}
          <div className="p-4 bg-brand-bg/60 dark:bg-black/40 rounded-2xl border border-brand-border/30 dark:border-white/5 space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-center">
              <div>
                <span className="text-[8px] font-black text-brand-text-secondary uppercase tracking-widest opacity-60">Saldo Disponível (Sessão)</span>
                <div className="text-lg font-black text-brand-text-primary dark:text-white mt-0.5">{netOriginSaldo.toLocaleString()} {item.un || 'UN'}</div>
                {reservedInSession > 0 && (
                  <div className="text-[8px] font-mono text-purple-600 dark:text-purple-400 inline-flex items-center gap-0.5">
                    <Lock className="w-2.5 h-2.5" /> -{reservedInSession} já reservado
                  </div>
                )}
              </div>
              <div>
                <span className="text-[8px] font-black text-brand-text-secondary uppercase tracking-widest opacity-60">Giro 12M Origem</span>
                <div className="text-lg font-black text-brand-text-primary dark:text-white mt-0.5">{Math.round(item.total_mov || 0).toLocaleString()} {item.un || 'UN'}</div>
              </div>
              <div>
                <span className="text-[8px] font-black text-brand-text-secondary uppercase tracking-widest opacity-60">Região Origem</span>
                <div className="mt-1">
                  <span className="px-2 py-0.5 bg-brand-blue/15 text-brand-blue text-[9px] font-black rounded border border-brand-blue/25 uppercase tracking-widest">
                    {getRegionLabel(originRegion)}
                  </span>
                </div>
              </div>
              <div>
                <span className="text-[8px] font-black text-brand-text-secondary uppercase tracking-widest opacity-60">Cobertura Origem</span>
                <div className={`text-xs font-black font-mono mt-1 flex items-center justify-center gap-1 ${
                  originSim.risk === 'CRITICAL'
                    ? 'text-rose-600 dark:text-rose-400'
                    : originSim.risk === 'WARNING'
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-brand-green'
                }`}>
                  {formatMonths(originSim.beforeMonths)} <ArrowRight className="w-3 h-3" /> {formatMonths(originSim.afterMonths)}
                </div>
                <div className="text-[8px] font-bold opacity-75">{originSim.label}</div>
              </div>
            </div>
            {originSim.risk === 'CRITICAL' && (
              <div className="px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-600 dark:text-rose-400 text-[10px] font-bold flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>Atenção: enviar {totalAllocated} un. deixará a origem com cobertura crítica ({formatMonths(originSim.afterMonths)}).</span>
              </div>
            )}
          </div>

          {/* Preset Global Quantity Adjustment */}
          <div className="bg-white dark:bg-black/20 p-5 rounded-2xl border border-brand-border/30 dark:border-white/5 space-y-3">
            <div className="flex justify-between items-center">
              <label className="text-[10px] font-black text-brand-text-secondary uppercase tracking-widest flex items-center gap-2">
                <Package className="w-3.5 h-3.5 text-brand-green" /> 1. DIGITE OU AJUSTE A QUANTIDADE A TRANSFERIR
              </label>
              <span className="text-[9px] font-bold text-brand-text-secondary opacity-60">
                Estoque disponível: {netOriginSaldo} {item.un || 'UN'}
              </span>
            </div>

            <div className="flex items-center gap-3">
              <div className="flex items-center border border-brand-border dark:border-white/10 rounded-2xl overflow-hidden bg-brand-bg/40 dark:bg-black/40">
                <button
                  type="button"
                  onClick={() => {
                    const next = Math.max(1, globalQty - 1);
                    setGlobalQty(next);
                  }}
                  className="px-4 py-2.5 hover:bg-black/5 dark:hover:bg-white/10 font-black text-brand-green text-sm transition-all cursor-pointer"
                >
                  -
                </button>
                <input
                  type="number"
                  min={1}
                  value={globalQty}
                  onChange={(e) => setGlobalQty(Math.max(1, parseInt(e.target.value) || 1))}
                  className="w-20 text-center font-black text-sm bg-transparent outline-none text-brand-text-primary dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => setGlobalQty(globalQty + 1)}
                  className="px-4 py-2.5 hover:bg-black/5 dark:hover:bg-white/10 font-black text-brand-green text-sm transition-all cursor-pointer"
                >
                  +
                </button>
              </div>

              {/* Quick Presets */}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setGlobalQty(1)}
                  className="px-3 py-1.5 text-[9px] font-black rounded-xl bg-black/5 dark:bg-white/5 hover:bg-brand-green/20 hover:text-brand-green border border-brand-border/20 transition-all uppercase cursor-pointer"
                >
                  1 UN
                </button>
                <button
                  type="button"
                  onClick={() => setGlobalQty(5)}
                  className="px-3 py-1.5 text-[9px] font-black rounded-xl bg-black/5 dark:bg-white/5 hover:bg-brand-green/20 hover:text-brand-green border border-brand-border/20 transition-all uppercase cursor-pointer"
                >
                  5 UN
                </button>
                <button
                  type="button"
                  onClick={() => setGlobalQty(10)}
                  className="px-3 py-1.5 text-[9px] font-black rounded-xl bg-black/5 dark:bg-white/5 hover:bg-brand-green/20 hover:text-brand-green border border-brand-border/20 transition-all uppercase cursor-pointer"
                >
                  10 UN
                </button>
                {item.saldo > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => setGlobalQty(Math.max(1, Math.floor(item.saldo / 2)))}
                      className="px-3 py-1.5 text-[9px] font-black rounded-xl bg-brand-green/10 text-brand-green border border-brand-green/20 hover:bg-brand-green hover:text-white transition-all uppercase cursor-pointer"
                    >
                      50% ({Math.max(1, Math.floor(item.saldo / 2))})
                    </button>
                    <button
                      type="button"
                      onClick={() => setGlobalQty(item.saldo)}
                      className="px-3 py-1.5 text-[9px] font-black rounded-xl bg-brand-green/10 text-brand-green border border-brand-green/20 hover:bg-brand-green hover:text-white transition-all uppercase cursor-pointer"
                    >
                      Tudo ({item.saldo})
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Destination Filiais Selector */}
          <div className="space-y-3">
            <div className="flex justify-between items-center">
              <label className="text-[10px] font-black text-brand-text-secondary uppercase tracking-widest flex items-center gap-2">
                <MapPin className="w-3.5 h-3.5 text-brand-green" /> 2. ESCOLHA PARA QUAIS FILIAIS MANDAR
              </label>
              <button
                type="button"
                onClick={handleDistributeEqually}
                className="text-[9px] font-black text-brand-green hover:underline uppercase tracking-wider flex items-center gap-1 cursor-pointer"
              >
                <RefreshCcw className="w-2.5 h-2.5" /> Dividir igualmente
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[280px] overflow-y-auto pr-1 custom-scrollbar">
              {availableDestinations.map((b) => {
                const destRecord = (data?.inventoryRecords || []).find(
                  (ir: any) => ir.cod === item.cod && (
                    ir.filial.startsWith(b.code) || 
                    cleanFilialName(ir.filial) === cleanFilialName(b.fullName)
                  )
                );
                const destSaldo = destRecord?.saldo || 0;
                const destMov = destRecord?.total_mov || 0;
                const destMedia = Number(destRecord?.media || destMov / 12);
                const isSelected = destSelections[b.code]?.selected || false;
                const currentBranchQty = destSelections[b.code]?.qty || 0;
                const destSim = simulateCoverage(destSaldo, destMedia, isSelected ? currentBranchQty : 0);
                const destRegion = getBranchRegion(b.fullName);
                const sameReg = isSameRegion(item.filial, b.fullName);

                return (
                  <div
                    key={b.code}
                    onClick={() => handleToggleBranch(b.code)}
                    className={`p-4 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                      isSelected
                        ? 'bg-brand-green/10 border-brand-green shadow-md dark:shadow-brand-green/5'
                        : 'bg-brand-bg/40 dark:bg-black/30 border-brand-border/30 dark:border-white/5 hover:border-brand-green/40'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => {}}
                          className="w-4 h-4 rounded text-brand-green focus:ring-brand-green accent-brand-green cursor-pointer shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] font-black text-brand-text-primary dark:text-white uppercase leading-tight">
                              {cleanFilialName(b.fullName)}
                            </span>
                            <span className={`px-1.5 py-0.2 rounded text-[7px] font-black uppercase border ${
                              sameReg
                                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
                                : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25'
                            }`}>
                              {sameReg ? `Mesma Região (${getRegionLabel(destRegion)})` : `Outra Região (${getRegionLabel(destRegion)})`}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 mt-1">
                            <span className="text-[9px] font-bold text-brand-text-secondary opacity-70">
                              Saldo Destino: <b className="text-brand-text-primary dark:text-white">{destSaldo} {item.un || 'UN'}</b>
                            </span>
                            <span className="text-[9px] font-bold text-brand-text-secondary opacity-70">
                              • Giro: <b className="text-brand-text-primary dark:text-white">{Math.round(destMov)}</b>
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Demand Badges */}
                      {destMov > 0 && destSaldo === 0 && (
                        <span className="px-2 py-0.5 bg-brand-red/20 text-brand-red text-[8px] font-black rounded border border-brand-red/30 uppercase tracking-widest shrink-0">
                          ALTA DEMANDA
                        </span>
                      )}
                      {destMov > 0 && destSaldo > 0 && (
                        <span className="px-2 py-0.5 bg-brand-blue/20 text-brand-blue text-[8px] font-black rounded border border-brand-blue/30 uppercase tracking-widest shrink-0">
                          COM GIRO
                        </span>
                      )}
                    </div>

                    {/* Quantity for this specific branch */}
                    {isSelected && (
                      <div className="space-y-2 pt-2 border-t border-brand-green/20" onClick={e => e.stopPropagation()}>
                        <div className="flex items-center justify-between">
                          <span className="text-[9px] font-black text-brand-green uppercase tracking-widest">Qtd a mandar:</span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleBranchQtyChange(b.code, currentBranchQty - 1)}
                              className="w-6 h-6 rounded bg-brand-green/20 text-brand-green font-black text-xs hover:bg-brand-green hover:text-white transition-all flex items-center justify-center cursor-pointer"
                            >
                              -
                            </button>
                            <input
                              type="number"
                              min={1}
                              value={currentBranchQty}
                              onChange={(e) => handleBranchQtyChange(b.code, parseInt(e.target.value) || 0)}
                              className="w-14 text-center text-xs font-black bg-white dark:bg-black/60 border border-brand-green/40 rounded-lg py-0.5 outline-none focus:ring-1 focus:ring-brand-green text-brand-text-primary dark:text-white"
                            />
                            <button
                              type="button"
                              onClick={() => handleBranchQtyChange(b.code, currentBranchQty + 1)}
                              className="w-6 h-6 rounded bg-brand-green/20 text-brand-green font-black text-xs hover:bg-brand-green hover:text-white transition-all flex items-center justify-center cursor-pointer"
                            >
                              +
                            </button>
                          </div>
                        </div>
                        <div className="flex items-center justify-between text-[9px] font-mono text-brand-text-secondary">
                          <span>Cobertura destino:</span>
                          <strong className="text-brand-green">
                            {formatMonths(destSim.beforeMonths)} → {formatMonths(destSim.afterMonths)}
                          </strong>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="p-6 bg-black/[0.03] dark:bg-black/40 border-t border-brand-border/30 dark:border-white/10 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="space-y-0.5">
            <div className="text-xs text-brand-text-secondary font-bold">
              Total a enviar: <b className="text-brand-green font-black text-sm">{totalAllocated} {item.un || 'UN'}</b> para <b className="text-brand-text-primary dark:text-white">{countSelected} filial(ais)</b>
            </div>
            {estimatedSavings > 0 && (
              <div className="text-[10px] font-black font-mono text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                <TrendingUp className="w-3 h-3" /> Economia estimada de compra: {formatFullCurrency(estimatedSavings)}
              </div>
            )}
          </div>

          <div className="flex items-center gap-3 w-full sm:w-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest text-brand-text-secondary hover:bg-black/5 dark:hover:bg-white/5 transition-all border border-brand-border/20 flex-1 sm:flex-initial cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleConfirmTransfer}
              className="px-6 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest text-white bg-brand-green hover:brightness-110 active:scale-95 transition-all shadow-lg shadow-brand-green/20 flex items-center justify-center gap-2 flex-1 sm:flex-initial cursor-pointer"
            >
              <RefreshCcw className="w-4 h-4" /> Confirmar Transferência
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
