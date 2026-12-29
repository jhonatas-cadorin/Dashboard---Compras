/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo } from 'react';
import { 
  Users, 
  X, 
  DollarSign, 
  ClipboardList, 
  Package, 
  Hash, 
  ArrowRight 
} from 'lucide-react';
import { motion } from 'motion/react';
import { ResponsiveContainer, AreaChart, Area, CartesianGrid, XAxis, YAxis, Tooltip } from 'recharts';
import { AppMode, PurchaseRecord } from '../types';
import { formatFullCurrency, formatCurrency } from '../utils/processFile';
import { MONTH_NAMES } from './ItemSeasonalityScatterSection';

export interface PartnerDetailsModalProps {
  partnerName: string;
  filialName: string;
  mode: AppMode;
  records: PurchaseRecord[];
  onClose: () => void;
}

export function PartnerDetailsModal({ 
  partnerName, 
  filialName, 
  mode, 
  records, 
  onClose 
}: PartnerDetailsModalProps) {
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [onClose]);

  const labels = mode === 'purchases' ? {
    partner: 'Fornecedor',
    action: 'Negociado'
  } : mode === 'missing_items' ? {
    partner: 'Fornecedor',
    action: 'Reposição'
  } : {
    partner: 'Cliente',
    action: 'Faturado'
  };

  const sortedRecords = useMemo(() => [...records].sort((a, b) => b.total - a.total), [records]);

  const stats = useMemo(() => {
    const total = records.reduce((acc, r) => acc + r.total, 0);
    const nfs = [...new Set(records.map(r => `${r.nf}|${r.parceiro}`))].length;
    const items = [...new Set(records.map(r => r.codItem))].length;
    const totalQtde = records.reduce((acc, r) => acc + r.qtde, 0);
    const monthly = Array.from({ length: 12 }, (_, i) => ({
      name: MONTH_NAMES[i],
      value: records.filter(r => r.mes === i + 1).reduce((acc, r) => acc + r.total, 0)
    }));

    const groupsData = records.reduce((acc: Record<string, number>, r) => {
      const g = r.grupo || 'OUTROS';
      acc[g] = (acc[g] || 0) + r.total;
      return acc;
    }, {});
    
    const sortedGroups = Object.entries(groupsData)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);

    return { total, nfs, items, totalQtde, monthly, groups: sortedGroups };
  }, [records]);

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 md:p-8">
      <motion.div 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="absolute inset-0 bg-black/60 dark:bg-black/90 backdrop-blur-3xl"
      />
      <motion.div 
        initial={{ opacity: 0, scale: 0.95, y: 30 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 30 }}
        className="w-full max-w-5xl max-h-[85vh] bg-brand-container border border-brand-border/30 rounded-[2rem] overflow-hidden shadow-[0_50px_100px_-20px_rgba(0,0,0,0.8)] relative z-10 flex flex-col premium-glass"
        onClick={e => e.stopPropagation()}
      >
        <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-brand-blue/40 to-transparent" />
        
        {/* Compact Header */}
        <div className="flex items-center justify-between px-8 py-5 border-b border-brand-border/20 bg-black/[0.02] dark:bg-black/20">
          <div className="flex items-center gap-6">
            <div className="w-12 h-12 bg-brand-blue/10 rounded-2xl flex items-center justify-center border border-brand-blue/20 shadow-sm relative">
              <Users className="text-brand-blue w-6 h-6" />
              <div className="absolute -top-0.5 -right-0.5 w-3 h-3 bg-brand-green rounded-full border-2 border-brand-container" />
            </div>
            <div>
              <div className="flex items-center gap-3 mb-0.5">
                <span className="text-[9px] font-black text-brand-blue uppercase tracking-widest font-mono">
                  {labels.partner.toUpperCase()}
                </span>
                <div className="h-1 w-1 rounded-full bg-brand-border" />
                <span className="text-[9px] font-black text-brand-text-secondary uppercase tracking-widest font-mono opacity-40">
                  {filialName}
                </span>
              </div>
              <h2 className="text-xl font-black text-brand-text-primary tracking-tight truncate max-w-[500px] uppercase">{partnerName}</h2>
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
          {/* Stats Grid - More compact */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: `Total ${labels.action}`, value: formatFullCurrency(stats.total), icon: DollarSign, color: 'text-brand-blue', bar: 'bg-brand-blue' },
              { label: 'Doc. (NF)', value: stats.nfs, icon: ClipboardList, color: 'text-brand-yellow', bar: 'bg-brand-yellow' },
              { label: 'Mix SKU', value: stats.items, icon: Package, color: 'text-brand-green', bar: 'bg-brand-green' },
              { label: 'Volume', value: stats.totalQtde.toLocaleString(), icon: Hash, color: 'text-brand-purple', bar: 'bg-brand-purple' },
            ].map((s, i) => (
               <div key={i} className="bg-brand-card/40 border border-brand-border/20 p-5 rounded-2xl relative overflow-hidden group hover:border-brand-blue/20 transition-all shadow-sm flex flex-col justify-between">
                <div className={`absolute left-0 top-0 w-1 h-full ${s.bar} opacity-20 group-hover:opacity-60 transition-opacity`} />
                <div className="flex items-center justify-between mb-4">
                  <span className="text-[8px] text-brand-text-secondary font-black uppercase tracking-[0.2em] font-mono opacity-60">{s.label}</span>
                  <div className={`p-2 rounded-lg ${s.bar}/10`}>
                    <s.icon className={`w-3.5 h-3.5 ${s.color}`} />
                  </div>
                </div>
                <div className="text-xl font-black text-brand-text-primary tracking-tighter leading-none">{s.value}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            {/* Historical Chart */}
            <div className="lg:col-span-8 bg-brand-card/20 p-6 rounded-[1.5rem] border border-brand-border/10 flex flex-col premium-glass min-h-[350px]">
              <div className="flex items-center justify-between mb-8">
                <div className="space-y-1">
                  <h3 className="text-[9px] font-black uppercase tracking-[0.4em] text-brand-text-secondary font-mono flex items-center gap-4">
                    <div className="w-10 h-px bg-brand-blue/40" />
                    DESEMPENHO HISTÓRICO
                  </h3>
                </div>
              </div>
              <div className="flex-1 min-h-[250px]">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={stats.monthly} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <defs>
                      <linearGradient id="colorHistPartnerDetail" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={mode === 'purchases' ? '#4f7cff' : '#38e2a0'} stopOpacity={0.2}/>
                        <stop offset="95%" stopColor={mode === 'purchases' ? '#4f7cff' : '#38e2a0'} stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148, 163, 184, 0.16)" />
                    <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#cbd5e1', fontWeight: 700 }} />
                    <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#cbd5e1', fontFamily: 'JetBrains Mono' }} tickFormatter={(v) => `R$ ${v >= 1000 ? (v/1000).toFixed(0)+'k' : v}`} />
                    <Tooltip 
                      contentStyle={{ backgroundColor: 'rgba(15, 23, 42, 0.96)', border: '1px solid rgba(148, 163, 184, 0.28)', borderRadius: '15px', backdropFilter: 'blur(12px)', color: '#f8fafc' }}
                      formatter={(v: any) => [formatFullCurrency(Number(v) || 0), 'Total']}
                      labelStyle={{ color: '#cbd5e1', fontSize: '10px', fontWeight: 'bold', marginBottom: '4px' }}
                    />
                    <Area type="monotone" dataKey="value" stroke={mode === 'purchases' ? '#4f7cff' : '#38e2a0'} fillOpacity={1} fill="url(#colorHistPartnerDetail)" strokeWidth={3} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Groups Breakdown */}
            <div className="lg:col-span-4 bg-brand-card/20 p-6 rounded-[1.5rem] border border-brand-border/10 premium-glass">
              <div className="space-y-1 mb-8">
                <h3 className="text-[9px] font-black uppercase tracking-[0.4em] text-brand-text-secondary font-mono flex items-center gap-4">
                  <div className="w-10 h-px bg-brand-purple/40" />
                  MIX DE PRODUTOS
                </h3>
              </div>
              <div className="space-y-5 max-h-[250px] overflow-y-auto pr-2 custom-scrollbar">
                {stats.groups.map((g, i) => {
                  const max = stats.groups[0]?.value || 1;
                  const ratio = (g.value / max) * 100;
                  return (
                    <div key={i} className="group cursor-default">
                      <div className="flex justify-between items-center text-[10px] mb-2">
                        <span className="truncate pr-4 font-black text-brand-text-primary uppercase tracking-tight opacity-80 group-hover:opacity-100 transition-opacity">{g.name}</span>
                        <span className="font-mono font-black text-brand-purple text-[9px]">{formatCurrency(g.value)}</span>
                      </div>
                      <div className="h-1.5 w-full bg-gray-100 dark:bg-black/40 rounded-full overflow-hidden p-0.5 border border-brand-border">
                        <motion.div 
                          initial={{ width: 0 }}
                          animate={{ width: `${ratio}%` }}
                          className="h-full bg-brand-purple rounded-full shadow-[0_0_8px_rgba(139,92,246,0.2)] transition-all"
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
                    RELATÓRIO ANALÍTICO
                  </h3>
                </div>
                <div className="text-[8px] text-brand-text-secondary font-mono uppercase tracking-[0.2em] bg-gray-50 dark:bg-white/5 px-3 py-1.5 rounded-lg border border-brand-border">
                  {records.length} REGISTROS
                </div>
            </div>
            <div className="overflow-hidden rounded-2xl border border-brand-border/30 bg-white dark:bg-brand-card/30 backdrop-blur-sm">
              <div className="overflow-x-auto custom-scrollbar">
                <table className="w-full text-left text-[10px] border-collapse">
                  <thead>
                    <tr className="bg-gray-100 dark:bg-black/30 text-brand-text-secondary font-black uppercase tracking-[0.1em] border-b border-brand-border font-mono">
                      <th className="px-6 py-4">NF / DOC</th>
                      <th className="px-4 py-4">PERÍODO</th>
                      <th className="px-4 py-4">COD ITEM</th>
                      <th className="px-4 py-4">DESCRIÇÃO</th>
                      <th className="px-4 py-4">CATEGORIA</th>
                      <th className="px-4 py-4 text-right">QNT</th>
                      <th className="px-6 py-4 text-right">VALOR TOTAL</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-brand-border opacity-95">
                    {sortedRecords.map((r, i) => (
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
                           <span className="px-2 py-0.5 bg-brand-purple/10 text-brand-purple rounded border border-brand-purple/20 text-[8px] font-black uppercase tracking-widest font-mono">
                              {r.grupo || 'OUTROS'}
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

        <div className="p-10 bg-gray-50 dark:bg-black/40 border-t border-brand-border flex items-center justify-center premium-glass">
          <button 
            onClick={onClose}
            className="px-12 py-4 bg-white dark:bg-brand-container hover:bg-brand-blue/5 border border-brand-border rounded-2xl text-[11px] text-brand-text-secondary hover:text-brand-blue font-black uppercase tracking-[0.3em] transition-all shadow-lg flex items-center gap-4 cursor-pointer"
          >
            FECHAR DETALHAMENTO ANALÍTICO <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </motion.div>
    </div>
  );
}
