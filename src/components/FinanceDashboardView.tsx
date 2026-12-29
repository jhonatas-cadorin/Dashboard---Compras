/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import { 
  FileSpreadsheet, 
  Users, 
  ClipboardList, 
  Package, 
  ArrowUpRight, 
  ArrowDownRight, 
  BarChart3, 
  Box, 
  ChevronRight 
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { ResponsiveContainer, BarChart, Bar, CartesianGrid, XAxis, YAxis, Tooltip } from 'recharts';
import { DashboardData } from '../types';
import { formatCurrency, formatFullCurrency, cleanFilialName } from '../utils/processFile';

export interface FinanceDashboardViewProps {
  data: DashboardData;
  filteredData: any;
  dashboardConfig: any;
  onOpenPartner: (p: string) => void;
  onOpenGroup: (g: string) => void;
  selectedFiliais: string[];
  onToggleFilial: (f: string) => void;
  onClearFilials: () => void;
  filters: { group: string };
  setFilters: { setGroup: (v: string) => void };
  theme: 'light' | 'dark';
}

export function FinanceDashboardView({ 
  data, 
  filteredData, 
  dashboardConfig,
  onOpenPartner,
  onOpenGroup,
  selectedFiliais,
  onToggleFilial,
  theme
}: FinanceDashboardViewProps) {
  const [activeTab, setActiveTab] = useState<'evolution' | 'distribution' | 'partners'>('evolution');
  const chartColors = useMemo(() => ({
    grid: theme === 'dark' ? "rgba(148, 163, 184, 0.14)" : "rgba(0,0,0,0.08)",
    text: theme === 'dark' ? "#cbd5e1" : "#334155",
    tooltipBg: theme === 'dark' ? "#0f172a" : "#ffffff",
    tooltipText: theme === 'dark' ? "#f8fafc" : "#0f172a"
  }), [theme]);

  const kpis = [
    { 
      label: `Total de ${dashboardConfig.actionLabel}`, 
      value: formatCurrency(filteredData.kpis.total), 
      sub: 'Período completo', 
      icon: FileSpreadsheet, 
      color: dashboardConfig.color, 
      bar: dashboardConfig.barColor,
      delta: filteredData.kpis.deltaTotal,
      deltaSuffix: '% MoM'
    },
    { 
      label: dashboardConfig.partnersLabel, 
      value: filteredData.kpis.partners, 
      sub: 'Parceiros ativos', 
      icon: Users, 
      color: 'text-brand-green', 
      bar: 'bg-brand-green',
      delta: filteredData.kpis.deltaPartners,
      deltaSuffix: ' novos'
    },
    { 
      label: 'Notas Fiscais', 
      value: filteredData.kpis.nfs, 
      sub: 'Notas Únicas', 
      icon: ClipboardList, 
      color: 'text-brand-yellow', 
      bar: 'bg-brand-yellow',
      delta: filteredData.kpis.deltaNFs,
      deltaSuffix: ' canais'
    },
    { 
      label: 'SKUs Únicos', 
      value: filteredData.kpis.items.toLocaleString(), 
      sub: 'Códigos de material distintos', 
      icon: Package, 
      color: 'text-brand-purple', 
      bar: 'bg-brand-purple' 
    },
  ];

  return (
    <div className="space-y-8">
      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((kpi, idx) => (
          <motion.div 
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: idx * 0.05 }}
            key={kpi.label} 
            className="bg-brand-card dark:bg-brand-card/30 border border-brand-border dark:border-white/5 rounded-[2rem] p-6 relative overflow-hidden group hover:border-brand-blue/40 transition-all shadow-soft"
          >
            <div className={`absolute left-0 top-0 w-1 h-full ${kpi.bar} opacity-60 dark:opacity-40 group-hover:opacity-100 transition-opacity`} />
            <div className="flex justify-between items-start mb-4">
              <span className={`text-[9px] font-black uppercase tracking-[0.3em] font-mono leading-none ${kpi.color} opacity-80 dark:opacity-70`}>{kpi.label}</span>
              <div className={`p-2.5 rounded-lg ${kpi.bar}/10`}>
                <kpi.icon className={`w-4 h-4 ${kpi.color}`} />
              </div>
            </div>
            <div className="flex items-end gap-2.5">
              <div className={`text-2xl font-black tracking-tighter leading-none ${kpi.color}`}>{kpi.value}</div>
              {kpi.delta !== undefined && kpi.delta !== 0 && (
                <div className={`flex items-center text-[9px] font-black mb-0.5 px-2 py-0.5 rounded border ${kpi.delta > 0 ? 'bg-brand-green/10 text-brand-green border-brand-green/20' : 'bg-brand-red/10 text-brand-red border-brand-red/20'}`}>
                  {kpi.delta > 0 ? <ArrowUpRight className="w-3 h-3 mr-0.5" /> : <ArrowDownRight className="w-3 h-3 mr-0.5" />}
                  {Math.abs(kpi.delta || 0).toFixed(idx === 0 ? 1 : 0)}{kpi.deltaSuffix}
                </div>
              )}
            </div>
            <div className="text-[8px] text-brand-text-secondary font-bold tracking-widest mt-3 uppercase opacity-50 dark:opacity-30 font-mono">{kpi.sub}</div>
          </motion.div>
        ))}
      </div>

      {/* Performance por Unidade */}
      <div className="bg-brand-container/20 border-y border-brand-border/5 py-4 premium-shadow relative overflow-hidden">
          <div className="absolute top-0 right-0 w-[400px] h-[400px] bg-brand-purple/5 blur-[100px] -mr-32 -mt-32 opacity-20 pointer-events-none" />
          
          <div className="max-w-7xl mx-auto px-4 mb-4 flex items-center justify-between gap-6 relative z-20">
            <div className="flex items-center gap-4">
              <h3 className="text-[9px] font-black uppercase tracking-[0.4em] text-brand-text-secondary font-mono flex items-center gap-2">
                <div className="w-4 h-0.5 bg-brand-purple rounded-full" />
                Performance por Unidade
              </h3>
            </div>
          </div>
          
          <div className="w-full px-6 pb-4 relative z-20">
            <div className="flex flex-wrap gap-2.5 justify-center max-w-full mx-auto">
            {data.filiais.map((f: string, idx: number) => {
              const isSelected = selectedFiliais.includes(f);
              const active = selectedFiliais.length === 0 || isSelected;
              
              return (
                <motion.div 
                  whileHover={{ y: -4, scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  key={f} 
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: idx * 0.01 }}
                  onClick={() => onToggleFilial(f)}
                  className={`px-6 py-4 rounded-xl border-2 transition-all cursor-pointer group flex items-center justify-center min-w-[140px] max-w-[200px] flex-1 min-h-[70px] relative overflow-hidden backdrop-blur-xl shadow-soft ${
                    isSelected 
                    ? 'bg-brand-purple shadow-[0_20px_40px_rgba(168,85,247,0.4)] border-brand-purple ring-2 ring-white/10' 
                    : 'bg-brand-bg/40 dark:bg-white/5 border-brand-border dark:border-white/10 hover:border-brand-purple/50 hover:bg-brand-hover hover:shadow-md'
                  } ${!active ? 'opacity-30 grayscale' : 'opacity-100'}`}
                >
                  <div className="relative z-10 text-center">
                    <div className={`text-[12px] font-black tracking-tighter uppercase line-clamp-1 transition-all ${isSelected ? 'text-white' : 'text-brand-text-primary dark:text-brand-text-secondary dark:group-hover:text-white'}`}>
                      {cleanFilialName(f).toUpperCase()}
                    </div>
                  </div>

                  {isSelected && (
                    <motion.div 
                      layoutId="glow-bg"
                      className="absolute inset-0 bg-gradient-to-tr from-white/20 via-transparent to-transparent pointer-events-none" 
                    />
                  )}
                </motion.div>
              );
            })}
            </div>
          </div>
        </div>

      <div className="flex flex-wrap gap-2 mb-8 bg-brand-card dark:bg-brand-card/30 p-2 rounded-3xl border border-brand-border/40 dark:border-brand-border/20 w-fit shadow-sm">
        {[
          { id: 'evolution', label: 'Evolução Mensal', icon: BarChart3 },
          { id: 'distribution', label: 'Top Categorias', icon: Box },
          { id: 'partners', label: `Principais ${dashboardConfig.partnersLabel}`, icon: Users }
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as any)}
            className={`flex items-center gap-3 px-6 py-3 rounded-2xl text-[11px] font-black uppercase tracking-widest transition-all cursor-pointer ${
              activeTab === tab.id 
              ? 'bg-brand-blue text-white shadow-lg shadow-brand-blue/20 translate-y-[-2px]' 
              : 'bg-transparent text-brand-text-secondary hover:bg-brand-hover/60 hover:text-brand-text-primary'
            }`}
          >
            <tab.icon className={`w-4 h-4 ${activeTab === tab.id ? 'text-white' : 'text-brand-text-secondary'}`} />
            {tab.label}
          </button>
        ))}
      </div>

      <AnimatePresence mode="wait">
        {activeTab === 'evolution' && (
          <motion.div 
            key="evolution"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="grid grid-cols-1 gap-8"
          >
            {/* Main Chart */}
            <div className="bg-brand-card dark:bg-brand-container border border-brand-border dark:border-white/5 rounded-[3rem] p-6 lg:p-10 premium-shadow premium-glass relative overflow-hidden group">
              <div className="absolute top-0 right-0 w-[400px] h-[400px] bg-brand-blue/5 blur-[100px] -mr-32 -mt-32 opacity-20 pointer-events-none" />
              <div className="flex items-center justify-between mb-12 relative z-10">
                <div className="space-y-1">
                  <h3 className="text-[10px] font-black uppercase tracking-[0.4em] text-brand-text-secondary font-mono flex items-center gap-4">
                    <div className="w-10 h-px bg-brand-blue/40" />
                    Evolução Mensal
                  </h3>
                  <div className="text-[13px] font-black text-brand-text-primary tracking-tight">FLUXO DE {dashboardConfig.actionLabel.toUpperCase()}</div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="w-2.5 h-2.5 rounded-full bg-brand-blue animate-pulse glow-blue" />
                  <span className="text-[9px] font-black text-brand-blue uppercase tracking-[0.2em] bg-brand-blue/10 px-4 py-2 rounded-xl border border-brand-blue/20">SINCRONIZAÇÃO EM TEMPO REAL</span>
                </div>
              </div>
              <div className="h-[500px] w-full relative z-10">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={filteredData.monthly} margin={{ top: 20, right: 10, left: -20, bottom: 0 }}>
                    <defs>
                      <linearGradient id="buyingGradientFinance" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={dashboardConfig.actionLabel === 'Vendas' ? '#38e2a0' : '#4f7cff'} stopOpacity={0.8}/>
                        <stop offset="95%" stopColor={dashboardConfig.actionLabel === 'Vendas' ? '#38e2a0' : '#4f7cff'} stopOpacity={0.1}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={chartColors.grid} />
                    <XAxis 
                      dataKey="name" 
                      axisLine={false} 
                      tickLine={false} 
                      tick={{ fontSize: 10, fill: chartColors.text, fontWeight: 900, textTransform: 'uppercase' }} 
                      dy={15}
                    />
                    <YAxis 
                      axisLine={false} 
                      tickLine={false} 
                      tick={{ fontSize: 9, fill: chartColors.text, fontFamily: 'JetBrains Mono', fontWeight: 700 }}
                      tickFormatter={(v) => `R$ ${v >= 1000 ? (v/1000).toFixed(0) + 'k' : v}`}
                    />
                    <Tooltip 
                      cursor={{ fill: theme === 'dark' ? 'rgba(255, 255, 255, 0.03)' : 'rgba(0, 0, 0, 0.04)' }}
                      contentStyle={{ 
                        backgroundColor: chartColors.tooltipBg, 
                        border: `1px solid ${theme === 'dark' ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.1)'}`, 
                        borderRadius: '20px',
                        boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.2)',
                        backdropFilter: 'blur(12px)',
                        padding: '16px',
                        color: chartColors.tooltipText
                      }}
                      itemStyle={{ fontSize: '14px', color: chartColors.tooltipText, fontWeight: '900' }}
                      labelStyle={{ color: chartColors.text, marginBottom: '10px', fontWeight: '900', fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.2em' }}
                      formatter={(v: any) => [formatFullCurrency(Number(v) || 0), 'Consolidado']}
                    />
                    <Bar 
                      dataKey="value" 
                      fill="url(#buyingGradientFinance)" 
                      radius={[12, 12, 4, 4]} 
                      barSize={48}
                      animationDuration={2000}
                      className="cursor-pointer hover:filter hover:brightness-125 transition-all"
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </motion.div>
        )}

        {activeTab === 'distribution' && (
          <motion.div 
            key="distribution"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="grid grid-cols-1 gap-8"
          >
            {/* Top Categories List View */}
            <div className="bg-brand-card dark:bg-brand-container border border-brand-border dark:border-white/5 rounded-[3rem] p-6 lg:p-10 premium-shadow premium-glass relative overflow-hidden">
              <div className="absolute top-0 right-0 w-[400px] h-[400px] bg-brand-purple/5 blur-[100px] -mr-32 -mt-32 opacity-20 pointer-events-none" />
              
              <div className="flex items-center justify-between mb-12 relative z-10">
                <div className="space-y-1">
                  <h3 className="text-[10px] font-black uppercase tracking-[0.3em] text-brand-text-secondary font-mono flex items-center gap-4">
                    <div className="w-10 h-px bg-brand-purple/40" />
                    DISTRIBUIÇÃO
                  </h3>
                  <div className="text-[13px] font-black text-brand-text-primary tracking-tight">TOP 15 CATEGORIAS</div>
                </div>
                <div className="p-4 bg-brand-purple/10 rounded-2xl border border-brand-purple/20 shadow-lg glow-purple">
                  <Box className="w-6 h-6 text-brand-purple" />
                </div>
              </div>

              <div className="relative z-10 overflow-hidden border border-brand-border dark:border-white/5 rounded-2xl bg-brand-bg/30 dark:bg-brand-card/20 backdrop-blur-sm shadow-sm">
                 <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                       <thead>
                          <tr className="bg-brand-bg/50 dark:bg-brand-card/40 border-b border-brand-border dark:border-white/5">
                             <th className="px-6 py-5 text-[9px] font-black uppercase tracking-[0.2em] text-brand-text-secondary font-mono w-20">RANK</th>
                             <th className="px-6 py-5 text-[9px] font-black uppercase tracking-[0.2em] text-brand-text-secondary font-mono uppercase truncate">NOME DA CATEGORIA ERP</th>
                             <th className="px-6 py-5 text-[9px] font-black uppercase tracking-[0.2em] text-brand-text-secondary font-mono text-right whitespace-nowrap">VOLUME TOTAL</th>
                             <th className="px-6 py-5 text-[9px] font-black uppercase tracking-[0.2em] text-brand-text-secondary font-mono text-center w-[250px]">REPRESENTATIVIDADE</th>
                             <th className="px-6 py-5 text-[9px] font-black uppercase tracking-[0.2em] text-brand-text-secondary font-mono text-center w-24">AÇÃO</th>
                          </tr>
                       </thead>
                       <tbody className="divide-y divide-brand-border opacity-95">
                          {filteredData.top15Groups.map((group: any, idx: number) => {
                             const max = filteredData.top15Groups[0]?.value || 1;
                             const ratio = (group.value / max) * 100;
                             return (
                               <motion.tr 
                                 key={group.fullName}
                                 initial={{ opacity: 0, x: -10 }}
                                 animate={{ opacity: 1, x: 0 }}
                                 transition={{ delay: idx * 0.03 }}
                                 className="group hover:bg-brand-purple/[0.04] transition-all cursor-pointer"
                                 onClick={() => onOpenGroup(group.fullName)}
                               >
                                  <td className="px-6 py-4">
                                     <span className="inline-flex items-center justify-center w-8 h-8 text-[10px] font-black font-mono text-brand-text-primary dark:text-brand-text-secondary bg-gray-100 dark:bg-brand-bg/50 rounded-lg border border-brand-border shadow-sm group-hover:bg-brand-purple group-hover:text-white group-hover:border-brand-purple transition-all duration-300">
                                       {String(idx + 1).padStart(2, '0')}
                                     </span>
                                  </td>
                                  <td className="px-6 py-4">
                                     <div className="flex flex-col">
                                        <div className="text-[13px] font-black text-brand-text-primary group-hover:text-brand-purple transition-colors uppercase tracking-tight line-clamp-1">
                                           {group.fullName}
                                        </div>
                                        <div className="text-[8px] font-black text-brand-text-secondary opacity-60 dark:opacity-40 uppercase tracking-widest mt-0.5 font-mono">
                                           ESTRATÉGICO • ERP_GRP_{idx + 1}
                                        </div>
                                     </div>
                                  </td>
                                  <td className="px-6 py-4 text-right">
                                     <span className="text-[16px] font-black text-brand-text-primary group-hover:text-brand-purple transition-colors font-mono tracking-tighter">
                                        {formatCurrency(group.value)}
                                     </span>
                                  </td>
                                  <td className="px-6 py-4">
                                     <div className="flex items-center gap-4">
                                        <div className="flex-1 h-1.5 bg-gray-100 dark:bg-black/40 rounded-full overflow-hidden p-0.5 shadow-inner border border-brand-border">
                                           <motion.div 
                                             initial={{ width: 0 }}
                                             animate={{ width: `${ratio}%` }}
                                             transition={{ duration: 1.5, ease: "easeOut" }}
                                             className="h-full bg-gradient-to-r from-brand-purple/40 to-brand-purple rounded-full shadow-[0_0_8px_rgba(139,92,246,0.3)] group-hover:shadow-[0_0_12px_rgba(139,92,246,0.5)] transition-all"
                                           />
                                        </div>
                                        <span className="text-[10px] font-black font-mono text-brand-purple w-10 text-right">{Math.round(ratio)}%</span>
                                     </div>
                                  </td>
                                  <td className="px-6 py-4 text-center">
                                     <button className="w-10 h-10 inline-flex items-center justify-center bg-brand-purple/10 text-brand-purple rounded-xl border border-brand-purple/20 group-hover:bg-brand-purple group-hover:text-white group-hover:border-brand-purple group-hover:shadow-lg group-hover:shadow-brand-purple/20 transition-all duration-300">
                                        <ChevronRight className="w-5 h-5 group-hover:translate-x-0.5 transition-transform" />
                                     </button>
                                  </td>
                               </motion.tr>
                             );
                          })}
                       </tbody>
                    </table>
                 </div>
              </div>
            </div>
          </motion.div>
        )}

        {activeTab === 'partners' && (
          <motion.div 
            key="partners"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="grid grid-cols-1 gap-8"
          >
            {/* Ranking / Concentration List View */}
            <div className="bg-brand-card dark:bg-brand-container border border-brand-border dark:border-white/5 rounded-[3rem] p-6 lg:p-10 premium-shadow premium-glass relative overflow-hidden">
              <div className="absolute top-0 right-0 w-[400px] h-[400px] bg-brand-green/5 blur-[100px] -mr-32 -mt-32 opacity-20 pointer-events-none" />
              
              <div className="flex items-center justify-between mb-12 relative z-10">
                <div className="space-y-1">
                  <h3 className="text-[10px] font-black uppercase tracking-[0.3em] text-brand-text-secondary font-mono flex items-center gap-4">
                    <div className="w-10 h-px bg-brand-green/40" />
                    RANKING E CONCENTRAÇÃO
                  </h3>
                  <div className="text-[13px] font-black text-brand-text-primary tracking-tight uppercase">PRINCIPAIS {dashboardConfig.partnersLabel}</div>
                </div>
                <div className="flex items-center gap-3 bg-brand-green/10 px-5 py-2.5 rounded-2xl border border-brand-green/20 shadow-lg glow-green">
                  <Users className="w-4 h-4 text-brand-green" />
                  <span className="text-[10px] font-black text-brand-green uppercase tracking-[0.2em]">{filteredData.topPartners.length} LÍDERES</span>
                </div>
              </div>

              <div className="relative z-10 overflow-hidden border border-brand-border dark:border-white/5 rounded-2xl bg-brand-bg/30 dark:bg-brand-card/20 backdrop-blur-sm shadow-sm">
                 <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                       <thead>
                          <tr className="bg-brand-bg/50 dark:bg-brand-card/40 border-b border-brand-border dark:border-white/5">
                             <th className="px-6 py-5 text-[9px] font-black uppercase tracking-[0.2em] text-brand-text-secondary font-mono w-20">RANK</th>
                             <th className="px-6 py-5 text-[9px] font-black uppercase tracking-[0.2em] text-brand-text-secondary font-mono uppercase truncate">NOME DO {dashboardConfig.partnersLabel}</th>
                             <th className="px-6 py-5 text-[9px] font-black uppercase tracking-[0.2em] text-brand-text-secondary font-mono text-right whitespace-nowrap">VOLUME TOTAL</th>
                             <th className="px-6 py-5 text-[9px] font-black uppercase tracking-[0.2em] text-brand-text-secondary font-mono text-center w-[250px]">REPRESENTATIVIDADE</th>
                             <th className="px-6 py-5 text-[9px] font-black uppercase tracking-[0.2em] text-brand-text-secondary font-mono text-center w-24">AÇÃO</th>
                          </tr>
                       </thead>
                       <tbody className="divide-y divide-brand-border opacity-95">
                          {filteredData.topPartners.map((partner: any, idx: number) => {
                             const max = filteredData.topPartners[0]?.value || 1;
                             const ratio = (partner.value / max) * 100;
                             return (
                               <motion.tr 
                                 key={partner.name}
                                 initial={{ opacity: 0, x: -10 }}
                                 animate={{ opacity: 1, x: 0 }}
                                 transition={{ delay: idx * 0.03 }}
                                 className="group hover:bg-brand-green/[0.04] transition-all cursor-pointer"
                                 onClick={() => onOpenPartner(partner.name)}
                               >
                                  <td className="px-6 py-4">
                                     <span className="inline-flex items-center justify-center w-8 h-8 text-[10px] font-black font-mono text-brand-text-primary dark:text-brand-text-secondary bg-gray-100 dark:bg-brand-bg/50 rounded-lg border border-brand-border shadow-sm group-hover:bg-brand-green group-hover:text-white group-hover:border-brand-green transition-all duration-300">
                                       {String(idx + 1).padStart(2, '0')}
                                     </span>
                                  </td>
                                  <td className="px-6 py-4">
                                     <div className="flex flex-col">
                                        <div className="text-[13px] font-black text-brand-text-primary group-hover:text-brand-green transition-colors uppercase tracking-tight line-clamp-1">
                                           {partner.name}
                                        </div>
                                        <div className="text-[8px] font-black text-brand-text-secondary opacity-60 dark:opacity-40 uppercase tracking-widest mt-0.5">
                                           ID: {(idx + 1000).toString(16).toUpperCase()} • PREPOSTO
                                        </div>
                                     </div>
                                  </td>
                                  <td className="px-6 py-4 text-right">
                                     <span className="text-[16px] font-black text-brand-text-primary group-hover:text-brand-green transition-colors font-mono tracking-tighter">
                                        {formatCurrency(partner.value)}
                                     </span>
                                  </td>
                                  <td className="px-6 py-4">
                                     <div className="flex items-center gap-4">
                                        <div className="flex-1 h-1.5 bg-gray-100 dark:bg-black/40 rounded-full overflow-hidden p-0.5 shadow-inner border border-brand-border">
                                           <motion.div 
                                             initial={{ width: 0 }}
                                             animate={{ width: `${ratio}%` }}
                                             transition={{ duration: 1.5, ease: "easeOut" }}
                                             className="h-full bg-gradient-to-r from-brand-green/40 to-brand-green rounded-full shadow-[0_0_8px_rgba(34,197,94,0.3)] group-hover:shadow-[0_0_12px_rgba(34,197,94,0.5)] transition-all"
                                           />
                                        </div>
                                        <span className="text-[10px] font-black font-mono text-brand-green w-10 text-right">{Math.round(ratio)}%</span>
                                     </div>
                                  </td>
                                  <td className="px-6 py-4 text-center">
                                     <button className="w-10 h-10 inline-flex items-center justify-center bg-brand-green/10 text-brand-green rounded-xl border border-brand-green/20 group-hover:bg-brand-green group-hover:text-white group-hover:border-brand-green group-hover:shadow-lg group-hover:shadow-brand-green/20 transition-all duration-300">
                                        <ChevronRight className="w-5 h-5 group-hover:translate-x-0.5 transition-transform" />
                                     </button>
                                  </td>
                               </motion.tr>
                             );
                          })}
                       </tbody>
                    </table>
                 </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
