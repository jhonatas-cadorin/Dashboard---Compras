/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useCallback } from 'react';
import { 
  TrendingUp, 
  TrendingDown, 
  Activity, 
  Sparkles, 
  Check, 
  AlertTriangle 
} from 'lucide-react';
import { 
  ResponsiveContainer, 
  ScatterChart, 
  Scatter, 
  XAxis, 
  YAxis, 
  ZAxis, 
  CartesianGrid, 
  Tooltip, 
  ReferenceLine 
} from 'recharts';
import { DashboardData } from '../types';
import { cleanFilialName } from '../utils/processFile';

export const MONTH_NAMES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
export const FULL_MONTH_NAMES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

export interface ItemSeasonalityScatterSectionProps {
  item: any;
  selectedBranch: any;
  data: DashboardData;
  theme: 'light' | 'dark';
  chartColors: {
    stroke: string;
    grid: string;
    text: string;
    tooltipBg: string;
    tooltipText: string;
  };
}

export function ItemSeasonalityScatterSection({
  item,
  selectedBranch,
  data,
  theme,
  chartColors
}: ItemSeasonalityScatterSectionProps) {
  const [scatterViewMode, setScatterViewMode] = useState<'seasonality' | 'timeline'>('seasonality');

  // Array de consumo mensal ativo (da filial selecionada ou do item original)
  const activeMeses: number[] = useMemo(() => {
    const raw = (selectedBranch ? selectedBranch.meses : item.meses) || [];
    const result = Array(12).fill(0);
    for (let i = 0; i < 12; i++) {
      result[i] = Number(raw[i]) || 0;
    }
    return result;
  }, [selectedBranch, item.meses]);

  // Estatísticas de sazonalidade e projeções para os próximos 3 meses
  const seasonalityStats = useMemo(() => {
    const totalConsumo = activeMeses.reduce((acc, v) => acc + (Number(v) || 0), 0);
    const mediaHistorica = totalConsumo / 12;

    // Calcular desvio padrão e coeficiente de variação histórica
    const variance = activeMeses.reduce((acc, v) => acc + Math.pow(v - mediaHistorica, 2), 0) / 12;
    const stdDev = Math.sqrt(variance);
    const coefVariacao = mediaHistorica > 0 ? Math.round((stdDev / mediaHistorica) * 100) : 0;

    // Histórico multianual se disponível
    const yearsAvailable = item.mesesByYear ? Object.keys(item.mesesByYear).map(y => parseInt(y, 10)) : [];

    // Fatores sazonais mensais
    const seasonalFactors: number[] = Array(12).fill(1.0);
    for (let m = 0; m < 12; m++) {
      if (yearsAvailable.length > 1) {
        let sumMonth = 0;
        let countYears = 0;
        yearsAvailable.forEach(yr => {
          const mVal = item.mesesByYear[yr]?.[m];
          if (mVal !== undefined) {
            sumMonth += Number(mVal) || 0;
            countYears++;
          }
        });
        const avgMonth = countYears > 0 ? sumMonth / countYears : activeMeses[m];
        const rawFactor = mediaHistorica > 0 ? avgMonth / mediaHistorica : 1.0;
        seasonalFactors[m] = Math.max(0.2, Math.min(2.8, (rawFactor * 0.85) + 0.15));
      } else {
        const rawFactor = mediaHistorica > 0 ? activeMeses[m] / mediaHistorica : 1.0;
        seasonalFactors[m] = Math.max(0.2, Math.min(2.8, (rawFactor * 0.85) + 0.15));
      }
    }

    // Identificar mês de referência (base de partida)
    let baseMonthIdx = -1;
    if (data?.latestMonth && data.latestMonth >= 1 && data.latestMonth <= 12) {
      baseMonthIdx = data.latestMonth - 1;
    } else {
      for (let i = 11; i >= 0; i--) {
        if (activeMeses[i] > 0) {
          baseMonthIdx = i;
          break;
        }
      }
      if (baseMonthIdx === -1) {
        baseMonthIdx = new Date().getMonth();
      }
    }

    // Próximos 3 meses calculados ciclicamente
    const m1 = (baseMonthIdx + 1) % 12;
    const m2 = (baseMonthIdx + 2) % 12;
    const m3 = (baseMonthIdx + 3) % 12;

    // Taxa basal de consumo recente (com suavização)
    const movRecente3M = item.mov3 > 0 ? item.mov3 / 3 : mediaHistorica;
    const taxaBase = movRecente3M > 0
      ? (0.6 * movRecente3M + 0.4 * mediaHistorica)
      : (mediaHistorica > 0 ? mediaHistorica : (item.suggestedPurchase > 0 ? item.suggestedPurchase / 4 : 0));

    // Projeções dos 3 meses futuros aplicando a sazonalidade prevista
    const proj1 = Math.max(0, Math.round(taxaBase * seasonalFactors[m1]));
    const proj2 = Math.max(0, Math.round(taxaBase * seasonalFactors[m2]));
    const proj3 = Math.max(0, Math.round(taxaBase * seasonalFactors[m3]));

    const projectedMonths = [
      {
        offset: 1,
        mIdx: m1,
        name: MONTH_NAMES[m1],
        fullName: FULL_MONTH_NAMES[m1],
        sFactor: seasonalFactors[m1],
        sPct: Math.round(seasonalFactors[m1] * 100),
        projVal: proj1,
        diffUnits: proj1 - Math.round(mediaHistorica),
        diffPct: mediaHistorica > 0 ? Math.round(((proj1 - mediaHistorica) / mediaHistorica) * 100) : 0
      },
      {
        offset: 2,
        mIdx: m2,
        name: MONTH_NAMES[m2],
        fullName: FULL_MONTH_NAMES[m2],
        sFactor: seasonalFactors[m2],
        sPct: Math.round(seasonalFactors[m2] * 100),
        projVal: proj2,
        diffUnits: proj2 - Math.round(mediaHistorica),
        diffPct: mediaHistorica > 0 ? Math.round(((proj2 - mediaHistorica) / mediaHistorica) * 100) : 0
      },
      {
        offset: 3,
        mIdx: m3,
        name: MONTH_NAMES[m3],
        fullName: FULL_MONTH_NAMES[m3],
        sFactor: seasonalFactors[m3],
        sPct: Math.round(seasonalFactors[m3] * 100),
        projVal: proj3,
        diffUnits: proj3 - Math.round(mediaHistorica),
        diffPct: mediaHistorica > 0 ? Math.round(((proj3 - mediaHistorica) / mediaHistorica) * 100) : 0
      }
    ];

    const totalProj3M = proj1 + proj2 + proj3;
    const mediaTrimestralHist = Math.round(mediaHistorica * 3);
    const deltaTrimestralPct = mediaTrimestralHist > 0
      ? Math.round(((totalProj3M - mediaTrimestralHist) / mediaTrimestralHist) * 100)
      : 0;

    // Diagnóstico de cobertura de estoque para os 3 meses
    const saldoAtual = Number(item.saldo) || 0;
    const estoqueCobreProjecao = saldoAtual >= totalProj3M;
    const saldoFaltante = Math.max(0, totalProj3M - saldoAtual);

    return {
      totalConsumo,
      mediaHistorica,
      stdDev,
      coefVariacao,
      baseMonthIdx,
      baseMonthName: FULL_MONTH_NAMES[baseMonthIdx],
      seasonalFactors,
      projectedMonths,
      totalProj3M,
      mediaTrimestralHist,
      deltaTrimestralPct,
      saldoAtual,
      estoqueCobreProjecao,
      saldoFaltante
    };
  }, [activeMeses, item, data?.latestMonth]);

  // Pontos de dados para o ScatterChart
  const scatterPoints = useMemo(() => {
    const { mediaHistorica, seasonalFactors, projectedMonths } = seasonalityStats;

    // 12 Pontos de Consumo Histórico Mensal
    const historical = activeMeses.map((val, i) => {
      const sPct = Math.round(seasonalFactors[i] * 100);
      const diffUnits = val - Math.round(mediaHistorica);
      const diffPct = mediaHistorica > 0 ? Math.round(((val - mediaHistorica) / mediaHistorica) * 100) : 0;
      return {
        id: `hist-${i}`,
        x: scatterViewMode === 'seasonality' ? sPct : (i + 1),
        y: val,
        z: Math.max(60, Math.min(220, val + 40)),
        name: MONTH_NAMES[i],
        fullName: FULL_MONTH_NAMES[i],
        type: 'hist',
        typeLabel: 'Consumo Histórico',
        monthIdx: i,
        seasonalityPct: sPct,
        deviationUnits: diffUnits,
        deviationPct: diffPct
      };
    });

    // 3 Pontos de Sazonalidade Prevista
    const projected = projectedMonths.map((p) => {
      return {
        id: `proj-${p.offset}`,
        x: scatterViewMode === 'seasonality' ? p.sPct : (12 + p.offset),
        y: p.projVal,
        z: 190,
        name: `${p.name} (Prev.)`,
        fullName: `${p.fullName} (+${p.offset}º Mês)`,
        label: `M+${p.offset}`,
        type: 'proj',
        typeLabel: `Sazonalidade Prevista (+${p.offset}M)`,
        monthIdx: p.mIdx,
        seasonalityPct: p.sPct,
        deviationUnits: p.diffUnits,
        deviationPct: p.diffPct,
        offset: p.offset
      };
    });

    return { historical, projected };
  }, [activeMeses, seasonalityStats, scatterViewMode]);

  // Limites dinâmicos do eixo X
  const xLimits = useMemo(() => {
    if (scatterViewMode === 'timeline') {
      return { min: 0.5, max: 15.5 };
    }
    const allX = [...scatterPoints.historical, ...scatterPoints.projected].map(p => p.x);
    const minVal = allX.length > 0 ? Math.min(...allX) : 80;
    const maxVal = allX.length > 0 ? Math.max(...allX) : 120;
    const min = Math.max(0, Math.floor((minVal - 15) / 10) * 10);
    const max = Math.max(130, Math.ceil((maxVal + 15) / 10) * 10);
    return { min, max };
  }, [scatterPoints, scatterViewMode]);

  // Renderizadores de formas customizadas dos pontos
  const renderHistoricalShape = useCallback((props: any) => {
    const { cx, cy } = props;
    if (cx == null || cy == null || isNaN(cx) || isNaN(cy)) return null;
    return (
      <g className="cursor-pointer transition-all">
        <circle 
          cx={cx} 
          cy={cy} 
          r={6.5} 
          fill={theme === 'dark' ? '#3b82f6' : '#2563eb'} 
          fillOpacity={0.8} 
          stroke={theme === 'dark' ? '#93c5fd' : '#1d4ed8'} 
          strokeWidth={2} 
        />
      </g>
    );
  }, [theme]);

  const renderProjectedShape = useCallback((props: any) => {
    const { cx, cy } = props;
    if (cx == null || cy == null || isNaN(cx) || isNaN(cy)) return null;
    return (
      <g className="cursor-pointer transition-all">
        <circle 
          cx={cx} 
          cy={cy} 
          r={12} 
          fill="#f59e0b" 
          fillOpacity={0.18} 
          stroke="#f59e0b" 
          strokeWidth={1.5} 
          strokeDasharray="3 3" 
        />
        <polygon 
          points={`${cx},${cy - 8} ${cx + 7},${cy} ${cx},${cy + 8} ${cx - 7},${cy}`} 
          fill="#f59e0b" 
          stroke="#ffffff" 
          strokeWidth={2} 
        />
      </g>
    );
  }, []);

  // Tooltip com informações semânticas e contraste
  const renderCustomTooltip = ({ active, payload }: any) => {
    if (!active || !payload || !payload.length) return null;
    const pt = payload[0].payload;
    if (!pt) return null;
    const isProj = pt.type === 'proj';

    return (
      <div className="bg-brand-container border border-brand-border rounded-xl p-3.5 shadow-2xl backdrop-blur-md min-w-[240px] text-xs">
        <div className="flex items-center justify-between gap-2 mb-2 pb-2 border-b border-brand-border/40">
          <span className={`text-[8px] font-black uppercase tracking-wider px-2 py-0.5 rounded font-mono ${
            isProj 
              ? 'bg-amber-500/10 text-amber-500 border border-amber-500/20' 
              : 'bg-brand-blue/10 text-brand-blue border border-brand-blue/20'
          }`}>
            {pt.typeLabel}
          </span>
          <span className="text-[10px] font-black text-brand-text-primary uppercase font-mono">
            {pt.fullName}
          </span>
        </div>

        <div className="space-y-1.5 font-mono">
          <div className="flex justify-between items-center">
            <span className="text-brand-text-secondary text-[11px]">
              {isProj ? 'Consumo Previsto:' : 'Consumo Real:'}
            </span>
            <span className="font-black text-sm text-brand-text-primary dark:text-white tabular-nums">
              {Number(pt.y).toLocaleString()} <span className="text-[9px] text-brand-text-secondary">{item.un || 'UN'}</span>
            </span>
          </div>

          <div className="flex justify-between items-center">
            <span className="text-brand-text-secondary text-[11px]">Índice Sazonal:</span>
            <span className={`font-black text-xs tabular-nums ${
              pt.seasonalityPct > 105 
                ? 'text-emerald-500' 
                : pt.seasonalityPct < 95 
                  ? 'text-amber-500' 
                  : 'text-brand-text-primary dark:text-white'
            }`}>
              {pt.seasonalityPct}% 
              <span className="text-[9px] opacity-75 font-normal ml-1">
                ({pt.seasonalityPct >= 100 ? `+${pt.seasonalityPct - 100}%` : `${pt.seasonalityPct - 100}%`})
              </span>
            </span>
          </div>

          <div className="flex justify-between items-center">
            <span className="text-brand-text-secondary text-[11px]">Desvio vs Média:</span>
            <span className={`font-bold text-[11px] tabular-nums ${
              pt.deviationUnits >= 0 ? 'text-emerald-500' : 'text-rose-500'
            }`}>
              {pt.deviationUnits >= 0 ? `+${pt.deviationUnits.toLocaleString()}` : pt.deviationUnits.toLocaleString()} {item.un || 'UN'} 
              <span className="ml-1 opacity-80">({pt.deviationPct >= 0 ? `+${pt.deviationPct}%` : `${pt.deviationPct}%`})</span>
            </span>
          </div>
        </div>

        <div className="mt-2.5 pt-2 border-t border-brand-border/30 text-[9px] text-brand-text-secondary leading-tight">
          {isProj ? (
            pt.seasonalityPct > 115 
              ? '🔥 Pico sazonal previsto. Recomendada reposição antecipada para evitar ruptura.'
              : pt.seasonalityPct < 85
                ? '📉 Demanda sazonal reduzida. Atenção ao capital parado.'
                : '⚡ Demanda prevista em linha com o comportamento histórico.'
          ) : (
            pt.y === 0 
              ? '⚠️ Mês sem movimentação registrada no histórico.'
              : pt.seasonalityPct > 120 
                ? 'Mês histórico de consumo concentrado.'
                : 'Consumo regular dentro do padrão anual.'
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="bg-brand-card dark:bg-brand-card/20 border border-brand-border rounded-[1.5rem] p-5 shadow-sm space-y-5">
      {/* Header com Título e Alternância de Visão */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-brand-border/40">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-amber-500/10 text-amber-500 border border-amber-500/20">
              <Sparkles className="w-4 h-4" />
            </span>
            <h3 className="text-[10px] font-black text-brand-text-primary dark:text-white uppercase tracking-widest font-mono">
              DISPERSÃO: CONSUMO HISTÓRICO MENSAL VS SAZONALIDADE PREVISTA (+3 MESES)
            </h3>
          </div>
          <p className="text-[9px] text-brand-text-secondary font-medium mt-1">
            Contraste entre os 12 meses de consumo histórico real e a projeção sazonal para o próximo trimestre ({selectedBranch ? cleanFilialName(selectedBranch.filial) : cleanFilialName(item.filial)}).
          </p>
        </div>

        {/* Segmented Control de Modo */}
        <div className="flex items-center p-1 bg-black/5 dark:bg-black/30 rounded-xl border border-brand-border/40 shrink-0 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setScatterViewMode('seasonality')}
            className={`px-3 py-1.5 text-[9px] font-black uppercase tracking-wider rounded-lg transition-all cursor-pointer ${
              scatterViewMode === 'seasonality'
                ? 'bg-brand-container dark:bg-brand-card text-brand-text-primary shadow-sm border border-brand-border/60'
                : 'text-brand-text-secondary hover:text-brand-text-primary'
            }`}
          >
            Sazonalidade (%) × Volume
          </button>
          <button
            type="button"
            onClick={() => setScatterViewMode('timeline')}
            className={`px-3 py-1.5 text-[9px] font-black uppercase tracking-wider rounded-lg transition-all cursor-pointer ${
              scatterViewMode === 'timeline'
                ? 'bg-brand-container dark:bg-brand-card text-brand-text-primary shadow-sm border border-brand-border/60'
                : 'text-brand-text-secondary hover:text-brand-text-primary'
            }`}
          >
            Cronograma (12M + 3M)
          </button>
        </div>
      </div>

      {/* 3 Cartões de Sazonalidade dos Próximos 3 Meses */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {seasonalityStats.projectedMonths.map((p, idx) => (
          <div 
            key={idx}
            className="bg-white/40 dark:bg-black/20 border border-brand-border dark:border-white/5 rounded-2xl p-3.5 hover:border-amber-500/30 transition-all flex flex-col justify-between group shadow-sm"
          >
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <span className="text-[8px] font-black px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-500 border border-amber-500/20 font-mono uppercase">
                  +{idx + 1}º Mês
                </span>
                <span className="text-[11px] font-black text-brand-text-primary dark:text-white uppercase font-mono">
                  {p.fullName}
                </span>
              </div>
              {p.sPct > 105 ? (
                <TrendingUp className="w-4 h-4 text-emerald-500" />
              ) : p.sPct < 95 ? (
                <TrendingDown className="w-4 h-4 text-amber-500" />
              ) : (
                <Activity className="w-4 h-4 text-brand-blue" />
              )}
            </div>

            <div className="my-1.5 flex items-baseline justify-between">
              <div>
                <span className="text-[7.5px] font-bold text-brand-text-secondary uppercase opacity-70 block font-mono">Demanda Prevista</span>
                <span className="text-base font-black text-brand-text-primary dark:text-white font-mono tabular-nums">
                  {p.projVal.toLocaleString()} <span className="text-[8px] font-bold text-brand-text-secondary uppercase">{item.un || 'UN'}</span>
                </span>
              </div>
              <div className="text-right">
                <span className="text-[7.5px] font-bold text-brand-text-secondary uppercase opacity-70 block font-mono">Fator Sazonal</span>
                <span className={`text-xs font-black font-mono tabular-nums ${p.sPct >= 100 ? 'text-emerald-500' : 'text-amber-500'}`}>
                  {p.sPct}% <span className="text-[9px] font-normal">({p.sPct >= 100 ? `+${p.sPct - 100}%` : `${p.sPct - 100}%`})</span>
                </span>
              </div>
            </div>

            <div className="text-[8px] text-brand-text-secondary flex justify-between items-center pt-2 border-t border-brand-border/30 dark:border-white/5 font-mono">
              <span>Desvio vs Média:</span>
              <span className={`font-bold tabular-nums ${p.diffUnits >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                {p.diffUnits >= 0 ? `+${p.diffUnits.toLocaleString()}` : p.diffUnits.toLocaleString()} {item.un || 'UN'} ({p.diffPct >= 0 ? `+${p.diffPct}%` : `${p.diffPct}%`})
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Gráfico de Dispersão */}
      <div className="h-[270px] w-full pt-1">
        <ResponsiveContainer width="100%" height="100%">
          <ScatterChart margin={{ top: 20, right: 30, bottom: 20, left: 10 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={chartColors.grid} />
            <XAxis 
              type="number" 
              dataKey="x" 
              name={scatterViewMode === 'seasonality' ? 'Índice de Sazonalidade' : 'Mês / Período'} 
              domain={[xLimits.min, xLimits.max]} 
              ticks={scatterViewMode === 'timeline' ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15] : undefined}
              tickFormatter={(v: number) => {
                if (scatterViewMode === 'seasonality') return `${v}%`;
                if (v >= 1 && v <= 12) return MONTH_NAMES[v - 1];
                if (v === 13) return `+1M (${seasonalityStats.projectedMonths[0]?.name})`;
                if (v === 14) return `+2M (${seasonalityStats.projectedMonths[1]?.name})`;
                if (v === 15) return `+3M (${seasonalityStats.projectedMonths[2]?.name})`;
                return `${v}`;
              }}
              tick={{ fill: chartColors.text, fontSize: 8.5, fontWeight: 700 }}
              tickLine={false}
              axisLine={{ stroke: chartColors.grid }}
            />
            <YAxis 
              type="number" 
              dataKey="y" 
              name="Consumo" 
              tick={{ fill: chartColors.text, fontSize: 8.5, fontWeight: 700 }}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v: number) => Number(v).toLocaleString()}
            />
            <ZAxis type="number" dataKey="z" range={[60, 200]} />
            <Tooltip content={renderCustomTooltip} cursor={{ strokeDasharray: '3 3', stroke: chartColors.stroke }} />
            
            {/* Linhas de Referência */}
            <ReferenceLine 
              y={Math.round(seasonalityStats.mediaHistorica)} 
              stroke={chartColors.stroke} 
              strokeDasharray="4 4" 
              strokeWidth={1.5}
              label={{ 
                value: `Média: ${Math.round(seasonalityStats.mediaHistorica)} ${item.un || 'un'}`, 
                fill: chartColors.text, 
                fontSize: 8.5, 
                fontWeight: 700, 
                position: 'right' 
              }} 
            />
            {scatterViewMode === 'seasonality' && (
              <ReferenceLine 
                x={100} 
                stroke="#f59e0b" 
                strokeDasharray="3 3" 
                strokeWidth={1.2}
                label={{ 
                  value: '100% (Neutro)', 
                  fill: '#f59e0b', 
                  fontSize: 8, 
                  fontWeight: 700, 
                  position: 'top' 
                }} 
              />
            )}
            {scatterViewMode === 'timeline' && (
              <ReferenceLine 
                x={12.5} 
                stroke="#f59e0b" 
                strokeDasharray="3 3" 
                strokeWidth={1.2}
                label={{ 
                  value: 'Início Projeção +3M', 
                  fill: '#f59e0b', 
                  fontSize: 8, 
                  fontWeight: 700, 
                  position: 'top' 
                }} 
              />
            )}

            {/* Séries de Dispersão */}
            <Scatter 
              name="Consumo Histórico Mensal" 
              data={scatterPoints.historical} 
              shape={renderHistoricalShape} 
            />
            <Scatter 
              name="Sazonalidade Prevista (+3 Meses)" 
              data={scatterPoints.projected} 
              shape={renderProjectedShape} 
            />
          </ScatterChart>
        </ResponsiveContainer>
      </div>

      {/* Legenda Customizada e Síntese de Contraste */}
      <div className="pt-3 border-t border-brand-border/40 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 text-[8.5px] font-mono font-black">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full bg-brand-blue/80 border border-brand-blue inline-block shadow-sm" />
              <span className="text-brand-text-secondary uppercase">12 Meses de Consumo Histórico Real</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rotate-45 bg-amber-500 border border-white inline-block shadow-sm" />
              <span className="text-amber-500 uppercase">Sazonalidade Prevista (+3 Meses)</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-4 border-b-2 border-dashed border-blue-500 inline-block" />
              <span className="text-brand-text-secondary opacity-70 uppercase">Média Histórica ({Math.round(seasonalityStats.mediaHistorica)} un/mês)</span>
            </div>
          </div>

          <div className="text-brand-text-secondary opacity-70 uppercase">
            Volatilidade Histórica (CV): <strong className="text-brand-text-primary dark:text-white">{seasonalityStats.coefVariacao}%</strong>
          </div>
        </div>

        {/* Banner de Diagnóstico do Trimestre */}
        <div className="p-3.5 rounded-xl bg-white/60 dark:bg-black/30 border border-brand-border/60 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
              seasonalityStats.estoqueCobreProjecao
                ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
                : 'bg-rose-500/10 text-rose-500 border-rose-500/20'
            }`}>
              {seasonalityStats.estoqueCobreProjecao ? <Check className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
            </div>
            <div>
              <div className="text-[9px] font-black text-brand-text-primary dark:text-white uppercase font-mono">
                Demanda Prevista para o Trimestre (+3M): <span className="text-brand-blue dark:text-brand-cyan">{seasonalityStats.totalProj3M.toLocaleString()} {item.un || 'UN'}</span>
                <span className="ml-2 font-normal text-brand-text-secondary">
                  ({seasonalityStats.deltaTrimestralPct >= 0 ? `+${seasonalityStats.deltaTrimestralPct}%` : `${seasonalityStats.deltaTrimestralPct}%`} vs média histórica)
                </span>
              </div>
              <div className="text-[8.5px] text-brand-text-secondary mt-0.5">
                {seasonalityStats.estoqueCobreProjecao ? (
                  <span>Saldo atual ({seasonalityStats.saldoAtual.toLocaleString()} {item.un || 'UN'}) atende à demanda sazonal esperada para os próximos 3 meses.</span>
                ) : (
                  <span className="text-rose-500 dark:text-rose-400 font-semibold">
                    Atenção: Saldo atual ({seasonalityStats.saldoAtual.toLocaleString()} {item.un || 'UN'}) é insuficiente para cobrir a projeção de 3 meses. Déficit projetado de {seasonalityStats.saldoFaltante.toLocaleString()} {item.un || 'UN'}.
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 self-end sm:self-auto font-mono text-[9px]">
            <div className="text-right">
              <span className="text-brand-text-secondary opacity-60 uppercase block text-[7.5px]">Média Trimestre Hist.</span>
              <span className="font-bold text-brand-text-primary dark:text-white">{seasonalityStats.mediaTrimestralHist.toLocaleString()} {item.un || 'UN'}</span>
            </div>
            <div className="h-6 w-px bg-brand-border/40" />
            <div className="text-right">
              <span className="text-brand-text-secondary opacity-60 uppercase block text-[7.5px]">Projeção Trimestre</span>
              <span className="font-bold text-amber-500">{seasonalityStats.totalProj3M.toLocaleString()} {item.un || 'UN'}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
