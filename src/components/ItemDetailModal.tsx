/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect } from 'react';
import { 
  X, 
  Package, 
  RefreshCcw, 
  Activity, 
  ShoppingCart, 
  Cpu, 
  BarChart2, 
  Zap, 
  PackageSearch, 
  Sparkles, 
  RefreshCw, 
  ShieldCheck,
  ShieldAlert,
  ArrowRight,
  Lock,
  TrendingUp,
  MapPin
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { ResponsiveContainer, AreaChart, Area, CartesianGrid, XAxis, YAxis, Tooltip } from 'recharts';
import { DashboardData } from '../types';
import { cleanFilialName, formatFullCurrency } from '../utils/processFile';
import { useToast } from './Toast';
import { MONTH_NAMES } from './ItemSeasonalityScatterSection';
import {
  computeReservedBySourceMap,
  getDonorOptionsForItem,
  buildOptimalSplitPlan,
  simulateCoverage,
  getBranchRegion,
  getRegionLabel,
  isSameRegion,
  formatMonths,
  getReservationKey,
  getUnitCost,
} from '../utils/transferIntelligence';

export interface ItemDetailModalProps {
  item: any;
  data: DashboardData;
  onClose: () => void;
  theme: 'light' | 'dark';
  selectedFiliais?: string[];
  filterAno?: string;
  addToCart: (item: any, qty: number, sourceFilial?: string, forcePurchase?: boolean, autoSplit?: boolean) => void;
  removeFromCart: (key: string) => void;
  isItemInCart: (cod: string, filial: string) => boolean;
  cartItems: any;
  allBranches?: { code: string; fullName: string }[];
  setCartItems?: React.Dispatch<React.SetStateAction<Record<string, any>>>;
  onOpenTransfers?: () => void;
}

export function ItemDetailModal({ 
  item, 
  data, 
  onClose,
  theme,
  selectedFiliais = [],
  filterAno = '',
  addToCart,
  removeFromCart,
  isItemInCart,
  cartItems,
  allBranches = [],
  setCartItems,
  onOpenTransfers
}: ItemDetailModalProps) {
  const toast = useToast();
  const sourceCode = item.filial ? item.filial.split(' - ')[0].trim() : '';

  const computedAllBranches = useMemo(() => {
    if (allBranches && allBranches.length > 0) return allBranches;
    if (!data?.inventoryRecords) return [];
    const map = new Map<string, string>();
    data.inventoryRecords.forEach((ir: any) => {
      if (!ir.filial) return;
      const code = ir.filial.split(' - ')[0].trim();
      if (code && !map.has(code)) {
        map.set(code, ir.filial);
      }
    });
    return Array.from(map.entries()).map(([code, fullName]) => ({ code, fullName }));
  }, [allBranches, data]);

  const reservedBySourceMap = useMemo(
    () => computeReservedBySourceMap(cartItems || {}),
    [cartItems]
  );

  const originReservedInSession = useMemo(() => {
    return reservedBySourceMap[getReservationKey(item.cod, item.filial)] || 0;
  }, [reservedBySourceMap, item.cod, item.filial]);

  const originNetSaldo = Math.max(0, Number(item.saldo || 0) - originReservedInSession);
  const itemRegion = getBranchRegion(item.filial);

  const availableDestinations = useMemo(() => {
    return computedAllBranches
      .filter(b => b.code !== sourceCode)
      .sort((a, b) => {
        const sameA = isSameRegion(item.filial, a.fullName);
        const sameB = isSameRegion(item.filial, b.fullName);
        if (sameA !== sameB) return sameA ? -1 : 1;
        return a.code.localeCompare(b.code);
      });
  }, [computedAllBranches, sourceCode, item.filial]);

  const [globalTransferQty, setGlobalTransferQty] = useState<number>(() => {
    return item.suggestedPurchase > 0 ? item.suggestedPurchase : (item.saldo > 0 ? item.saldo : 1);
  });

  const [destSelections, setDestSelections] = useState<Record<string, { selected: boolean, qty: number }>>(() => {
    const initial: Record<string, { selected: boolean, qty: number }> = {};
    const defaultQty = item.suggestedPurchase > 0 ? item.suggestedPurchase : (item.saldo > 0 ? item.saldo : 1);
    availableDestinations.forEach((b) => {
      initial[b.code] = { selected: false, qty: defaultQty };
    });
    return initial;
  });

  const handleToggleBranch = (code: string) => {
    setDestSelections(prev => {
      const current = prev[code] || { selected: false, qty: 0 };
      const nextSelected = !current.selected;
      const defaultQty = globalTransferQty > 0 ? globalTransferQty : 1;
      return {
        ...prev,
        [code]: {
          selected: nextSelected,
          qty: nextSelected ? (current.qty > 0 ? current.qty : defaultQty) : 0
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
    const share = Math.max(1, Math.floor(globalTransferQty / selectedCodes.length));
    setDestSelections(prev => {
      const updated = { ...prev };
      selectedCodes.forEach(code => {
        updated[code] = { selected: true, qty: share };
      });
      return updated;
    });
  };

  const totalAllocated = (Object.values(destSelections) as { selected: boolean, qty: number }[]).reduce((acc, v) => acc + (v.selected ? Number(v.qty || 0) : 0), 0);
  const countSelected = Object.values(destSelections).filter((v: any) => v.selected && v.qty > 0).length;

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

    if (setCartItems) {
      setCartItems(prev => ({
        ...prev,
        ...newEntries
      }));
    }

    toast.success(`Transferência adicionada com sucesso! (${successDetails.join(', ')})`);
    onClose();
  };

  const donorOptions = useMemo(() => {
    return getDonorOptionsForItem(
      item,
      data.inventoryRecords || [],
      reservedBySourceMap,
      filterAno,
      true
    );
  }, [data.inventoryRecords, item, reservedBySourceMap, filterAno]);

  const networkOptions = useMemo(() => {
    return donorOptions.map((d) => ({
      ...d.record,
      saldo: d.rawSaldo,
      netSaldo: d.netSaldo,
      reservedInSession: d.reservedInSession,
      total_mov: d.totalMov,
      media: d.media,
      saldoTransferivel: d.safeSurplus > 0 ? d.safeSurplus : d.netSaldo,
      safeSurplus: d.safeSurplus,
      isSemGiro: d.isSemGiro,
      region: d.region,
      sameRegion: d.sameRegion,
      donorOption: d,
    }));
  }, [donorOptions]);

  const chartColors = useMemo(() => ({
    stroke: theme === 'dark' ? "#60a5fa" : "#1d4ed8",
    grid: theme === 'dark' ? "rgba(148, 163, 184, 0.14)" : "rgba(0,0,0,0.08)",
    text: theme === 'dark' ? "#cbd5e1" : "#334155",
    tooltipBg: theme === 'dark' ? "#0f172a" : "#ffffff",
    tooltipText: theme === 'dark' ? "#f8fafc" : "#0f172a"
  }), [theme]);

  const stats = [
    { label: 'Saldo Atual', value: item.saldo.toLocaleString(), sub: item.un, icon: Package, color: 'text-brand-blue' },
    { label: 'Movimento 12M', value: (item.total_mov || 0).toLocaleString(), sub: 'un', icon: RefreshCcw, color: 'text-brand-purple' },
    { label: 'Média Mensal', value: ((item.total_mov || 0) / 12).toFixed(1), sub: 'un/mês', icon: Activity, color: 'text-brand-cyan' },
    { label: 'Necessidade (4m)', value: (item.suggestedPurchase || 0).toLocaleString(), sub: 'sugestão', icon: ShoppingCart, color: 'text-brand-orange' },
    { label: 'Cobertura', value: (item.cobertura || 0).toFixed(1), sub: 'meses', icon: Cpu, color: (item.cobertura || 0) < 1 ? 'text-brand-red' : 'text-brand-green' },
  ];

  const [recommendation, setRecommendation] = useState<string>(item.recommendation || '');
  const [loadingAI, setLoadingAI] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiRetryCount, setAiRetryCount] = useState(0);
  const [selectedBranch, setSelectedBranch] = useState<any>(null);
  const [localQty, setLocalQty] = useState<number>(item.suggestedPurchase || 1);

  const optimalPlan = useMemo(() => {
    const sameRegionPlan = buildOptimalSplitPlan(item, localQty, donorOptions, {
      sameRegionOnly: true,
      respectDonorSafety: true,
    });
    if (sameRegionPlan.totalTransferQty > 0) return { ...sameRegionPlan, scope: 'MESMA_REGIAO' as const };
    const anyRegionPlan = buildOptimalSplitPlan(item, localQty, donorOptions, {
      sameRegionOnly: false,
      respectDonorSafety: true,
    });
    return { ...anyRegionPlan, scope: 'REDE_GERAL' as const };
  }, [item, localQty, donorOptions]);

  const selectedDonorSim = useMemo(() => {
    if (!selectedBranch) return null;
    const take = Math.min(localQty, selectedBranch.netSaldo || selectedBranch.saldo || 0);
    const donorSim = simulateCoverage(selectedBranch.netSaldo ?? selectedBranch.saldo, selectedBranch.media || (selectedBranch.total_mov || 0) / 12, -take);
    const destSim = simulateCoverage(item.saldo || 0, item.media || (item.total_mov || 0) / 12, take);
    const savings = take * (getUnitCost(item) || getUnitCost(selectedBranch));
    return { take, donorSim, destSim, savings };
  }, [selectedBranch, localQty, item]);

  const outgoingOriginSim = useMemo(() => {
    const media = Number(item.media || (item.total_mov || 0) / 12);
    return simulateCoverage(originNetSaldo, media, -totalAllocated);
  }, [originNetSaldo, item.media, item.total_mov, totalAllocated]);

  const handleApplyOptimalPlan = (transferOnly: boolean = false) => {
    if (!setCartItems || optimalPlan.allocations.length === 0) return;
    const myFilial = item.filial.split(' - ')[0];
    setCartItems((prev) => {
      const next = { ...prev };
      optimalPlan.allocations.forEach((alloc) => {
        const srcCode = alloc.donor.filial.split(' - ')[0].trim();
        const cartKey = `${item.cod}-${item.filial}-${srcCode}`;
        next[cartKey] = {
          item: {
            ...item,
            sourceSaldo: alloc.donor.rawSaldo,
          },
          qty: alloc.qty,
          sourceFilial: alloc.donor.filial,
          reason: alloc.donor.isSemGiro
            ? 'Transferência - Sem Giro na Origem'
            : 'Otimização Pré-Compra (Rede)',
        };
      });

      if (!transferOnly && optimalPlan.remainingPurchaseQty > 0) {
        next[`${item.cod}-${item.filial}-AUTO-PURCHASE`] = {
          item,
          qty: optimalPlan.remainingPurchaseQty,
          sourceFilial: myFilial,
          reason: 'Compra complementar (pós-transferência)',
        };
      }
      return next;
    });

    const savingsLabel =
      optimalPlan.totalSavingsValue > 0
        ? ` • Economia: ${formatFullCurrency(optimalPlan.totalSavingsValue)}`
        : '';
    if (!transferOnly && optimalPlan.remainingPurchaseQty > 0) {
      toast.success(
        `Otimizado! Transferência de ${optimalPlan.totalTransferQty} un. + Compra residual de ${optimalPlan.remainingPurchaseQty} un.${savingsLabel}`
      );
    } else {
      toast.success(
        `Transferência de ${optimalPlan.totalTransferQty} un. adicionada com sucesso!${savingsLabel}`
      );
    }
    onClose();
  };

  const selectedBranchesRecords = useMemo(() => {
    if (!selectedFiliais || selectedFiliais.length === 0) return [];
    const filtered = (data.inventoryRecords || []).filter(r => 
      r.cod === item.cod && 
      selectedFiliais.includes(r.filial)
    );

    return filtered.map((rOriginal: any) => {
      let r = { ...rOriginal };
      if (filterAno && r.mesesByYear && r.mesesByYear[parseInt(filterAno, 10)]) {
        const yearInt = parseInt(filterAno, 10);
        r.meses = r.mesesByYear[yearInt];
        r.total_mov = r.meses.reduce((a: number, b: number) => a + (b || 0), 0);
        r.media = r.total_mov / 12;
        r.cobertura = r.media > 0 ? r.saldo / r.media : (r.saldo > 0 ? 99 : 0);
      } else if (!filterAno && r.mesesByYear) {
        const years = Object.keys(r.mesesByYear).map(y => parseInt(y, 10));
        if (years.length > 0) {
          const sumMeses = Array(12).fill(0);
          years.forEach(yr => {
            const yrMeses = r.mesesByYear![yr];
            if (yrMeses) {
              for (let m = 0; m < 12; m++) {
                sumMeses[m] += yrMeses[m] || 0;
              }
            }
          });
          r.meses = sumMeses;
          r.total_mov = r.meses.reduce((a: number, b: number) => a + (b || 0), 0);
          r.media = r.total_mov / 12;
          r.cobertura = r.media > 0 ? r.saldo / r.media : (r.saldo > 0 ? 99 : 0);
        }
      }
      return r;
    });
  }, [data.inventoryRecords, item.cod, selectedFiliais, filterAno]);

  const itemRecommendationKey = `${item.cod}-${item.filial || ''}-${item.curva || ''}-${item.statusSignal || ''}-${Math.round(Number(item.saldo || 0))}`;

  useEffect(() => {
    if (item.recommendation) {
      setRecommendation(item.recommendation);
      setAiError(null);
      setLoadingAI(false);
      return;
    }

    const controller = new AbortController();
    setLoadingAI(true);
    setAiError(null);

    fetch('/api/ai/recommendation', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        item: {
          cod: item.cod,
          desc: item.desc,
          filial: item.filial,
          curva: item.curva,
          saldo: item.saldo,
          media: item.media,
          cobertura: item.cobertura,
          statusSignal: item.statusSignal,
        }
      })
    })
      .then(async (res) => {
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(payload?.error || 'Não foi possível gerar a recomendação via IA no momento.');
        }
        return payload;
      })
      .then((aiData) => {
        if (!controller.signal.aborted) {
          setRecommendation(aiData.recommendation || '');
          setAiError(null);
        }
      })
      .catch((err: any) => {
        if (controller.signal.aborted || err?.name === 'AbortError') return;
        setAiError(err?.message || 'Não foi possível gerar a recomendação via IA no momento.');
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingAI(false);
        }
      });

    return () => controller.abort();
  }, [itemRecommendationKey, item.recommendation, aiRetryCount]);

  return (
    <div 
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/40 dark:bg-black/80 backdrop-blur-md" 
      onClick={onClose}
    >
      <motion.div 
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        className="bg-brand-container border border-brand-border w-full max-w-5xl max-h-[85vh] overflow-hidden rounded-[2rem] shadow-2xl flex flex-col premium-glass"
        onClick={e => e.stopPropagation()}
      >
        {/* Compact Executive Header */}
        <div className="flex items-start md:items-center justify-between px-8 py-5 border-b border-brand-border bg-black/[0.02] dark:bg-black/20">
          <div className="flex items-start md:items-center gap-5 flex-1 min-w-0 mr-4">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-black text-sm shadow-sm border shrink-0 ${
              item.curva === 'A' ? 'bg-brand-purple text-white border-purple-400/20' :
              item.curva === 'B' ? 'bg-brand-blue text-white border-blue-400/20' :
              'bg-black/5 dark:bg-black/40 border-brand-border text-brand-text-secondary'
            }`}>
              {item.curva}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-3 mb-0.5">
                <span className="text-[9px] font-black text-brand-text-secondary opacity-40 uppercase tracking-widest font-mono">CODE: #{item.cod}</span>
                {item.num_cat_fab && (
                  <>
                    <div className="h-1 w-1 rounded-full bg-brand-border hidden sm:block" />
                    <span className="text-[9px] font-black text-brand-blue uppercase tracking-widest font-mono bg-brand-blue/10 px-2 py-0.5 rounded border border-brand-blue/20">
                      CATÁLOGO FAB: {item.num_cat_fab}
                    </span>
                  </>
                )}
                <div className="h-1 w-1 rounded-full bg-brand-border hidden sm:block" />
                <span className="text-[9px] font-black text-brand-blue uppercase tracking-widest font-mono">
                  {cleanFilialName(item.filial)}
                </span>
              </div>
              <h2 className="text-base md:text-[20px] font-black text-brand-text-primary leading-tight break-words py-1 select-all" title={item.desc}>{item.desc}</h2>
            </div>
          </div>
          <div className="flex items-center gap-4">
             <div className="hidden md:flex gap-2">
                {item.statusSignal && (
                  <span className="px-3 py-1 rounded-full bg-brand-blue/10 text-brand-blue text-[8px] font-black uppercase tracking-wider border border-brand-blue/20">
                    {item.statusSignal}
                  </span>
                )}
             </div>
             <button 
                onClick={onClose}
                className="p-2 hover:bg-black/5 dark:hover:bg-white/5 rounded-xl transition-colors text-brand-text-secondary hover:text-brand-text-primary"
              >
                <X className="w-5 h-5" />
              </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6 custom-scrollbar">
          {/* Mini Cards Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {stats.map((stat, idx) => (
              <div key={idx} className="bg-brand-card dark:bg-brand-card/30 border border-brand-border dark:border-white/5 p-3.5 rounded-2xl flex flex-col hover:border-brand-blue/20 transition-all group shadow-sm">
                 <div className="flex justify-between items-start mb-2">
                    <span className="text-[7px] font-black text-brand-text-secondary uppercase tracking-[0.1em] font-mono opacity-80 dark:opacity-60">{stat.label}</span>
                    <stat.icon className={`w-3.5 h-3.5 ${stat.color} opacity-60 dark:opacity-40 group-hover:opacity-100 transition-opacity`} />
                 </div>
                 <div className="flex items-baseline gap-1">
                    <span className={`text-[17px] font-black tracking-tight ${stat.color}`}>{stat.value}</span>
                    <span className="text-[8px] font-black text-brand-text-secondary uppercase opacity-30 truncate">{stat.sub}</span>
                 </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Chart Area */}
            <div className="lg:col-span-12 xl:col-span-7 bg-brand-card dark:bg-brand-card/20 border border-brand-border rounded-[1.5rem] p-5 shadow-sm">
              <div className="flex justify-between items-center mb-6">
                <h3 className="text-[9px] font-black text-brand-text-secondary uppercase tracking-widest flex items-center gap-2">
                   <BarChart2 className="w-3.5 h-3.5 text-brand-blue" />
                   Evolução Histórica (12 Meses) — {selectedBranch ? cleanFilialName(selectedBranch.filial) : cleanFilialName(item.filial)}
                </h3>
                {selectedBranch && (
                  <button 
                    onClick={() => setSelectedBranch(null)}
                    className="text-[9px] font-black text-brand-blue uppercase tracking-widest hover:underline hover:brightness-110 active:scale-95 transition-all"
                  >
                    Ver Origem ({cleanFilialName(item.filial)})
                  </button>
                )}
              </div>
              <div className="h-[180px]">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={(selectedBranch ? selectedBranch.meses : item.meses)?.map((v: number, i: number) => ({ name: MONTH_NAMES[i], value: v })) || []}>
                    <defs>
                      <linearGradient id="detailHist" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={selectedBranch ? "#10b981" : "#3b82f6"} stopOpacity={0.2}/>
                        <stop offset="95%" stopColor={selectedBranch ? "#10b981" : "#3b82f6"} stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke={chartColors.grid} vertical={false} />
                    <XAxis 
                       dataKey="name" 
                       axisLine={false} 
                       tickLine={false} 
                       tick={{ fill: chartColors.text, fontSize: 8, fontWeight: 700 }}
                    />
                    <YAxis hide />
                    <Tooltip 
                       contentStyle={{ backgroundColor: chartColors.tooltipBg, border: `1px solid ${chartColors.grid}`, borderRadius: '12px', color: chartColors.tooltipText }}
                       itemStyle={{ color: chartColors.tooltipText, fontSize: '10px', fontWeight: 700 }}
                    />
                    <Area 
                       type="monotone" 
                       dataKey="value" 
                       stroke={selectedBranch ? "#10b981" : chartColors.stroke} 
                       strokeWidth={2}
                       fillOpacity={1} 
                       fill="url(#detailHist)" 
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Network Area */}
            <div className="lg:col-span-12 xl:col-span-5 bg-brand-card dark:bg-brand-card/20 border border-brand-border rounded-[1.5rem] p-5 shadow-sm flex flex-col">
              <div className="flex items-center justify-between gap-2 mb-4">
                <h3 className="text-[9px] font-black text-brand-text-secondary uppercase tracking-widest flex items-center gap-2">
                   <Zap className="w-3.5 h-3.5 text-brand-green" />
                   Oportunidade na Rede ({getRegionLabel(itemRegion)} primeiro)
                </h3>
                {originReservedInSession > 0 && (
                  <span className="px-2 py-0.5 rounded bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20 text-[8px] font-black font-mono inline-flex items-center gap-1">
                    <Lock className="w-2.5 h-2.5" /> Res.: {originReservedInSession}
                  </span>
                )}
              </div>
              <div className="flex-1 space-y-2 overflow-y-auto max-h-[195px] pr-2 custom-scrollbar">
                {networkOptions.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-full opacity-40 dark:opacity-30 text-center py-4">
                    <PackageSearch className="w-6 h-6 mb-2" />
                    <span className="text-[8px] font-black uppercase tracking-widest">Sem saldo disponível na rede</span>
                  </div>
                ) : (
                  <React.Fragment>
                    {networkOptions.map((opt, i) => {
                      const isSelected = selectedBranch?.filial === opt.filial;
                      return (
                        <button 
                          key={i} 
                          type="button"
                          onClick={() => {
                            setSelectedBranch((prev: any) => prev?.filial === opt.filial ? null : opt);
                          }}
                          className={`w-full flex justify-between items-center px-3 py-2.5 rounded-xl border transition-all text-left group cursor-pointer ${
                            isSelected 
                              ? 'border-brand-blue bg-brand-blue/[0.05] dark:bg-brand-blue/[0.1] shadow-sm' 
                              : 'border-brand-border dark:border-white/5 bg-brand-bg/40 dark:bg-white/5 hover:border-brand-green/30 hover:bg-brand-hover dark:hover:bg-white/[0.05]'
                          }`}
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <div className={`mt-0.5 w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                              isSelected ? 'border-brand-blue bg-brand-blue' : 'border-brand-border'
                            }`}>
                              {isSelected && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                            </div>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="text-[10px] font-bold text-brand-text-primary dark:text-white uppercase truncate">
                                  {cleanFilialName(opt.filial)}
                                </span>
                                <span className={`px-1.5 py-0.2 rounded text-[7px] font-black uppercase border ${
                                  opt.sameRegion
                                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
                                    : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25'
                                }`}>
                                  {getRegionLabel(opt.region)}
                                </span>
                                {opt.isSemGiro && (
                                  <span className="px-1.5 py-0.2 rounded bg-brand-green text-white text-[7px] font-black uppercase">
                                    SEM GIRO
                                  </span>
                                )}
                              </div>
                              {opt.reservedInSession > 0 && (
                                <div className="text-[8px] font-mono text-purple-600 dark:text-purple-400 mt-0.5">
                                  Reservado na sessão: -{opt.reservedInSession} un.
                                </div>
                              )}
                            </div>
                          </div>
                          <div className="flex flex-col items-end min-w-[64px] font-mono shrink-0">
                             <div className="flex items-center gap-1">
                               <span className="text-xs font-black text-brand-green">{opt.netSaldo.toLocaleString()}</span>
                               <span className="text-[7px] font-black text-brand-text-secondary opacity-40 dark:opacity-30 uppercase">{opt.un}</span>
                             </div>
                             <span className="text-[7px] font-bold text-brand-text-secondary opacity-70">
                               Seguro: {opt.safeSurplus.toLocaleString()}
                             </span>
                          </div>
                        </button>
                      );
                    })}
                  </React.Fragment>
                )}
              </div>

              {/* Simulador de Cobertura Antes x Depois ao clicar em uma filial da rede */}
              {selectedDonorSim && selectedBranch && (
                <div className="mt-3 p-3 rounded-xl bg-emerald-500/[0.07] border border-emerald-500/25 space-y-1.5">
                  <div className="flex items-center justify-between text-[9px] font-black uppercase font-mono text-emerald-700 dark:text-emerald-400">
                    <span>Simulação ({selectedDonorSim.take} {item.un || 'UN'})</span>
                    {selectedDonorSim.savings > 0 && (
                      <span>Econ. {formatFullCurrency(selectedDonorSim.savings)}</span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[9px] font-mono">
                    <div className={`px-2 py-1 rounded-lg border ${
                      selectedDonorSim.donorSim.risk === 'CRITICAL'
                        ? 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-400'
                        : selectedDonorSim.donorSim.risk === 'WARNING'
                        ? 'bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-400'
                        : 'bg-white/60 dark:bg-black/30 border-emerald-500/20 text-brand-text-primary dark:text-white'
                    }`}>
                      <div className="text-[7px] opacity-70 uppercase">Origem ({cleanFilialName(selectedBranch.filial)})</div>
                      <div className="font-black flex items-center gap-1">
                        {formatMonths(selectedDonorSim.donorSim.beforeMonths)}
                        <ArrowRight className="w-2.5 h-2.5" />
                        {formatMonths(selectedDonorSim.donorSim.afterMonths)}
                      </div>
                    </div>
                    <div className="px-2 py-1 rounded-lg border bg-white/60 dark:bg-black/30 border-brand-blue/25 text-brand-text-primary dark:text-white">
                      <div className="text-[7px] opacity-70 uppercase">Destino ({cleanFilialName(item.filial)})</div>
                      <div className="font-black flex items-center gap-1 text-brand-green">
                        {formatMonths(selectedDonorSim.destSim.beforeMonths)}
                        <ArrowRight className="w-2.5 h-2.5 text-brand-text-secondary" />
                        {formatMonths(selectedDonorSim.destSim.afterMonths)}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {networkOptions.length > 0 && (
                <div className="mt-3 pt-3 border-t border-brand-border flex justify-between items-center">
                  <span className="text-[8px] font-black text-brand-text-secondary uppercase tracking-[0.1em] opacity-50 dark:opacity-40">Saldo Seguro na Rede</span>
                  <div className="flex items-baseline gap-1 text-brand-text-primary dark:text-white font-black">
                     <span className="text-base tracking-tighter">{networkOptions.reduce((acc, curr) => acc + curr.safeSurplus, 0).toLocaleString()}</span>
                     <span className="text-[8px] uppercase opacity-50 dark:opacity-40">{item.un}</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Alerta Inteligente Pré-Compra com Divisão Automática */}
          {optimalPlan.totalTransferQty > 0 && !isItemInCart(item.cod, item.filial) && (
            <div className="p-4 rounded-2xl bg-emerald-500/[0.08] border border-emerald-500/30 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-brand-green text-white text-[8px] font-black uppercase tracking-widest inline-flex items-center gap-1">
                    <TrendingUp className="w-2.5 h-2.5" /> Sugestão Antes da Compra
                  </span>
                  <span className="text-[9px] font-black uppercase font-mono text-emerald-700 dark:text-emerald-400">
                    {optimalPlan.scope === 'MESMA_REGIAO'
                      ? `Prioridade Regional (${getRegionLabel(itemRegion)})`
                      : 'Disponível em Outra Região'}
                  </span>
                  {optimalPlan.semGiroUnitsRescued > 0 && (
                    <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30 text-[8px] font-black uppercase">
                      {optimalPlan.semGiroUnitsRescued} un. Sem Giro
                    </span>
                  )}
                </div>
                <p className="text-xs font-bold text-brand-text-primary dark:text-white">
                  {optimalPlan.remainingPurchaseQty > 0 ? (
                    <>
                      Transfira <strong className="text-brand-green">{optimalPlan.totalTransferQty.toLocaleString('pt-BR')} {item.un || 'UN'}</strong> de{' '}
                      <strong className="uppercase">{optimalPlan.allocations.map(a => a.donor.filialClean).join(' + ')}</strong> e compre apenas a diferença de{' '}
                      <strong className="text-brand-blue">{optimalPlan.remainingPurchaseQty.toLocaleString('pt-BR')} {item.un || 'UN'}</strong>
                    </>
                  ) : (
                    <>
                      <strong className="text-brand-green">100% atendido por transferência!</strong> Puxe{' '}
                      <strong className="text-brand-green">{optimalPlan.totalTransferQty.toLocaleString('pt-BR')} {item.un || 'UN'}</strong> de{' '}
                      <strong className="uppercase">{optimalPlan.allocations.map(a => a.donor.filialClean).join(' + ')}</strong> sem precisar comprar.
                    </>
                  )}
                  {optimalPlan.totalSavingsValue > 0 && (
                    <span className="ml-1.5 text-emerald-600 dark:text-emerald-400 font-black font-mono">
                      (Economia de {formatFullCurrency(optimalPlan.totalSavingsValue)})
                    </span>
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleApplyOptimalPlan(false)}
                  className="px-4 py-2 rounded-xl bg-brand-green text-white text-[9px] font-black uppercase tracking-wider hover:brightness-110 active:scale-95 transition-all shadow-md shadow-brand-green/20 flex items-center gap-1.5 cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {optimalPlan.remainingPurchaseQty > 0
                    ? `Otimizar (${optimalPlan.totalTransferQty} Transf. + ${optimalPlan.remainingPurchaseQty} Compra)`
                    : `Transferir Tudo (${optimalPlan.totalTransferQty})`}
                </button>
              </div>
            </div>
          )}

          {/* AI Recommendation Section */}
          <div className="p-5 rounded-2xl bg-brand-blue/[0.03] border border-brand-blue/10 relative overflow-hidden group">
             <div className="absolute top-0 right-0 p-4 opacity-[0.03] group-hover:scale-110 transition-transform">
                <Sparkles className="w-12 h-12 text-brand-blue" />
             </div>
             <div className="flex items-start gap-4 relative z-10">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                  aiError ? 'bg-brand-red/10 border-brand-red/25' : 'bg-brand-blue/5 border-brand-blue/20'
                }`}>
                  {loadingAI ? (
                    <RefreshCw className="w-5 h-5 text-brand-blue animate-spin" />
                  ) : aiError ? (
                    <ShieldAlert className="w-5 h-5 text-brand-red" />
                  ) : (
                    <ShieldCheck className="w-5 h-5 text-brand-blue" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <h4 className="text-[8px] font-black text-brand-blue uppercase tracking-[0.2em] font-mono flex items-center gap-1.5">
                      <Cpu className="w-3 h-3" /> ESTRATÉGIA RECOMENDADA
                    </h4>
                    {aiError && !loadingAI && (
                      <button
                        type="button"
                        onClick={() => setAiRetryCount((c) => c + 1)}
                        className="text-[9px] font-black uppercase tracking-wider text-brand-blue hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" /> Tentar novamente
                      </button>
                    )}
                  </div>
                  {loadingAI ? (
                    <p className="text-sm font-medium text-brand-text-primary italic leading-snug opacity-50">
                      Gerando recomendação inteligente...
                    </p>
                  ) : aiError ? (
                    <p className="text-xs font-semibold text-brand-red leading-snug">
                      {aiError}
                    </p>
                  ) : (
                    <p className="text-sm font-medium text-brand-text-primary italic leading-snug opacity-90">
                      "{recommendation}"
                    </p>
                  )}
                </div>
             </div>
          </div>

          {/* Movimentação das Filiais Selecionadas no Filtro */}
          <AnimatePresence>
            {selectedBranchesRecords.length > 0 && (
              <motion.div 
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.3 }}
                className="p-5 rounded-2xl bg-brand-purple/[0.03] border border-brand-purple/20 space-y-4 relative overflow-hidden group"
              >
                <div className="flex justify-between items-center">
                  <h4 className="text-[10px] font-black text-brand-purple uppercase tracking-[0.2em] font-mono flex items-center gap-1.5">
                    <Activity className="w-4 h-4" /> MOVIMENTAÇÃO DAS FILIAIS DO FILTRO
                  </h4>
                  <span className="text-[8px] font-black bg-brand-purple/10 text-brand-purple px-2 py-0.5 rounded-full uppercase tracking-wider font-mono">
                    {selectedBranchesRecords.length} filiais ativas
                  </span>
                </div>

                <div className="space-y-4 max-h-[350px] overflow-y-auto pr-1 custom-scrollbar">
                  {selectedBranchesRecords.map((br, index) => (
                    <div 
                      key={index} 
                      className="p-4 rounded-xl bg-white/5 dark:bg-black/20 border border-brand-border dark:border-white/5 space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-2 border-b border-brand-border dark:border-white/5 pb-2">
                        <span className="text-[10px] font-black text-brand-text-primary dark:text-white uppercase font-mono">
                          {cleanFilialName(br.filial)}
                        </span>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[9px] font-bold text-brand-text-secondary uppercase">
                          <span>Estoque: <strong className="text-brand-text-primary dark:text-white font-black">{br.saldo.toLocaleString()} {br.un}</strong></span>
                          <span>Média: <strong className="text-brand-text-primary dark:text-white font-black">{(br.media || 0).toFixed(1)}/mês</strong></span>
                          <span>Cobertura: <strong className={`${br.cobertura < 1 ? 'text-brand-red' : 'text-brand-green'} font-black`}>{(br.cobertura || 0).toFixed(1)} meses</strong></span>
                        </div>
                      </div>
                      
                      {/* Monthly columns */}
                      <div className="overflow-x-auto custom-scrollbar">
                        <div className="flex gap-1.5 pb-1 min-w-[550px] justify-between">
                          {MONTH_NAMES.map((name, i) => {
                            const val = br.meses?.[i] || 0;
                            return (
                              <div key={i} className="flex-1 min-w-[40px] text-center bg-white/5 dark:bg-black/10 py-1.5 rounded-lg border border-brand-border/10">
                                <div className="text-[7px] font-black text-brand-text-secondary/55 uppercase font-mono">{name}</div>
                                <div className={`text-[9px] font-black mt-0.5 ${val > 0 ? 'text-brand-purple' : 'text-brand-text-secondary opacity-30'}`}>
                                  {val.toLocaleString()}
                                </div>
                              </div>
                            );
                          })}
                          <div className="flex-1 min-w-[50px] text-center bg-brand-purple/10 dark:bg-brand-purple/20 py-1.5 rounded-lg border border-brand-purple/30">
                            <div className="text-[7px] font-black text-brand-purple uppercase font-mono">ANUAL</div>
                            <div className="text-[9px] font-black mt-0.5 text-brand-purple font-mono">
                              {(br.meses?.reduce((a: number, b: number) => a + (b || 0), 0) || 0).toLocaleString()}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Detailed Selected Branch Movement Section */}
          <AnimatePresence>
            {selectedBranch && (
              <motion.div 
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.3 }}
                className="p-5 rounded-2xl bg-brand-green/[0.03] border border-brand-green/20 relative overflow-hidden group space-y-4"
              >
                <div className="flex justify-between items-center">
                  <h4 className="text-[10px] font-black text-brand-green uppercase tracking-[0.2em] font-mono flex items-center gap-1.5">
                    <Activity className="w-4 h-4" /> MOVIMENTAÇÃO DETALHADA — {cleanFilialName(selectedBranch.filial)}
                  </h4>
                  <button 
                    onClick={() => setSelectedBranch(null)}
                    className="text-[9px] font-black text-brand-red uppercase tracking-widest hover:underline hover:brightness-110 active:scale-95 transition-all flex items-center gap-1"
                  >
                    <X className="w-3 h-3" /> Limpar Filtro
                  </button>
                </div>

                {/* Sub-KPIs grid of the selected branch */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 bg-white/5 dark:bg-black/10 p-3 rounded-xl border border-brand-border dark:border-white/5">
                  <div className="flex flex-col">
                    <span className="text-[8px] font-black text-brand-text-secondary uppercase tracking-wider">Estoque Atual</span>
                    <span className="text-sm font-black text-brand-text-primary dark:text-white">
                      {selectedBranch.saldo.toLocaleString()} <span className="text-[9px] font-bold text-brand-text-secondary">{selectedBranch.un}</span>
                    </span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-[8px] font-black text-brand-text-secondary uppercase tracking-wider">Movimentação 12M</span>
                    <span className="text-sm font-black text-brand-text-primary dark:text-white">
                      {selectedBranch.total_mov.toLocaleString()} <span className="text-[9px] font-bold text-brand-text-secondary">{selectedBranch.un}</span>
                    </span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-[8px] font-black text-brand-text-secondary uppercase tracking-wider">Média Mensal</span>
                    <span className="text-sm font-black text-brand-text-primary dark:text-white">
                      {(selectedBranch.media || 0).toFixed(1)} <span className="text-[9px] font-bold text-brand-text-secondary">{selectedBranch.un}/mês</span>
                    </span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-[8px] font-black text-brand-text-secondary uppercase tracking-wider">Cobertura</span>
                    <span className="text-sm font-black text-brand-text-primary dark:text-white">
                      {(selectedBranch.cobertura || 0).toFixed(1)} <span className="text-[9px] font-bold text-brand-text-secondary">meses</span>
                    </span>
                  </div>
                </div>

                {/* Monthly details of selected branch */}
                <div className="overflow-x-auto custom-scrollbar">
                  <div className="flex gap-2 pb-1 min-w-[600px] justify-between">
                    {MONTH_NAMES.map((name, i) => {
                      const val = selectedBranch.meses?.[i] || 0;
                      return (
                        <div key={i} className="flex-1 min-w-[45px] text-center bg-white/5 dark:bg-black/20 py-2 rounded-lg border border-brand-border dark:border-white/5">
                          <div className="text-[8px] font-black text-brand-text-secondary/60 uppercase font-mono">{name}</div>
                          <div className={`text-[10px] font-black mt-1 ${val > 0 ? 'text-brand-green' : 'text-brand-text-secondary opacity-40'}`}>
                            {val.toLocaleString()}
                          </div>
                        </div>
                      );
                    })}
                    <div className="flex-1 min-w-[55px] text-center bg-brand-green/10 dark:bg-brand-green/20 py-2 rounded-lg border border-brand-green/30">
                      <div className="text-[8px] font-black text-brand-green uppercase font-mono">ANUAL</div>
                      <div className="text-[10px] font-black mt-1 text-brand-green font-mono">
                        {(selectedBranch.meses?.reduce((a: number, b: number) => a + (b || 0), 0) || 0).toLocaleString()}
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Options for multi-branch transfer in product history modal */}
          <div className="p-6 rounded-2xl bg-brand-green/[0.03] dark:bg-brand-green/[0.05] border border-brand-green/20 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-brand-green/20 text-brand-green rounded-xl flex items-center justify-center border border-brand-green/30 shrink-0">
                  <RefreshCcw className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-[11px] font-black text-brand-green uppercase tracking-[0.2em] font-mono">
                    SOLICITAR TRANSFERÊNCIA ENTRE FILIAIS
                  </h4>
                  <p className="text-[10px] font-bold text-brand-text-secondary opacity-80">
                    Escolha as filiais de destino e quantidades para enviar a partir de <strong className="text-brand-text-primary dark:text-white">{cleanFilialName(item.filial)}</strong>:
                  </p>
                </div>
              </div>

              {countSelected > 0 && (
                <button
                  type="button"
                  onClick={handleDistributeEqually}
                  className="px-3 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-wider bg-brand-green/10 text-brand-green hover:bg-brand-green hover:text-white border border-brand-green/30 transition-all self-start sm:self-auto cursor-pointer"
                >
                  Distribuir Igualmente ({globalTransferQty})
                </button>
              )}
            </div>

            {/* Branch Selection Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {availableDestinations.map((b) => {
                const sel = destSelections[b.code] || { selected: false, qty: 0 };
                const isSelected = sel.selected;
                const currentBranchQty = sel.qty;

                const destRec = (data?.inventoryRecords || []).find(
                  (ir: any) => ir.cod === item.cod && (
                    ir.filial.startsWith(b.code) || 
                    cleanFilialName(ir.filial) === cleanFilialName(b.fullName)
                  )
                );
                const destSaldo = destRec ? destRec.saldo : 0;
                const destMedia = destRec ? Number(destRec.media || (destRec.total_mov || 0) / 12) : 0;
                const destSim = simulateCoverage(destSaldo, destMedia, isSelected ? currentBranchQty : 0);
                const destRegion = getBranchRegion(b.fullName);
                const sameReg = isSameRegion(item.filial, b.fullName);

                return (
                  <div
                    key={b.code}
                    onClick={() => handleToggleBranch(b.code)}
                    className={`p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                      isSelected
                        ? 'border-brand-green bg-brand-green/10 dark:bg-brand-green/20 shadow-md ring-1 ring-brand-green/50'
                        : 'border-brand-border/40 dark:border-white/10 bg-white/50 dark:bg-black/20 hover:border-brand-green/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => {}}
                          className="w-4 h-4 rounded text-brand-green focus:ring-brand-green accent-brand-green cursor-pointer shrink-0"
                        />
                        <span className="text-xs font-black uppercase text-brand-text-primary dark:text-white truncate">
                          {cleanFilialName(b.fullName)}
                        </span>
                        <span className={`px-1 py-0.2 rounded text-[7px] font-black uppercase border shrink-0 ${
                          sameReg
                            ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
                            : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25'
                        }`}>
                          {getRegionLabel(destRegion)}
                        </span>
                      </div>
                      <span className="text-[9px] font-mono text-brand-text-secondary shrink-0">
                        Saldo: <b className="text-brand-text-primary dark:text-white">{destSaldo}</b>
                      </span>
                    </div>

                    {isSelected && (
                      <div
                        className="space-y-2 pt-2 border-t border-brand-green/20"
                        onClick={(e) => e.stopPropagation()}
                      >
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
                        <div className="text-[8px] font-mono text-brand-text-secondary flex items-center justify-between">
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

            {/* Action Bar inside Transfer Section */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-brand-green/20">
              <div className="space-y-1">
                <div className="text-xs text-brand-text-secondary font-bold">
                  Total selecionado: <b className="text-brand-green font-black text-sm">{totalAllocated} {item.un || 'UN'}</b> para <b className="text-brand-text-primary dark:text-white">{countSelected} filial(ais)</b>
                  {originReservedInSession > 0 && (
                    <span className="ml-2 text-[10px] font-mono text-purple-600 dark:text-purple-400">
                      (Disponível após reserva: {originNetSaldo} {item.un || 'UN'})
                    </span>
                  )}
                </div>
                {totalAllocated > 0 && (
                  <div className={`text-[10px] font-mono font-bold inline-flex items-center gap-1.5 ${
                    outgoingOriginSim.risk === 'CRITICAL'
                      ? 'text-rose-600 dark:text-rose-400'
                      : outgoingOriginSim.risk === 'WARNING'
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}>
                    {outgoingOriginSim.risk === 'CRITICAL' && <ShieldAlert className="w-3.5 h-3.5" />}
                    <span>
                      Cobertura origem ({cleanFilialName(item.filial)}): {formatMonths(outgoingOriginSim.beforeMonths)} → {formatMonths(outgoingOriginSim.afterMonths)} ({outgoingOriginSim.label})
                    </span>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleConfirmTransfer}
                disabled={countSelected === 0 || totalAllocated <= 0}
                className="w-full sm:w-auto px-6 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest text-white bg-brand-green hover:brightness-110 active:scale-95 transition-all shadow-lg shadow-brand-green/20 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <RefreshCcw className="w-4 h-4" /> Adicionar para Transferência
              </button>
            </div>
          </div>
        </div>

        <div className="px-8 py-4 border-t border-brand-border bg-black/[0.02] dark:bg-black/20 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex flex-col gap-0.5">
              <span className="text-[8px] font-bold text-brand-text-secondary uppercase tracking-widest opacity-60">Qtd. Desejada</span>
              <input 
                type="number"
                className="w-20 bg-white/50 dark:bg-black/40 border border-brand-border dark:border-white/5 rounded-xl px-2.5 py-1.5 text-xs font-black text-brand-text-primary dark:text-white focus:border-brand-blue outline-none transition-all shadow-sm"
                value={localQty}
                onChange={(e) => setLocalQty(Math.max(0, parseInt(e.target.value) || 0))}
              />
            </div>

            {isItemInCart(item.cod, item.filial) ? (
              <button 
                onClick={() => {
                  removeFromCart(`${item.cod}-${item.filial}`);
                }}
                className="px-6 h-[34px] bg-brand-red text-white rounded-xl text-[9px] font-black uppercase tracking-widest transition-all shadow-md hover:brightness-110 flex items-center gap-2"
              >
                <X className="w-3.5 h-3.5" /> Remover do Carrinho
              </button>
            ) : (
              <button 
                onClick={() => {
                  if (selectedBranch) {
                    addToCart(item, localQty, selectedBranch.filial);
                  } else {
                    // Se houver sobra na rede, aciona o alerta inteligente de decisão antes da compra
                    addToCart(item, localQty, undefined, donorOptions.length === 0);
                  }
                }}
                className={`px-6 h-[34px] text-white rounded-xl text-[9px] font-black uppercase tracking-widest transition-all shadow-md hover:brightness-110 flex items-center gap-2 cursor-pointer ${
                  selectedBranch ? 'bg-brand-green' : 'bg-brand-blue'
                }`}
              >
                <ShoppingCart className="w-3.5 h-3.5" />
                {selectedBranch
                  ? `Adicionar Transferência (${cleanFilialName(selectedBranch.filial)})`
                  : donorOptions.length > 0
                  ? 'Comprar / Avaliar Rede'
                  : 'Adicionar Compra'}
              </button>
            )}
          </div>

          <div className="flex gap-2">
            <button 
              onClick={onClose}
              className="px-6 py-2 bg-black/5 dark:bg-white/5 border border-brand-border hover:bg-black/10 dark:hover:bg-white/10 rounded-xl text-[9px] font-black uppercase tracking-widest transition-all text-brand-text-secondary cursor-pointer"
            >
              Fechar Visualização
            </button>
            <button 
              onClick={onClose}
              className="px-8 py-2 bg-brand-blue text-white rounded-xl text-[9px] font-black uppercase tracking-widest transition-all shadow-md hover:brightness-110 cursor-pointer"
            >
              Exportar Análise
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
