/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo } from 'react';
import { Package, X, ArrowRight } from 'lucide-react';
import { motion } from 'motion/react';
import { ResponsiveContainer, AreaChart, Area, CartesianGrid, XAxis, YAxis, Tooltip } from 'recharts';
import { AppMode, PurchaseRecord } from '../types';
import { formatFullCurrency, formatCurrency } from '../utils/processFile';
import { MONTH_NAMES } from './ItemSeasonalityScatterSection';

export interface GroupDetailsModalProps {
  groupName: string;
  filialName: string;
  mode: AppMode;
  records: PurchaseRecord[];
  onClose: () => void;
  theme: 'light' | 'dark';
}

export function GroupDetailsModal({ 
  groupName, 
  filialName, 
  mode, 
  records, 
  onClose, 
  theme 
}: GroupDetailsModalProps) {
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [onClose]);

  const stats = useMemo(() => {
    const total = records.reduce((acc, r) => acc + r.total, 0);
    const nfs = new Set(records.map(r => `${r.nf}|${r.parceiro}`)).size;
    const items = new Set(records.map(r => r.itemDesc)).size;
    const monthly = Array.from({ length: 12 }, (_, i) => ({
      name: MONTH_NAMES[i],
      value: records.filter(r => r.mes === i + 1).reduce((acc, r) => acc + r.total, 0)
    }));

    const products = records.reduce((acc: Record<string, { value: number; qtde: number; un: string }>, r) => {
      if (!acc[r.itemDesc]) acc[r.itemDesc] = { value: 0, qtde: 0, un: r.un || 'UN' };
      acc[r.itemDesc].value += r.total;
      acc[r.itemDesc].qtde += r.qtde;
      return acc;
    }, {});
    
    const topProducts = Object.entries(products)
      .map(([name, data]) => ({ name, value: data.value, qtde: data.qtde, un: data.un }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 15);

    return { total, nfs, items, monthly, topProducts };
  }, [records]);

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <motion.div 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="absolute inset-0 bg-black/80 backdrop-blur-3xl"
      />
      <motion.div 
        initial={{ opacity: 0, scale: 0.95, y: 30 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 30 }}
        className="w-full max-w-5xl max-h-[85vh] bg-brand-container border border-brand-border/30 rounded-[2rem] overflow-hidden shadow-[0_50px_100px_-20px_rgba(0,0,0,0.8)] relative z-10 flex flex-col premium-glass"
        onClick={e => e.stopPropagation()}
      >
        <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-brand-purple/40 to-transparent" />
        
        {/* Compact Header */}
        <div className="flex items-center justify-between px-8 py-5 border-b border-brand-border/20 bg-black/[0.02] dark:bg-black/20">
          <div className="flex items-center gap-6">
            <div className="w-12 h-12 bg-brand-purple/10 rounded-2xl flex items-center justify-center border border-brand-purple/20 shadow-sm">
              <Package className="text-brand-purple w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-3 mb-0.5">
                <span className="text-[9px] font-black text-brand-purple uppercase tracking-widest font-mono">
                  CATEGORIA ERP
                </span>
                <div className="h-1 w-1 rounded-full bg-brand-border" />
                <span className="text-[9px] font-black text-brand-text-secondary uppercase tracking-widest font-mono opacity-40">
                  {filialName}
                </span>
              </div>
              <h2 className="text-xl font-black text-brand-text-primary tracking-tight truncate max-w-[500px] uppercase">{groupName}</h2>
            </div>
          </div>
          <button 
            onClick={onClose} 
            className="p-2 hover:bg-brand-red/10 border border-transparent hover:border-brand-red/20 rounded-xl transition-all group cursor-pointer"
          >
            <X className="w-5 h-5 text-brand-text-secondary group-hover:text-brand-red" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-8 space-y-10 custom-scrollbar bg-gradient-to-b from-white/[0.01] to-brand-bg/10">
           {/* Summary Cards */}
           <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-white dark:bg-brand-card/40 border border-brand-border/20 p-6 rounded-2xl relative overflow-hidden group shadow-sm">
              <div className="absolute left-0 top-0 w-1 h-full bg-brand-blue opacity-40 dark:opacity-20" />
              <div className="text-[9px] font-black text-brand-text-secondary uppercase tracking-[0.2em] mb-4 opacity-80 dark:opacity-60">VOLUME TOTAL</div>
              <div className="text-2xl font-black text-brand-text-primary tracking-tighter">{formatFullCurrency(stats.total)}</div>
            </div>
            <div className="bg-white dark:bg-brand-card/40 border border-brand-border/20 p-6 rounded-2xl relative overflow-hidden group shadow-sm">
              <div className="absolute left-0 top-0 w-1 h-full bg-brand-purple opacity-40 dark:opacity-20" />
              <div className="text-[9px] font-black text-brand-text-secondary uppercase tracking-[0.2em] mb-4 opacity-80 dark:opacity-60">FILIAL CONSOLIDADA</div>
              <div className="text-[13px] font-black text-brand-text-primary uppercase tracking-tight line-clamp-1">{filialName}</div>
            </div>
            <div className="bg-white dark:bg-brand-card/40 border border-brand-border/20 p-6 rounded-2xl relative overflow-hidden group shadow-sm">
              <div className="absolute left-0 top-0 w-1 h-full bg-brand-green opacity-40 dark:opacity-20" />
              <div className="text-[9px] font-black text-brand-text-secondary uppercase tracking-[0.2em] mb-4 opacity-80 dark:opacity-60">DIVERSIDADE MIX</div>
              <div className="text-2xl font-black text-brand-text-primary tracking-tighter">{stats.items} SKUS</div>
            </div>
          </div>

          {/* Charts & Top Mix Area */}
          <div className="space-y-10">
            {/* Monthly Trend Chart - Full Width */}
            <div className="h-[350px] bg-white dark:bg-brand-card/20 p-8 rounded-[1.5rem] border border-brand-border/30 dark:border-brand-border/10 premium-glass shadow-sm">
              <h3 className="text-[9px] font-black uppercase tracking-[0.4em] mb-8 text-brand-text-secondary opacity-80 dark:opacity-60 flex items-center gap-4">
                <div className="w-10 h-px bg-brand-purple/40" />
                DYNAMICS DE EVOLUÇÃO MENSAL
              </h3>
              <div className="h-[230px]">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={stats.monthly} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <defs>
                      <linearGradient id="groupGradDetailModal" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#ac75ff" stopOpacity={0.2}/>
                        <stop offset="95%" stopColor="#ac75ff" stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={theme === 'dark' ? "rgba(148, 163, 184, 0.14)" : "rgba(0,0,0,0.06)"} />
                    <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: theme === 'dark' ? '#cbd5e1' : '#475569', fontWeight: 700 }} />
                    <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: theme === 'dark' ? '#cbd5e1' : '#475569', fontFamily: 'JetBrains Mono' }} tickFormatter={(v) => `R$ ${v >= 1000 ? (v/1000).toFixed(0)+'k' : v}`} />
                    <Tooltip 
                       contentStyle={{ backgroundColor: theme === 'dark' ? '#0f172a' : '#ffffff', border: `1px solid ${theme === 'dark' ? 'rgba(148, 163, 184, 0.25)' : 'rgba(0,0,0,0.1)'}`, borderRadius: '15px', backdropFilter: 'blur(12px)', color: theme === 'dark' ? '#f8fafc' : '#0f172a' }}
                       labelStyle={{ color: theme === 'dark' ? '#cbd5e1' : '#475569', fontSize: '10px', fontWeight: 'bold' }}
                       formatter={(v: any) => [formatFullCurrency(Number(v) || 0), 'Operado']}
                    />
                    <Area type="monotone" dataKey="value" stroke="#ac75ff" fill="url(#groupGradDetailModal)" strokeWidth={3} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* TOP Mix List */}
            <div className="bg-white dark:bg-brand-card/20 p-8 rounded-[1.5rem] border border-brand-border/30 dark:border-brand-border/10 premium-glass shadow-sm">
              <div className="flex items-center justify-between mb-8">
                <h3 className="text-[9px] font-black uppercase tracking-[0.4em] text-brand-text-secondary opacity-80 dark:opacity-60 flex items-center gap-4">
                  <div className="w-10 h-px bg-brand-purple/40" />
                  RANKING TOP MIX (POR VALOR E VOLUME)
                </h3>
                <span className="text-[8px] font-black text-brand-text-secondary opacity-60 dark:opacity-40 font-mono tracking-widest uppercase">Análise dos Top 15 Itens</span>
              </div>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-6">
                {stats.topProducts.map((p, i) => {
                  const maxVal = stats.topProducts[0]?.value || 1;
                  const ratio = (p.value / maxVal) * 100;
                  return (
                    <div key={i} className="group cursor-default p-4 rounded-xl hover:bg-gray-50 dark:hover:bg-white/[0.02] transition-colors border border-transparent hover:border-brand-border/20">
                      <div className="flex justify-between items-start mb-3">
                        <div className="flex flex-col gap-1 max-w-[70%]">
                           <span className="text-[12px] font-black text-brand-text-primary uppercase tracking-tight line-clamp-1 group-hover:text-brand-purple transition-colors">
                              {p.name}
                           </span>
                           <div className="flex items-center gap-2">
                              <span className="text-[10px] font-black text-brand-purple font-mono">{formatCurrency(p.value)}</span>
                              <div className="w-1 h-1 rounded-full bg-brand-border" />
                              <span className="text-[9px] font-black text-brand-text-secondary opacity-60 dark:opacity-40 font-mono">
                                 {p.qtde.toLocaleString()} <span className="text-[7px] uppercase">{p.un}</span>
                              </span>
                           </div>
                        </div>
                        <span className="text-[10px] font-black font-mono text-brand-text-secondary opacity-30 dark:opacity-20">#{String(i+1).padStart(2, '0')}</span>
                      </div>
                      <div className="h-1.5 w-full bg-gray-100 dark:bg-black/40 rounded-full overflow-hidden p-0.5 border border-brand-border">
                        <motion.div 
                          initial={{ width: 0 }}
                          animate={{ width: `${ratio}%` }}
                          transition={{ duration: 1, delay: i * 0.05 }}
                          className="h-full bg-gradient-to-r from-brand-purple/40 to-brand-purple rounded-full shadow-[0_0_8px_rgba(172,117,255,0.2)]"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Records Table Overlay */}
          <div className="space-y-6 pb-10">
             <div className="flex items-center justify-between">
                <div className="space-y-1">
                  <h3 className="text-[9px] font-black uppercase tracking-[0.4em] text-brand-text-secondary font-mono flex items-center gap-4">
                    <div className="w-10 h-px bg-brand-blue/40" />
                    RELATÓRIO ANALÍTICO ({groupName})
                  </h3>
                </div>
                <div className="text-[8px] text-brand-text-secondary font-mono uppercase tracking-[0.2em] bg-gray-50 dark:bg-white/5 px-3 py-1.5 rounded-lg border border-brand-border shadow-sm">
                  {records.length} REGISTROS
                </div>
            </div>
            <div className="overflow-hidden rounded-2xl border border-brand-border/30 bg-white dark:bg-brand-card/30 backdrop-blur-sm shadow-sm">
              <div className="overflow-x-auto custom-scrollbar">
                <table className="w-full text-left text-[10px] border-collapse">
                  <thead>
                    <tr className="bg-gray-100 dark:bg-black/30 text-brand-text-secondary font-black uppercase tracking-[0.1em] border-b border-brand-border font-mono">
                      <th className="px-6 py-4">NF / DOC</th>
                      <th className="px-4 py-4">PERÍODO</th>
                      <th className="px-4 py-4">COD ITEM</th>
                      <th className="px-4 py-4">DESCRIÇÃO</th>
                      <th className="px-4 py-4">FORNECEDOR</th>
                      <th className="px-4 py-4 text-right">QNT</th>
                      <th className="px-6 py-4 text-right">VALOR TOTAL</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-brand-border opacity-95">
                    {[...records].sort((a, b) => b.total - a.total).map((r, i) => (
                      <tr key={i} className="hover:bg-brand-blue/[0.02] transition-colors group">
                        <td className="px-6 py-3.5">
                          <span className="font-mono font-black text-brand-blue opacity-90">{r.nf}</span>
                        </td>
                        <td className="px-4 py-3.5 text-brand-text-primary dark:text-brand-text-secondary font-black uppercase tracking-tighter">
                          {MONTH_NAMES[r.mes - 1]} / {r.ano}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-brand-text-secondary opacity-60 dark:opacity-40 font-black">{r.codItem}</td>
                        <td className="px-4 py-3.5 font-black uppercase tracking-tight line-clamp-1 opacity-90 group-hover:opacity-100 transition-opacity">
                           {r.itemDesc}
                        </td>
                        <td className="px-4 py-3.5">
                           <span className="px-2 py-0.5 bg-brand-blue/10 text-brand-blue rounded border border-brand-blue/20 text-[8px] font-black uppercase tracking-widest font-mono">
                              {r.parceiro}
                           </span>
                        </td>
                        <td className="px-4 py-3.5 text-right font-black text-brand-text-primary">
                           {r.qtde} <span className="text-[8px] opacity-50">{r.un}</span>
                        </td>
                        <td className="px-6 py-3.5 text-right font-black text-brand-text-primary group-hover:text-brand-blue transition-colors">
                           {formatFullCurrency(r.total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>

        <div className="p-10 bg-black/40 border-t border-brand-border/20 flex items-center justify-center premium-glass">
          <button 
            onClick={onClose}
            className="px-12 py-4 bg-brand-container hover:bg-brand-blue/10 border border-brand-border/30 hover:border-brand-blue/50 rounded-2xl text-[11px] text-brand-text-secondary hover:text-brand-blue font-black uppercase tracking-[0.3em] transition-all shadow-xl flex items-center gap-4 cursor-pointer"
          >
            FECHAR DETALHAMENTO ANALÍTICO <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </motion.div>
    </div>
  );
}
