/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { 
  AlertCircle, 
  AlertTriangle, 
  Clock, 
  CheckCircle2, 
  TrendingUp, 
  EyeOff, 
  Activity,
  RefreshCcw,
  ShieldCheck
} from 'lucide-react';

export const CRIT_LABELS: Record<string, string> = {
  URGENTE: 'Ruptura',
  RUPTURA: 'Ruptura',
  COMPRAR_JA: 'Crítico',
  'REPOSIÇÃO': 'Reposição',
  COMPRAR_BREVE: 'Preventivo',
  OK: 'Saudável',
  'SAUDÁVEL': 'Saudável',
  ESTOQUE_ALTO: 'Excesso',
  EXCESSO: 'Excesso',
  SEM_MOVIMENTO: 'Sem Movimento',
  SEM_DEMANDA: 'Sem Demanda',
  'CRÍTICO': 'Risco Crítico',
  'MÉDIO': 'Risco Médio',
  'BAIXO': 'Risco Baixo'
};

export const CRIT_COLORS_LIGHT: Record<string, string> = {
  URGENTE: '#b91c1c',       // Red 700 (High contrast)
  RUPTURA: '#b91c1c',       // Red 700
  COMPRAR_JA: '#b45309',     // Amber 700
  'REPOSIÇÃO': '#b45309',    // Amber 700
  COMPRAR_BREVE: '#0f766e',  // Teal 700
  OK: '#15803d',             // Green 700
  'SAUDÁVEL': '#15803d',     // Green 700
  ESTOQUE_ALTO: '#6d28d9',   // Purple 700
  EXCESSO: '#6d28d9',        // Purple 700
  SEM_MOVIMENTO: '#475569',  // Slate 600
  SEM_DEMANDA: '#64748b',    // Slate 500
  'CRÍTICO': '#be123c',      // Rose 700
  'MÉDIO': '#b45309',        // Amber 700
  'BAIXO': '#15803d'         // Green 700
};

export const CRIT_COLORS_DARK: Record<string, string> = {
  URGENTE: '#f87171',       // Red 400
  RUPTURA: '#f87171',       // Red 400
  COMPRAR_JA: '#fbbf24',     // Amber 400
  'REPOSIÇÃO': '#fbbf24',    // Amber 400
  COMPRAR_BREVE: '#22d3ee',  // Cyan 400
  OK: '#34d399',             // Emerald 400
  'SAUDÁVEL': '#34d399',     // Emerald 400
  ESTOQUE_ALTO: '#a78bfa',   // Purple 400
  EXCESSO: '#a78bfa',        // Purple 400
  SEM_MOVIMENTO: '#94a3b8',  // Slate 400
  SEM_DEMANDA: '#94a3b8',    // Slate 400
  'CRÍTICO': '#fb7185',      // Rose 400
  'MÉDIO': '#fbbf24',        // Amber 400
  'BAIXO': '#34d399'         // Emerald 400
};

export const CRIT_COLORS = CRIT_COLORS_DARK;

export const CRIT_ICONS: Record<string, any> = {
  URGENTE: AlertCircle,
  RUPTURA: AlertCircle,
  COMPRAR_JA: AlertTriangle,
  'REPOSIÇÃO': AlertTriangle,
  COMPRAR_BREVE: Clock,
  OK: CheckCircle2,
  'SAUDÁVEL': CheckCircle2,
  ESTOQUE_ALTO: TrendingUp,
  EXCESSO: TrendingUp,
  SEM_MOVIMENTO: EyeOff,
  SEM_DEMANDA: EyeOff,
  'CRÍTICO': AlertCircle,
  'MÉDIO': Activity,
  'BAIXO': CheckCircle2
};

export function StatusPill({ status, theme }: { status: string, theme: 'light' | 'dark' }) {
  const normStatus = (status || '').toUpperCase();
  const label = CRIT_LABELS[normStatus] || status;
  const isDark = theme === 'dark';
  const colorMap = isDark ? CRIT_COLORS_DARK : CRIT_COLORS_LIGHT;
  const color = colorMap[normStatus] || (isDark ? '#a1a1aa' : '#71717a');
  const Icon = CRIT_ICONS[normStatus] || Activity;

  const bgOpacity = isDark ? '24' : '12';
  const borderOpacity = isDark ? '4d' : '22';

  return (
    <span 
      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[9px] font-black uppercase tracking-[0.1em] border shadow-sm transition-all hover:scale-105"
      style={{ 
        backgroundColor: `${color}${bgOpacity}`, 
        color: color, 
        borderColor: `${color}${borderOpacity}`
      }}
    >
      <div className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ backgroundColor: color }} />
      <Icon className="w-3 h-3" />
      {label}
    </span>
  );
}

export function TransferStatusBadge({ label }: { label: string }) {
  if (!label || label === '-') return null;
  const isPartial = label.includes('Parcial') || label.includes('Compra');
  
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[8px] font-black uppercase tracking-widest border transition-all hover:brightness-110 cursor-default ${
      isPartial 
        ? 'bg-brand-orange/10 text-brand-orange border-brand-orange/20 shadow-orange-500/5' 
        : 'bg-brand-green/10 text-brand-green border-brand-green/20 shadow-green-500/5'
    }`}>
      {isPartial ? <RefreshCcw className="w-2.5 h-2.5" /> : <ShieldCheck className="w-2.5 h-2.5" />}
      {label}
    </span>
  );
}
