import React, { useState, useMemo, useEffect, useRef } from 'react';
import { 
  SlidersHorizontal, 
  AlertTriangle, 
  CheckCircle2, 
  TrendingUp, 
  TrendingDown, 
  Package, 
  Search, 
  X, 
  Download, 
  Upload, 
  RotateCcw, 
  Save, 
  Wand2, 
  Layers, 
  ShieldAlert, 
  Building2, 
  DollarSign, 
  ArrowUpDown,
  Filter,
  Check,
  Zap,
  Info,
  Calendar,
  BarChart3,
  Scale,
  Target,
  ArrowRight,
  Sparkles,
  RefreshCw,
  Clock,
  ChevronRight,
  Flame,
  AlertCircle
} from 'lucide-react';
import { 
  ResponsiveContainer, 
  BarChart, 
  Bar, 
  LineChart, 
  Line, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  Legend 
} from 'recharts';
import { MinMaxRecord, DashboardData } from '../types';
import { exportMinMaxToExcel, downloadMinMaxTemplateExcel, formatCurrency, formatFullCurrency, cleanFilialName, calculateSampleStdDev } from '../utils/processFile';
import { processFileInBackground } from '../utils/processFileWorkerClient';
import { setItemSafe, getItemSafe, removeItemSafe } from '../utils/storage';
import { useToast } from './Toast';

const MONTH_LABELS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

interface MinMaxDashboardViewProps {
  data: DashboardData;
  setData: React.Dispatch<React.SetStateAction<DashboardData | null>>;
  theme: 'light' | 'dark';
  selectedFiliais: string[];
  onToggleFilial: (filial: string) => void;
  onClearFilials: () => void;
  searchTerm?: string;
  setSearchTerm?: (term: string) => void;
}

export default function MinMaxDashboardView({
  data,
  setData,
  theme,
  selectedFiliais,
  onToggleFilial,
  onClearFilials,
  searchTerm: externalSearchTerm,
  setSearchTerm: setExternalSearchTerm
}: MinMaxDashboardViewProps) {
  const toast = useToast();

  // Step navigator state: 'all' (unified flow), 'step1' (Anos), 'step2' (Vendas Anteriores), 'step3' (Confronto), 'step4' (Mín/Máx)
  const [activeStep, setActiveStep] = useState<'all' | 'step1' | 'step2' | 'step3' | 'step4'>('all');

  // Year filter state: 'ALL' (Consolidado), 'COMPARE' (Comparativo Histórico vs Atual) or specific year (e.g. '2024')
  const [selectedYear, setSelectedYear] = useState<string>('ALL');

  // Simulation Parameters for Step 4
  const [weightCurrentYear, setWeightCurrentYear] = useState(60); // 60%
  const [defaultLeadTime, setDefaultLeadTime] = useState(30); // 30 days
  const [safetyCurveA, setSafetyCurveA] = useState(30); // +30%
  const [safetyCurveB, setSafetyCurveB] = useState(20); // +20%
  const [safetyCurveC, setSafetyCurveC] = useState(15); // +15%
  const [maxCycleA, setMaxCycleA] = useState(30); // 30 days
  const [maxCycleB, setMaxCycleB] = useState(45); // 45 days
  const [maxCycleC, setMaxCycleC] = useState(60); // 60 days

  // Local state of records to allow instantaneous edits, saves and resets
  const getInitialRecords = (): MinMaxRecord[] => {
    const saved = localStorage.getItem(`cortex_minmax_${data.filename || 'default'}`);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((r: any) => ({ ...r, filial: cleanFilialName(r.filial).toUpperCase() }));
        }
      } catch {
        // Ignored
      }
    }
    if (data.minMaxRecords && data.minMaxRecords.length > 0) {
      return data.minMaxRecords.map(r => ({ ...r, filial: cleanFilialName(r.filial).toUpperCase() }));
    }
    if (data.inventoryRecords && data.inventoryRecords.length > 0) {
      return data.inventoryRecords.map(r => {
        const media = r.mediaMensalPonderada || r.media || (r.total_mov / 12) || 0;
        const estoqueMin = r.estoqueMin || 0;
        const estoqueMax = r.estoqueMax || 0;
        const saldo = r.saldo;
        let status: MinMaxRecord['status'] = 'FAIXA_IDEAL';
        if (saldo <= 0 && ((r.vendasAnoAtual || 0) > 0 || (r.vendasAnosAnteriores || 0) > 0)) {
          status = 'RUPTURA';
        } else if (estoqueMin === 0 && estoqueMax === 0) {
          status = 'SEM_PARAMETRO';
        } else if (saldo < estoqueMin) {
          status = 'ABAIXO_MINIMO';
        } else if (saldo <= Math.round(estoqueMin * 1.15) && estoqueMin > 0) {
          status = 'PROXIMO_MINIMO';
        } else if (saldo > estoqueMax && estoqueMax > 0) {
          status = 'ACIMA_MAXIMO';
        } else if (saldo > 0 && (r.vendasAnoAtual || 0) === 0 && (r.vendasAnosAnteriores || 0) === 0) {
          status = 'SEM_MOVIMENTO';
        }
        const sugestaoCompra = (status === 'ABAIXO_MINIMO' || status === 'PROXIMO_MINIMO' || status === 'RUPTURA')
          ? Math.max(0, estoqueMax - saldo)
          : 0;
        const excessoQtd = status === 'ACIMA_MAXIMO' ? Math.max(0, saldo - estoqueMax) : 0;
        const unitVal = r.custo || r.preco || 1;
        return {
          cod: r.cod,
          num_cat_fab: r.num_cat_fab,
          desc: r.desc,
          filial: cleanFilialName(r.filial).toUpperCase(),
          grupo: r.grupo,
          fab: r.fab,
          curva: r.curva || 'C',
          un: r.un || 'UN',
          saldo: r.saldo,
          estoqueMin,
          estoqueMax,
          mediaMensal: media,
          leadTimeDias: (r as any).lead_time || 30,
          custo: r.custo,
          preco: r.preco,
          status,
          sugestaoCompra,
          excessoQtd,
          capitalEmRisco: sugestaoCompra > 0 ? (sugestaoCompra * unitVal) : (excessoQtd * unitVal),
          vendasAnosAnteriores: r.vendasAnosAnteriores,
          vendasAnoAtual: r.vendasAnoAtual,
          vendasPorAno: r.vendasPorAno,
          mesesByYear: r.mesesByYear,
          mediaAnosAnteriores: r.mediaAnosAnteriores,
          mediaAnoAtual: r.mediaAnoAtual,
          mediaMensalPonderada: r.mediaMensalPonderada,
          coberturaMeses: media > 0 ? saldo / media : (saldo > 0 ? 99 : 0),
          variacaoVendasPct: r.variacaoVendasPct
        };
      });
    }
    return [];
  };

  const [records, setRecords] = useState<MinMaxRecord[]>(getInitialRecords);

  // Sync if incoming data changes externally
  useEffect(() => {
    setRecords(getInitialRecords());
  }, [data.filename, data.minMaxRecords, data.inventoryRecords]);

  // Filters state
  const [localSearchTerm, setLocalSearchTerm] = useState('');
  const activeSearchTerm = externalSearchTerm !== undefined ? externalSearchTerm : localSearchTerm;
  const updateSearchTerm = (term: string) => {
    if (setExternalSearchTerm) setExternalSearchTerm(term);
    setLocalSearchTerm(term);
    setSelectedItemCode(null);
    setPage(0);
  };

  const [selectedItemCode, setSelectedItemCode] = useState<string | null>(null);
  const [isSearchFocused, setIsSearchFocused] = useState(false);

  // Available Years Detection (Inferred dynamically from spreadsheet)
  const availableYears = useMemo(() => {
    const yearsSet = new Set<number>();
    if (data.availableYears && data.availableYears.length > 0) {
      data.availableYears.forEach(y => yearsSet.add(y));
    }
    records.forEach(r => {
      if (r.vendasPorAno) {
        Object.keys(r.vendasPorAno).forEach(y => {
          const numY = parseInt(y, 10);
          if (!isNaN(numY)) yearsSet.add(numY);
        });
      }
      if (r.mesesByYear) {
        Object.keys(r.mesesByYear).forEach(y => {
          const numY = parseInt(y, 10);
          if (!isNaN(numY)) yearsSet.add(numY);
        });
      }
    });

    if (yearsSet.size === 0) {
      const currentCalYear = new Date().getFullYear();
      yearsSet.add(currentCalYear - 1);
      yearsSet.add(currentCalYear);
    } else if (yearsSet.size === 1) {
      const single = Array.from(yearsSet)[0];
      yearsSet.add(single - 1);
    }

    return Array.from(yearsSet).sort();
  }, [data.availableYears, records]);

  const currentYear = availableYears.length > 0 ? availableYears[availableYears.length - 1] : new Date().getFullYear();
  const previousYears = availableYears.filter(y => y < currentYear);
  const previousYear = previousYears.length > 0 ? previousYears[previousYears.length - 1] : (currentYear - 1);

  // Year columns mapping & calculation state
  const [isYearColumnsModalOpen, setIsYearColumnsModalOpen] = useState(false);
  const [selectedPrevYearCols, setSelectedPrevYearCols] = useState<string[]>(() => {
    const prevInfo = data.yearColumnsInfo?.filter(y => y.year < currentYear).flatMap(y => y.columns);
    return prevInfo && prevInfo.length > 0 ? prevInfo : [`Vendas ${previousYear}`, `Ano Anterior (${previousYear})`];
  });
  const [selectedCurrentYearCols, setSelectedCurrentYearCols] = useState<string[]>(() => {
    const currInfo = data.yearColumnsInfo?.filter(y => y.year === currentYear).flatMap(y => y.columns);
    return currInfo && currInfo.length > 0 ? currInfo : [`Vendas ${currentYear}`, `Ano Atual (${currentYear})`];
  });
  const [calcSuccessBanner, setCalcSuccessBanner] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<'ALL' | 'RUPTURA' | 'ABAIXO_MINIMO' | 'PROXIMO_MINIMO' | 'FAIXA_IDEAL' | 'ACIMA_MAXIMO' | 'SEM_MOVIMENTO' | 'SEM_PARAMETRO' | 'EDITED'>('ALL');
  const [groupFilter, setGroupFilter] = useState('');
  const [curvaFilter, setCurvaFilter] = useState('');
  const [filialFilter, setFilialFilter] = useState('');
  const [isMassModalOpen, setIsMassModalOpen] = useState(false);
  const [saveToast, setSaveToast] = useState(false);

  // Pagination / Slicing
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState<number | 'all'>(50);

  // Mass Parameterization Form State
  const [massCurveA_Min, setMassCurveA_Min] = useState(20);
  const [massCurveA_Max, setMassCurveA_Max] = useState(45);
  const [massCurveB_Min, setMassCurveB_Min] = useState(30);
  const [massCurveB_Max, setMassCurveB_Max] = useState(60);
  const [massCurveC_Min, setMassCurveC_Min] = useState(45);
  const [massCurveC_Max, setMassCurveC_Max] = useState(90);
  const [massTargetScope, setMassTargetScope] = useState<'filtered' | 'all'>('filtered');

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Available Filter Options
  const availableGroups = useMemo(() => {
    return [...new Set(records.map(r => r.grupo).filter(Boolean))].sort();
  }, [records]);

  const availableFiliais = useMemo(() => {
    return [...new Set(records.map(r => cleanFilialName(r.filial).toUpperCase()).filter(Boolean))].sort();
  }, [records]);

  // Autocomplete Suggestions when typing SKU / Catálogo ou Descrição
  const searchSuggestions = useMemo(() => {
    const term = activeSearchTerm.trim().toLowerCase();
    if (!term || term.length < 1) return [];
    const matches: MinMaxRecord[] = [];
    const seen = new Set<string>();

    for (const r of records) {
      const codMatch = r.cod.toLowerCase().includes(term);
      const catMatch = r.num_cat_fab ? r.num_cat_fab.toLowerCase().includes(term) : false;
      const descMatch = r.desc.toLowerCase().includes(term);

      if (codMatch || catMatch || descMatch) {
        const key = `${r.cod}-${cleanFilialName(r.filial).toUpperCase()}`;
        if (!seen.has(key)) {
          seen.add(key);
          matches.push(r);
          if (matches.length >= 10) break;
        }
      }
    }
    return matches;
  }, [records, activeSearchTerm]);

  // Filtered records
  const filteredRecords = useMemo(() => {
    const term = activeSearchTerm.trim().toLowerCase();
    
    // Check if the term matches an exact SKU, Catálogo or Descrição
    const hasExactCodeMatch = term ? records.some(item => 
      item.cod.toLowerCase() === term || 
      (item.num_cat_fab && item.num_cat_fab.toLowerCase() === term)
    ) : false;

    const hasExactDescMatch = term && !hasExactCodeMatch ? records.some(item =>
      item.desc.toLowerCase() === term
    ) : false;

    return records.filter(r => {
      // Filial filter - Always normalized to uppercase first name
      const rFilial = cleanFilialName(r.filial).toUpperCase();
      if (selectedFiliais.length > 0 && !selectedFiliais.some(f => cleanFilialName(f).toUpperCase() === rFilial)) return false;
      if (filialFilter && cleanFilialName(filialFilter).toUpperCase() !== rFilial) return false;

      // Grupo filter
      if (groupFilter && r.grupo !== groupFilter) return false;

      // Curva filter
      if (curvaFilter && r.curva !== curvaFilter) return false;

      // Status filter
      if (statusFilter === 'EDITED') {
        if (!r.isEdited) return false;
      } else if (statusFilter !== 'ALL') {
        if (r.status !== statusFilter) return false;
      }

      // Year filter sensitivity
      if (selectedYear !== 'ALL' && selectedYear !== 'COMPARE') {
        const yNum = parseInt(selectedYear, 10);
        if (r.vendasPorAno && r.vendasPorAno[yNum] !== undefined) {
          // Keep item
        }
      }

      // Search term - Strictly SKU, Catálogo or Descrição: Isolates chosen item
      if (term) {
        if (selectedItemCode) {
          if (r.cod.toLowerCase() !== selectedItemCode.toLowerCase()) return false;
        } else if (hasExactCodeMatch) {
          const isExact = r.cod.toLowerCase() === term || (r.num_cat_fab && r.num_cat_fab.toLowerCase() === term);
          if (!isExact) return false;
        } else if (hasExactDescMatch) {
          if (r.desc.toLowerCase() !== term) return false;
        } else {
          const codMatch = r.cod.toLowerCase().includes(term);
          const descMatch = r.desc.toLowerCase().includes(term);
          const catMatch = r.num_cat_fab ? r.num_cat_fab.toLowerCase().includes(term) : false;
          if (!codMatch && !descMatch && !catMatch) return false;
        }
      }

      return true;
    });
  }, [records, selectedFiliais, filialFilter, groupFilter, curvaFilter, statusFilter, activeSearchTerm, selectedItemCode, selectedYear]);

  // Step 2 & 3: Aggregated Metrics for Analysis
  const salesAnalysis = useMemo(() => {
    let totalVendasAnosAnteriores = 0;
    let totalVendasAnoAtual = 0;
    let totalSaldoFisico = 0;
    let valorTotalEstoque = 0;
    let valorTotalRuptura = 0;
    let valorTotalExcesso = 0;
    let skusComVenda = 0;
    let skusSemGiro = 0;

    // Monthly aggregation across years
    const monthlySalesByYear: Record<number, number[]> = {};
    availableYears.forEach(y => {
      monthlySalesByYear[y] = Array(12).fill(0);
    });

    filteredRecords.forEach(r => {
      const vAnterior = r.vendasAnoAnterior !== undefined 
        ? r.vendasAnoAnterior 
        : (r.vendasPorAno?.[previousYear] ?? (r.vendasAnosAnteriores || 0));
      const vAtual = r.vendasAnoAtual !== undefined 
        ? r.vendasAnoAtual 
        : (r.vendasPorAno?.[currentYear] ?? (r.vendas2025 || 0));

      totalVendasAnosAnteriores += vAnterior;
      totalVendasAnoAtual += vAtual;
      totalSaldoFisico += (r.saldo || 0);

      const unitCost = r.custo || r.preco || 0;
      valorTotalEstoque += (r.saldo || 0) * unitCost;

      if (vAnterior > 0 || vAtual > 0) {
        skusComVenda++;
      } else if (r.saldo > 0) {
        skusSemGiro++;
      }

      if (r.status === 'RUPTURA' || (r.saldo <= 0 && (vAnterior > 0 || vAtual > 0))) {
        valorTotalRuptura += (r.mediaMensal || 0) * unitCost;
      }

      if (r.status === 'ACIMA_MAXIMO' && r.excessoQtd > 0) {
        valorTotalExcesso += r.excessoQtd * unitCost;
      }

      // Aggregate monthly
      if (r.mesesByYear) {
        availableYears.forEach(y => {
          if (r.mesesByYear && r.mesesByYear[y]) {
            for (let m = 0; m < 12; m++) {
              monthlySalesByYear[y][m] += (r.mesesByYear[y][m] || 0);
            }
          }
        });
      }
    });

    const numPrevYears = Math.max(1, previousYears.length);
    const mediaMensalAnterior = totalVendasAnosAnteriores / (numPrevYears * 12);
    const mediaMensalAtual = totalVendasAnoAtual / 12;
    const variacaoPct = mediaMensalAnterior > 0 
      ? ((mediaMensalAtual - mediaMensalAnterior) / mediaMensalAnterior) * 100 
      : (mediaMensalAtual > 0 ? 100 : 0);

    const mediaMensalPonderadaTotal = (mediaMensalAtual * (weightCurrentYear / 100)) + (mediaMensalAnterior * ((100 - weightCurrentYear) / 100));

    const coberturaMesesGeral = mediaMensalPonderadaTotal > 0 
      ? totalSaldoFisico / mediaMensalPonderadaTotal 
      : (totalSaldoFisico > 0 ? 99 : 0);

    // Chart dataset (Jan-Dez)
    const monthlyChartData = MONTH_LABELS.map((monthName, idx) => {
      const item: any = { mes: monthName };
      availableYears.forEach(y => {
        item[`Ano ${y}`] = Math.round(monthlySalesByYear[y]?.[idx] || 0);
      });
      return item;
    });

    return {
      totalVendasAnosAnteriores,
      totalVendasAnoAtual,
      totalVendasAnoAnterior: totalVendasAnosAnteriores,
      totalVendas2025: totalVendasAnoAtual,
      mediaMensalAnterior,
      mediaMensalAtual,
      mediaMensalPonderadaTotal,
      variacaoPct,
      totalSaldoFisico,
      valorTotalEstoque,
      valorTotalRuptura,
      valorTotalExcesso,
      skusComVenda,
      skusSemGiro,
      coberturaMesesGeral,
      monthlyChartData
    };
  }, [filteredRecords, availableYears, previousYears, weightCurrentYear]);

  // Step 4: KPIs Summary & Status Counting
  const kpis = useMemo(() => {
    const totalItems = filteredRecords.length;
    let abaixoMin = 0;
    let proximoMin = 0;
    let faixaIdeal = 0;
    let acimaMax = 0;
    let semParam = 0;
    let ruptura = 0;
    let semMovimento = 0;
    let valorReporTotal = 0;
    let capitalExcessoTotal = 0;
    let skusEditados = 0;

    filteredRecords.forEach(r => {
      if (r.isEdited) skusEditados++;

      if (r.status === 'RUPTURA') {
        ruptura++;
        abaixoMin++;
        valorReporTotal += r.sugestaoCompra * (r.custo || r.preco || 0);
      } else if (r.status === 'ABAIXO_MINIMO') {
        abaixoMin++;
        valorReporTotal += r.sugestaoCompra * (r.custo || r.preco || 0);
      } else if (r.status === 'PROXIMO_MINIMO') {
        proximoMin++;
        valorReporTotal += r.sugestaoCompra * (r.custo || r.preco || 0);
      } else if (r.status === 'ACIMA_MAXIMO') {
        acimaMax++;
        capitalExcessoTotal += r.excessoQtd * (r.custo || r.preco || 0);
      } else if (r.status === 'SEM_MOVIMENTO') {
        semMovimento++;
      } else if (r.status === 'SEM_PARAMETRO') {
        semParam++;
      } else {
        faixaIdeal++;
      }
    });

    return {
      totalItems,
      ruptura,
      abaixoMin,
      proximoMin,
      faixaIdeal,
      acimaMax,
      semMovimento,
      semParam,
      valorReporTotal,
      capitalExcessoTotal,
      skusEditados,
      pctAbaixo: totalItems ? Math.round((abaixoMin / totalItems) * 100) : 0,
      pctIdeal: totalItems ? Math.round((faixaIdeal / totalItems) * 100) : 0,
      pctAcima: totalItems ? Math.round((acimaMax / totalItems) * 100) : 0
    };
  }, [filteredRecords]);

  // Recalculate Min & Max dynamically based on user weights and safety factors
  const handleRecalculateDynamically = () => {
    const weightCurrent = weightCurrentYear / 100;
    const weightPast = 1 - weightCurrent;

    setRecords(prev => prev.map(item => {
      const vAtual = item.vendasAnoAtual || 0;
      const vAnteriores = item.vendasAnosAnteriores || 0;
      const numPrevYears = Math.max(1, previousYears.length);

      const mAtual = vAtual / 12;
      const mAnterior = vAnteriores / (numPrevYears * 12);

      let demandPonderada = item.mediaMensal;
      if (vAtual > 0 && vAnteriores > 0) {
        demandPonderada = (mAtual * weightCurrent) + (mAnterior * weightPast);
      } else if (vAtual > 0) {
        demandPonderada = mAtual;
      } else if (vAnteriores > 0) {
        demandPonderada = mAnterior;
      }

      const dailyDemand = demandPonderada / 30;
      const leadTime = item.leadTimeDias || defaultLeadTime;

      let safety = safetyCurveB / 100;
      let cycle = maxCycleB;
      if (item.curva === 'A') {
        safety = safetyCurveA / 100;
        cycle = maxCycleA;
      } else if (item.curva === 'C') {
        safety = safetyCurveC / 100;
        cycle = maxCycleC;
      }

      let estoqueMin = 0;
      let estoqueMax = 0;
      let estoqueSeguranca = 0;

      if (demandPonderada > 0) {
        let nivelServicoZ = 1.28;
        let cycleDays = maxCycleB;
        if (item.curva === 'A') {
          nivelServicoZ = 1.65;
          cycleDays = maxCycleA;
        } else if (item.curva === 'C') {
          nivelServicoZ = 1.04;
          cycleDays = maxCycleC;
        }

        const leadTimeMeses = leadTime / 30;
        const sigmaD = item.sigmaD ?? (item.meses ? calculateSampleStdDev(item.meses) : (Math.abs(mAtual - mAnterior) * 0.5));
        estoqueSeguranca = Math.round(nivelServicoZ * sigmaD * Math.sqrt(leadTimeMeses));
        estoqueMin = Math.max(1, Math.round((demandPonderada * leadTimeMeses) + estoqueSeguranca));
        estoqueMax = Math.max(estoqueMin + 1, Math.round(estoqueMin + (dailyDemand * cycleDays)));
      } else {
        // Proteção contra Dead Stock: sem giro = parâmetros zerados
        estoqueMin = 0;
        estoqueMax = 0;
        estoqueSeguranca = 0;
      }

      const saldo = item.saldo;
      let status: MinMaxRecord['status'] = 'FAIXA_IDEAL';
      if (saldo <= 0 && (vAtual > 0 || vAnteriores > 0)) {
        status = 'RUPTURA';
      } else if (estoqueMin === 0 && estoqueMax === 0) {
        status = saldo > 0 ? 'SEM_MOVIMENTO' : 'SEM_PARAMETRO';
      } else if (saldo < estoqueMin) {
        status = 'ABAIXO_MINIMO';
      } else if (saldo <= Math.round(estoqueMin * 1.15) && estoqueMin > 0) {
        status = 'PROXIMO_MINIMO';
      } else if (saldo > estoqueMax && estoqueMax > 0) {
        status = 'ACIMA_MAXIMO';
      } else if (saldo > 0 && vAtual === 0 && vAnteriores === 0) {
        status = 'SEM_MOVIMENTO';
      } else {
        status = 'FAIXA_IDEAL';
      }

      const sugestaoCompra = (status === 'ABAIXO_MINIMO' || status === 'PROXIMO_MINIMO' || status === 'RUPTURA')
        ? Math.max(0, estoqueMax - saldo)
        : 0;
      const excessoQtd = status === 'ACIMA_MAXIMO' ? Math.max(0, saldo - estoqueMax) : 0;
      const unitVal = item.custo > 0 ? item.custo : (item.preco > 0 ? item.preco : 1);

      return {
        ...item,
        estoqueMin,
        estoqueMax,
        estoqueSeguranca,
        mediaMensal: demandPonderada,
        mediaMensalPonderada: demandPonderada,
        status,
        sugestaoCompra,
        excessoQtd,
        capitalEmRisco: sugestaoCompra > 0 ? (sugestaoCompra * unitVal) : (excessoQtd * unitVal),
        isEdited: true
      };
    }));

    toast.success('Parâmetros Mín/Máx recalculados com dispersão estatística e proteção anti-deadstock!');
  };

  // Calculation of sales in previous year and current year, confronting with current stock and building Min/Max
  const handleCalculateYearSales = () => {
    const weightCurrent = weightCurrentYear / 100;
    const weightPast = 1 - weightCurrent;

    let sumPrev = 0;
    let sumCurrent = 0;
    let sumSaldo = 0;

    setRecords(prev => prev.map(item => {
      let vAnterior = item.vendasAnoAnterior !== undefined 
        ? item.vendasAnoAnterior 
        : (item.vendasPorAno?.[previousYear] ?? (item.vendasAnosAnteriores || 0));
      
      let vAtual = item.vendasAnoAtual !== undefined 
        ? item.vendasAnoAtual 
        : (item.vendasPorAno?.[currentYear] ?? (item.vendas2025 || 0));

      sumPrev += vAnterior;
      sumCurrent += vAtual;
      sumSaldo += (item.saldo || 0);

      const mAnterior = vAnterior / 12;
      const mAtual = vAtual / 12;

      let demandPonderada = item.mediaMensal;
      if (vAtual > 0 && vAnterior > 0) {
        demandPonderada = (mAtual * weightCurrent) + (mAnterior * weightPast);
      } else if (vAtual > 0) {
        demandPonderada = mAtual;
      } else if (vAnterior > 0) {
        demandPonderada = mAnterior;
      }

      const dailyDemand = demandPonderada / 30;
      const leadTime = item.leadTimeDias || defaultLeadTime;

      let nivelServicoZ = 1.28;
      let cycleDays = maxCycleB;
      if (item.curva === 'A') {
        nivelServicoZ = 1.65;
        cycleDays = maxCycleA;
      } else if (item.curva === 'C') {
        nivelServicoZ = 1.04;
        cycleDays = maxCycleC;
      }

      let estoqueMin = 0;
      let estoqueMax = 0;
      let estoqueSeguranca = 0;

      if (demandPonderada > 0) {
        const leadTimeMeses = leadTime / 30;
        const sigmaD = item.sigmaD ?? (item.meses ? calculateSampleStdDev(item.meses) : (Math.abs(mAtual - mAnterior) * 0.5));
        estoqueSeguranca = Math.round(nivelServicoZ * sigmaD * Math.sqrt(leadTimeMeses));
        estoqueMin = Math.max(1, Math.round((demandPonderada * leadTimeMeses) + estoqueSeguranca));
        estoqueMax = Math.max(estoqueMin + 1, Math.round(estoqueMin + (dailyDemand * cycleDays)));
      } else {
        // Proteção contra Ordens de Compra Fantasmas (Dead Stock):
        // Demanda zerada tem estoqueMin e estoqueMax = 0
        estoqueMin = 0;
        estoqueMax = 0;
        estoqueSeguranca = 0;
      }

      const saldo = item.saldo;
      let status: MinMaxRecord['status'] = 'FAIXA_IDEAL';
      if (saldo <= 0 && (vAtual > 0 || vAnterior > 0)) {
        status = 'RUPTURA';
      } else if (estoqueMin === 0 && estoqueMax === 0) {
        status = saldo > 0 ? 'SEM_MOVIMENTO' : 'SEM_PARAMETRO';
      } else if (saldo < estoqueMin) {
        status = 'ABAIXO_MINIMO';
      } else if (saldo <= Math.round(estoqueMin * 1.15) && estoqueMin > 0) {
        status = 'PROXIMO_MINIMO';
      } else if (saldo > estoqueMax && estoqueMax > 0) {
        status = 'ACIMA_MAXIMO';
      } else if (saldo > 0 && vAtual === 0 && vAnterior === 0) {
        status = 'SEM_MOVIMENTO';
      } else {
        status = 'FAIXA_IDEAL';
      }

      const sugestaoCompra = (status === 'ABAIXO_MINIMO' || status === 'PROXIMO_MINIMO' || status === 'RUPTURA')
        ? Math.max(0, estoqueMax - saldo)
        : 0;
      const excessoQtd = status === 'ACIMA_MAXIMO' ? Math.max(0, saldo - estoqueMax) : 0;
      const unitVal = item.custo > 0 ? item.custo : (item.preco > 0 ? item.preco : 1);

      return {
        ...item,
        vendasAnoAnterior: vAnterior,
        vendasAnosAnteriores: vAnterior,
        vendas2025: vAtual,
        vendasAnoAtual: vAtual,
        estoqueMin,
        estoqueMax,
        estoqueSeguranca,
        mediaMensal: demandPonderada,
        mediaMensalPonderada: demandPonderada,
        status,
        sugestaoCompra,
        excessoQtd,
        capitalEmRisco: sugestaoCompra > 0 ? (sugestaoCompra * unitVal) : (excessoQtd * unitVal),
        coberturaMeses: demandPonderada > 0 ? saldo / demandPonderada : (saldo > 0 ? 99 : 0),
        isEdited: true
      };
    }));

    setCalcSuccessBanner(`✅ Cálculo dos Anos Concluído: Vendido Ano Anterior (${previousYear}): ${sumPrev.toLocaleString()} un | Vendido no Ano de ${currentYear}: ${sumCurrent.toLocaleString()} un | Confrontado c/ Estoque Atual: ${sumSaldo.toLocaleString()} un. Estoque Mínimo e Máximo calculados!`);
    toast.success(`Cálculo de vendas (${previousYear} vs ${currentYear}) e Mín/Máx finalizado com sucesso!`);
    setTimeout(() => setCalcSuccessBanner(null), 9000);
    setIsYearColumnsModalOpen(false);
  };

  // Update a single item's min and max
  const handleUpdateItem = (cod: string, filial: string, newMin: number, newMax: number) => {
    setRecords(prev => prev.map(item => {
      if (item.cod === cod && item.filial === filial) {
        const safeMin = Math.max(0, newMin);
        const safeMax = Math.max(safeMin, newMax);
        const saldo = item.saldo;

        let status: MinMaxRecord['status'] = 'FAIXA_IDEAL';
        if (safeMin === 0 && safeMax === 0) {
          status = 'SEM_PARAMETRO';
        } else if (saldo <= 0 && ((item.vendasAnoAtual || 0) > 0 || (item.vendasAnosAnteriores || 0) > 0)) {
          status = 'RUPTURA';
        } else if (saldo < safeMin) {
          status = 'ABAIXO_MINIMO';
        } else if (saldo <= Math.round(safeMin * 1.15) && safeMin > 0) {
          status = 'PROXIMO_MINIMO';
        } else if (saldo > safeMax) {
          status = 'ACIMA_MAXIMO';
        } else {
          status = 'FAIXA_IDEAL';
        }

        const sugestaoCompra = (status === 'ABAIXO_MINIMO' || status === 'PROXIMO_MINIMO' || status === 'RUPTURA') 
          ? Math.max(0, safeMax - saldo) 
          : 0;
        const excessoQtd = status === 'ACIMA_MAXIMO' 
          ? Math.max(0, saldo - safeMax) 
          : 0;
        const unitVal = item.custo > 0 ? item.custo : (item.preco > 0 ? item.preco : 1);
        const capitalEmRisco = sugestaoCompra > 0 ? (sugestaoCompra * unitVal) : (excessoQtd * unitVal);

        return {
          ...item,
          estoqueMin: safeMin,
          estoqueMax: safeMax,
          status,
          sugestaoCompra,
          excessoQtd,
          capitalEmRisco,
          isEdited: true
        };
      }
      return item;
    }));
  };

  // Reset a single item
  const handleResetSingle = (cod: string, filial: string) => {
    setRecords(prev => prev.map(item => {
      if (item.cod === cod && item.filial === filial) {
        const media = item.mediaMensalPonderada || item.mediaMensal || 0;
        const leadTime = item.leadTimeDias || 30;
        let estoqueMin = 0;
        let estoqueMax = 0;

        if (media > 0) {
          const dailyDemand = media / 30;
          const leadTimeMeses = leadTime / 30;
          let nivelServicoZ = item.curva === 'A' ? 1.65 : (item.curva === 'C' ? 1.04 : 1.28);
          let cycleDays = item.curva === 'A' ? 30 : (item.curva === 'C' ? 60 : 45);
          const sigmaD = item.sigmaD ?? (item.meses ? calculateSampleStdDev(item.meses) : media * 0.3);
          const estoqueSeguranca = Math.round(nivelServicoZ * sigmaD * Math.sqrt(leadTimeMeses));
          estoqueMin = Math.max(1, Math.round((media * leadTimeMeses) + estoqueSeguranca));
          estoqueMax = Math.max(estoqueMin + 1, Math.round(estoqueMin + (dailyDemand * cycleDays)));
        } else {
          // Proteção contra Dead Stock
          estoqueMin = 0;
          estoqueMax = 0;
        }

        let status: MinMaxRecord['status'] = 'FAIXA_IDEAL';
        if (estoqueMin === 0 && estoqueMax === 0) status = item.saldo > 0 ? 'SEM_MOVIMENTO' : 'SEM_PARAMETRO';
        else if (item.saldo <= 0 && ((item.vendasAnoAtual || 0) > 0 || (item.vendasAnosAnteriores || 0) > 0)) status = 'RUPTURA';
        else if (item.saldo < estoqueMin) status = 'ABAIXO_MINIMO';
        else if (item.saldo <= Math.round(estoqueMin * 1.15) && estoqueMin > 0) status = 'PROXIMO_MINIMO';
        else if (item.saldo > estoqueMax) status = 'ACIMA_MAXIMO';
        else status = 'FAIXA_IDEAL';

        const sugestaoCompra = (status === 'ABAIXO_MINIMO' || status === 'PROXIMO_MINIMO' || status === 'RUPTURA') 
          ? Math.max(0, estoqueMax - item.saldo) 
          : 0;
        const excessoQtd = status === 'ACIMA_MAXIMO' ? Math.max(0, item.saldo - estoqueMax) : 0;
        const unitVal = item.custo > 0 ? item.custo : (item.preco > 0 ? item.preco : 1);

        return {
          ...item,
          estoqueMin,
          estoqueMax,
          status,
          sugestaoCompra,
          excessoQtd,
          capitalEmRisco: sugestaoCompra > 0 ? (sugestaoCompra * unitVal) : (excessoQtd * unitVal),
          isEdited: false
        };
      }
      return item;
    }));
    toast.info('Item restaurado para parâmetros padrão.');
  };

  // Mass parameterization application
  const handleApplyMassRules = () => {
    const targetCodes = new Set(
      massTargetScope === 'filtered' 
        ? filteredRecords.map(r => `${r.cod}|${r.filial}`)
        : records.map(r => `${r.cod}|${r.filial}`)
    );

    setRecords(prev => prev.map(item => {
      const key = `${item.cod}|${item.filial}`;
      if (!targetCodes.has(key)) return item;

      let minDays = massCurveB_Min;
      let maxDays = massCurveB_Max;

      if (item.curva === 'A') {
        minDays = massCurveA_Min;
        maxDays = massCurveA_Max;
      } else if (item.curva === 'C') {
        minDays = massCurveC_Min;
        maxDays = massCurveC_Max;
      }

      const demandVal = (item.mediaMensalPonderada || item.mediaMensal || 0);
      let safeMin = 0;
      let safeMax = 0;

      if (demandVal > 0) {
        const dailyDemand = demandVal / 30;
        safeMin = Math.max(1, Math.round(dailyDemand * minDays));
        safeMax = Math.max(safeMin + 1, Math.round(dailyDemand * maxDays));
      } else {
        // Proteção Dead Stock
        safeMin = 0;
        safeMax = 0;
      }

      const saldo = item.saldo;

      let status: MinMaxRecord['status'] = 'FAIXA_IDEAL';
      if (safeMin === 0 && safeMax === 0) status = saldo > 0 ? 'SEM_MOVIMENTO' : 'SEM_PARAMETRO';
      else if (saldo <= 0 && ((item.vendasAnoAtual || 0) > 0 || (item.vendasAnosAnteriores || 0) > 0)) status = 'RUPTURA';
      else if (saldo < safeMin) status = 'ABAIXO_MINIMO';
      else if (saldo <= Math.round(safeMin * 1.15) && safeMin > 0) status = 'PROXIMO_MINIMO';
      else if (saldo > safeMax) status = 'ACIMA_MAXIMO';
      else status = 'FAIXA_IDEAL';

      const sugestaoCompra = (status === 'ABAIXO_MINIMO' || status === 'PROXIMO_MINIMO' || status === 'RUPTURA') ? Math.max(0, safeMax - saldo) : 0;
      const excessoQtd = status === 'ACIMA_MAXIMO' ? Math.max(0, saldo - safeMax) : 0;
      const unitVal = item.custo > 0 ? item.custo : (item.preco > 0 ? item.preco : 1);

      return {
        ...item,
        estoqueMin: safeMin,
        estoqueMax: safeMax,
        status,
        sugestaoCompra,
        excessoQtd,
        capitalEmRisco: sugestaoCompra > 0 ? (sugestaoCompra * unitVal) : (excessoQtd * unitVal),
        isEdited: true
      };
    }));

    setIsMassModalOpen(false);
    toast.success('Parametrização em massa aplicada com sucesso!');
  };

  // Save to storage
  const handleSaveToLocalStorage = async () => {
    await setItemSafe(`cortex_minmax_${data.filename || 'default'}`, records);
    toast.success('Parâmetros salvos com sucesso no armazenamento seguro!');
    setSaveToast(true);
    setTimeout(() => setSaveToast(false), 3000);
  };

  // Reset all
  const handleResetAll = () => {
    toast.confirm({
      title: 'Restaurar Parâmetros Originais',
      message: 'Deseja restaurar todos os parâmetros para os valores originais da planilha? Todas as simulações e alterações manuais serão descartadas.',
      confirmLabel: 'Restaurar',
      isDestructive: true,
      onConfirm: async () => {
        await removeItemSafe(`cortex_minmax_${data.filename || 'default'}`);
        if (data.minMaxRecords) {
          setRecords(data.minMaxRecords.map(r => ({ ...r, filial: cleanFilialName(r.filial).toUpperCase() })));
        }
        toast.info('Parâmetros restaurados para os valores originais.');
      }
    });
  };

  // Direct Excel upload
  const handleDirectExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const processed = await processFileInBackground(file, 'sales');
      if (processed.minMaxRecords && processed.minMaxRecords.length > 0) {
        const cleaned = processed.minMaxRecords.map(r => ({ ...r, filial: cleanFilialName(r.filial).toUpperCase() }));
        setData(prev => ({
          ...prev!,
          filename: file.name,
          minMaxRecords: cleaned,
          filiais: processed.filiais.map(f => cleanFilialName(f).toUpperCase()),
          groups: processed.groups,
          fabs: processed.fabs,
          availableYears: processed.availableYears,
          rowCount: cleaned.length
        }));
        setRecords(cleaned);
        await setItemSafe(`cortex_minmax_${file.name}`, cleaned);
        toast.success(`Planilha "${file.name}" carregada com sucesso!`);
        setSaveToast(true);
        setTimeout(() => setSaveToast(false), 3000);
      } else {
        toast.error('Nenhum registro de estoque encontrado na planilha enviada. Verifique os cabeçalhos.');
      }
    } catch (err) {
      toast.error(`Erro ao processar planilha: ${err instanceof Error ? err.message : 'Arquivo inválido'}`);
    }
  };

  // Pagination slice
  const paginatedRows = useMemo(() => {
    if (pageSize === 'all') return filteredRecords;
    const start = page * pageSize;
    return filteredRecords.slice(start, start + pageSize);
  }, [filteredRecords, page, pageSize]);

  const totalPages = pageSize === 'all' ? 1 : Math.ceil(filteredRecords.length / pageSize);

  // Status helper rendering
  const getStatusBadge = (status: MinMaxRecord['status']) => {
    switch (status) {
      case 'RUPTURA':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[9px] font-black uppercase tracking-wider bg-rose-600/15 border border-rose-500/30 text-rose-500">
            <Flame className="w-3 h-3 text-rose-500 animate-pulse" /> Ruptura Imediata
          </span>
        );
      case 'ABAIXO_MINIMO':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[9px] font-black uppercase tracking-wider bg-rose-500/10 border border-rose-500/20 text-rose-500">
            <AlertTriangle className="w-3 h-3" /> Abaixo do Mínimo
          </span>
        );
      case 'PROXIMO_MINIMO':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[9px] font-black uppercase tracking-wider bg-amber-500/10 border border-amber-500/20 text-amber-500">
            <ShieldAlert className="w-3 h-3" /> Próx. ao Mínimo
          </span>
        );
      case 'ACIMA_MAXIMO':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[9px] font-black uppercase tracking-wider bg-blue-500/10 border border-blue-500/20 text-blue-500">
            <TrendingUp className="w-3 h-3" /> Excesso de Estoque
          </span>
        );
      case 'SEM_MOVIMENTO':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[9px] font-black uppercase tracking-wider bg-zinc-500/10 border border-zinc-500/20 text-zinc-400">
            <Clock className="w-3 h-3" /> Sem Giro (Obsoleto)
          </span>
        );
      case 'FAIXA_IDEAL':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[9px] font-black uppercase tracking-wider bg-emerald-500/10 border border-emerald-500/20 text-emerald-500">
            <CheckCircle2 className="w-3 h-3" /> Faixa Ideal
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[9px] font-black uppercase tracking-wider bg-zinc-500/10 border border-zinc-500/20 text-zinc-400">
            <Info className="w-3 h-3" /> Sem Parâmetro
          </span>
        );
    }
  };

  const chartColors = useMemo(() => ({
    grid: theme === 'dark' ? "rgba(148, 163, 184, 0.14)" : "rgba(0,0,0,0.08)",
    text: theme === 'dark' ? "#cbd5e1" : "#334155",
    tooltipBg: theme === 'dark' ? "#0f172a" : "#ffffff",
    tooltipText: theme === 'dark' ? "#f8fafc" : "#09090b"
  }), [theme]);

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {saveToast && (
        <div className="fixed bottom-6 right-6 z-50 bg-emerald-600 text-white px-5 py-3 rounded-2xl shadow-2xl flex items-center gap-3 animate-bounce-slow">
          <Check className="w-5 h-5 text-white" />
          <span className="text-xs font-black tracking-wider uppercase">Parâmetros Recalculados e Salvos com Sucesso!</span>
        </div>
      )}

      {/* Hidden File Input for Direct Excel Upload */}
      <input 
        type="file" 
        ref={fileInputRef} 
        onChange={handleDirectExcelUpload} 
        accept=".xlsx,.xls,.csv" 
        className="hidden" 
      />

      {/* Top Banner / Action Header */}
      <div className="bg-brand-card dark:bg-zinc-900 border border-brand-border dark:border-white/5 rounded-3xl p-6 shadow-xl relative overflow-hidden premium-glass">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-6 relative z-10">
          <div className="space-y-1">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-2xl text-emerald-500">
                <SlidersHorizontal className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-xl font-black uppercase tracking-tight text-brand-text-primary dark:text-white">
                    Análise em 4 Etapas: Vendas x Estoque Mínimo & Máximo
                  </h1>
                  <span className="px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-widest bg-emerald-500 text-white shadow-sm">
                    4 Etapas Ativas
                  </span>
                </div>
                <p className="text-[11px] text-brand-text-secondary font-mono">
                  1. Filtro de Anos • 2. Análise de Vendas Anteriores • 3. Confronto c/ Estoque Atual • 4. Estoque Mín/Máx Ponderado.
                </p>
              </div>
            </div>
          </div>

          {/* Action Toolbar */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={() => fileInputRef.current?.click()}
              className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-2 shadow-lg shadow-emerald-600/20 transition-all active:scale-95 cursor-pointer"
              title="Carregue uma planilha Excel (.xlsx)"
            >
              <Upload className="w-3.5 h-3.5" /> Subir Planilha Excel
            </button>

            <button
              onClick={downloadMinMaxTemplateExcel}
              className="px-4 py-2.5 bg-brand-container dark:bg-zinc-800 border border-brand-border dark:border-white/10 hover:border-emerald-500/50 rounded-xl text-[10px] font-black uppercase tracking-wider text-brand-text-primary dark:text-white flex items-center gap-2 transition-all hover:bg-brand-hover active:scale-95 cursor-pointer"
              title="Baixar planilha modelo formatada"
            >
              <Download className="w-3.5 h-3.5 text-emerald-500" /> Baixar Modelo (.xlsx)
            </button>

            <button
              onClick={() => setIsMassModalOpen(true)}
              className="px-4 py-2.5 bg-brand-container dark:bg-zinc-800 border border-brand-border dark:border-white/10 hover:border-brand-blue/50 rounded-xl text-[10px] font-black uppercase tracking-wider text-brand-text-primary dark:text-white flex items-center gap-2 transition-all hover:bg-brand-hover active:scale-95 cursor-pointer"
              title="Aplicar regras de dias de cobertura em massa"
            >
              <Wand2 className="w-3.5 h-3.5 text-brand-blue" /> Regras em Massa
            </button>

            <button
              onClick={() => exportMinMaxToExcel(records, `analise_vendas_estoque_min_max_${new Date().toISOString().slice(0, 10)}.xlsx`)}
              className="px-4 py-2.5 bg-brand-container dark:bg-zinc-800 border border-brand-border dark:border-white/10 hover:border-emerald-500/50 rounded-xl text-[10px] font-black uppercase tracking-wider text-brand-text-primary dark:text-white flex items-center gap-2 transition-all hover:bg-brand-hover active:scale-95 cursor-pointer"
              title="Exportar todos os parâmetros calculados para Excel"
            >
              <Download className="w-3.5 h-3.5 text-brand-text-secondary" /> Exportar Análise Completa
            </button>

            <button
              onClick={handleSaveToLocalStorage}
              className="px-4 py-2.5 bg-brand-blue hover:bg-brand-blue/90 text-white rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-2 shadow-lg shadow-brand-blue/20 transition-all active:scale-95 cursor-pointer"
              title="Salvar alterações no navegador"
            >
              <Save className="w-3.5 h-3.5" /> Salvar Edições
            </button>

            {kpis.skusEditados > 0 && (
              <button
                onClick={handleResetAll}
                className="p-2.5 bg-brand-container dark:bg-zinc-800 border border-brand-border dark:border-white/10 hover:border-rose-500/50 rounded-xl text-rose-500 transition-all hover:bg-rose-500/5 cursor-pointer"
                title="Restaurar parâmetros sugeridos originais"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 4-Step Interactive Navigation Tabs */}
      <div className="bg-brand-card dark:bg-zinc-900 border border-brand-border dark:border-white/5 rounded-3xl p-3 shadow-soft premium-glass">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
          <button
            onClick={() => setActiveStep('all')}
            className={`px-4 py-3 rounded-2xl flex items-center gap-3 transition-all text-left cursor-pointer ${
              activeStep === 'all'
                ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/30 font-black'
                : 'bg-brand-bg/60 dark:bg-zinc-800/60 text-brand-text-secondary hover:text-brand-text-primary hover:bg-brand-hover'
            }`}
          >
            <div className={`w-7 h-7 rounded-xl flex items-center justify-center font-mono text-xs font-black shrink-0 ${
              activeStep === 'all' ? 'bg-white text-emerald-700' : 'bg-black/10 dark:bg-white/10 text-brand-text-primary dark:text-white'
            }`}>
              ★
            </div>
            <div>
              <div className="text-[11px] font-black uppercase tracking-wider">Visão Integrada</div>
              <div className="text-[9px] opacity-80">Fluxo Completo 4 Etapas</div>
            </div>
          </button>

          <button
            onClick={() => setActiveStep('step1')}
            className={`px-4 py-3 rounded-2xl flex items-center gap-3 transition-all text-left cursor-pointer ${
              activeStep === 'step1'
                ? 'bg-brand-blue text-white shadow-lg shadow-brand-blue/30 font-black'
                : 'bg-brand-bg/60 dark:bg-zinc-800/60 text-brand-text-secondary hover:text-brand-text-primary hover:bg-brand-hover'
            }`}
          >
            <div className={`w-7 h-7 rounded-xl flex items-center justify-center font-mono text-xs font-black shrink-0 ${
              activeStep === 'step1' ? 'bg-white text-brand-blue' : 'bg-black/10 dark:bg-white/10 text-brand-text-primary dark:text-white'
            }`}>
              1
            </div>
            <div>
              <div className="text-[11px] font-black uppercase tracking-wider">1. Filtro de Anos</div>
              <div className="text-[9px] opacity-80">Histórico vs Ano Atual</div>
            </div>
          </button>

          <button
            onClick={() => setActiveStep('step2')}
            className={`px-4 py-3 rounded-2xl flex items-center gap-3 transition-all text-left cursor-pointer ${
              activeStep === 'step2'
                ? 'bg-purple-600 text-white shadow-lg shadow-purple-600/30 font-black'
                : 'bg-brand-bg/60 dark:bg-zinc-800/60 text-brand-text-secondary hover:text-brand-text-primary hover:bg-brand-hover'
            }`}
          >
            <div className={`w-7 h-7 rounded-xl flex items-center justify-center font-mono text-xs font-black shrink-0 ${
              activeStep === 'step2' ? 'bg-white text-purple-700' : 'bg-black/10 dark:bg-white/10 text-brand-text-primary dark:text-white'
            }`}>
              2
            </div>
            <div>
              <div className="text-[11px] font-black uppercase tracking-wider">2. Vendas Anteriores</div>
              <div className="text-[9px] opacity-80">Histórico de Saídas</div>
            </div>
          </button>

          <button
            onClick={() => setActiveStep('step3')}
            className={`px-4 py-3 rounded-2xl flex items-center gap-3 transition-all text-left cursor-pointer ${
              activeStep === 'step3'
                ? 'bg-amber-600 text-white shadow-lg shadow-amber-600/30 font-black'
                : 'bg-brand-bg/60 dark:bg-zinc-800/60 text-brand-text-secondary hover:text-brand-text-primary hover:bg-brand-hover'
            }`}
          >
            <div className={`w-7 h-7 rounded-xl flex items-center justify-center font-mono text-xs font-black shrink-0 ${
              activeStep === 'step3' ? 'bg-white text-amber-700' : 'bg-black/10 dark:bg-white/10 text-brand-text-primary dark:text-white'
            }`}>
              3
            </div>
            <div>
              <div className="text-[11px] font-black uppercase tracking-wider">3. Confronto Estoque</div>
              <div className="text-[9px] opacity-80">Saldo Físico vs Vendas</div>
            </div>
          </button>

          <button
            onClick={() => setActiveStep('step4')}
            className={`px-4 py-3 rounded-2xl flex items-center gap-3 transition-all text-left cursor-pointer ${
              activeStep === 'step4'
                ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/30 font-black'
                : 'bg-brand-bg/60 dark:bg-zinc-800/60 text-brand-text-secondary hover:text-brand-text-primary hover:bg-brand-hover'
            }`}
          >
            <div className={`w-7 h-7 rounded-xl flex items-center justify-center font-mono text-xs font-black shrink-0 ${
              activeStep === 'step4' ? 'bg-white text-emerald-700' : 'bg-black/10 dark:bg-white/10 text-brand-text-primary dark:text-white'
            }`}>
              4
            </div>
            <div>
              <div className="text-[11px] font-black uppercase tracking-wider">4. Estoque Mín/Máx</div>
              <div className="text-[9px] opacity-80">Cálculo & Reposição</div>
            </div>
          </button>
        </div>
      </div>

      {/* ETAPA 1: FILTRO DE ANOS (YEAR FILTER BAR) */}
      {(activeStep === 'all' || activeStep === 'step1') && (
        <div className="bg-brand-card dark:bg-zinc-900 border border-brand-border dark:border-white/5 rounded-3xl p-5 shadow-soft premium-glass space-y-4">
          {calcSuccessBanner && (
            <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-xs font-bold flex items-center justify-between gap-3 animate-fade-in">
              <div className="flex items-center gap-2">
                <Check className="w-4 h-4 shrink-0 text-emerald-500" />
                <span>{calcSuccessBanner}</span>
              </div>
              <button onClick={() => setCalcSuccessBanner(null)} className="p-1 hover:bg-emerald-500/20 rounded-lg">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-brand-blue/10 text-brand-blue">
                <Calendar className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-brand-blue">Etapa 1 de 4</span>
                  <span className="text-xs font-black uppercase text-brand-text-primary dark:text-white">• Filtro e Seleção de Colunas de Anos</span>
                </div>
                <p className="text-[11px] text-brand-text-secondary">
                  Colunas de vendas da planilha selecionadas para calcular o que foi vendido no Ano Anterior ({previousYear}) e no Ano Atual ({currentYear}).
                </p>
              </div>
            </div>

            {/* Year Column Actions & Mode Switches */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => setIsYearColumnsModalOpen(true)}
                className="px-3.5 py-2 bg-brand-container dark:bg-zinc-800 border border-brand-border dark:border-white/10 hover:border-brand-blue/50 rounded-xl text-xs font-black uppercase tracking-wider text-brand-text-primary dark:text-white flex items-center gap-2 transition-all hover:bg-brand-hover active:scale-95 cursor-pointer shadow-sm"
                title="Configurar quais colunas da planilha correspondem a cada ano"
              >
                <Filter className="w-3.5 h-3.5 text-brand-blue" />
                Selecionar Colunas dos Anos
              </button>

              <button
                onClick={handleCalculateYearSales}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 shadow-lg shadow-emerald-600/20 transition-all active:scale-95 cursor-pointer"
                title={`Calcular total vendido no ano anterior e no ano de ${currentYear} e atualizar estoque mínimo/máximo`}
              >
                <Zap className="w-3.5 h-3.5" />
                Calcular Vendas dos Anos & Mín/Máx
              </button>
            </div>
          </div>

          {/* Quick Year Selection Pill Tabs */}
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-brand-border/40 dark:border-white/5">
            <span className="text-[10px] font-black uppercase tracking-wider text-brand-text-secondary mr-1">
              Filtro Rápido de Visualização:
            </span>
            <button
              onClick={() => setSelectedYear('ALL')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer ${
                selectedYear === 'ALL'
                  ? 'bg-brand-blue text-white shadow-md'
                  : 'bg-brand-bg dark:bg-zinc-800 text-brand-text-secondary hover:text-brand-text-primary'
              }`}
            >
              Todos os Anos ({availableYears.join(', ')})
            </button>

            <button
              onClick={() => setSelectedYear('COMPARE')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer ${
                selectedYear === 'COMPARE'
                  ? 'bg-purple-600 text-white shadow-md'
                  : 'bg-brand-bg dark:bg-zinc-800 text-brand-text-secondary hover:text-brand-text-primary'
              }`}
            >
              Comparativo: Ano Anterior ({previousYear}) vs {currentYear}
            </button>

            {availableYears.map(yr => (
              <button
                key={yr}
                onClick={() => setSelectedYear(String(yr))}
                className={`px-3 py-1.5 rounded-xl text-xs font-mono font-black transition-all cursor-pointer ${
                  selectedYear === String(yr)
                    ? 'bg-emerald-600 text-white shadow-md'
                    : 'bg-brand-bg dark:bg-zinc-800 text-brand-text-secondary hover:text-brand-text-primary'
                }`}
              >
                {yr} {yr === currentYear ? `(Ano de ${currentYear})` : `(Ano Anterior ${yr})`}
              </button>
            ))}
          </div>

          {/* Year Columns Mapping Cards */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-2 border-t border-brand-border/40 dark:border-white/5 text-xs">
            <div className="p-3.5 rounded-2xl bg-purple-500/5 border border-purple-500/20 space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase font-bold text-purple-500">Ano Anterior ({previousYear})</span>
                <span className="w-2 h-2 rounded-full bg-purple-500" />
              </div>
              <div className="text-xl font-black font-mono text-brand-text-primary dark:text-white">
                {salesAnalysis.totalVendasAnoAnterior.toLocaleString()} un
              </div>
              <div className="text-[9px] text-brand-text-secondary truncate font-mono">
                {data.yearColumnsInfo?.find(y => y.year === previousYear)?.columns.join(', ') || `Colunas referentes a ${previousYear}`}
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-emerald-500/5 border border-emerald-500/20 space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase font-bold text-emerald-500">Ano Atual ({currentYear})</span>
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
              </div>
              <div className="text-xl font-black font-mono text-brand-text-primary dark:text-white">
                {salesAnalysis.totalVendas2025.toLocaleString()} un
              </div>
              <div className="text-[9px] text-brand-text-secondary truncate font-mono">
                {data.yearColumnsInfo?.find(y => y.year === currentYear)?.columns.join(', ') || `Colunas referentes a ${currentYear}`}
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-brand-blue/5 border border-brand-blue/20 space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase font-bold text-brand-blue">Tendência Calculada</span>
                <TrendingUp className="w-3.5 h-3.5 text-brand-blue" />
              </div>
              <div className={`text-xl font-black font-mono ${
                salesAnalysis.variacaoPct >= 0 ? 'text-emerald-500' : 'text-rose-500'
              }`}>
                {salesAnalysis.variacaoPct >= 0 ? `+${salesAnalysis.variacaoPct.toFixed(1)}%` : `${salesAnalysis.variacaoPct.toFixed(1)}%`}
              </div>
              <div className="text-[9px] text-brand-text-secondary font-mono">
                {salesAnalysis.variacaoPct >= 0 ? 'Crescimento de vendas' : 'Queda de demanda'}
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-brand-bg/40 dark:bg-zinc-800/40 border border-brand-border/30 space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase font-bold text-brand-text-secondary">Modo Ativo</span>
                <div className="w-2 h-2 rounded-full bg-emerald-500" />
              </div>
              <div className="text-sm font-black text-brand-text-primary dark:text-white truncate">
                {selectedYear === 'ALL' ? 'Base Consolidada' :
                 selectedYear === 'COMPARE' ? `Comparativo ${previousYear} vs 2025` :
                 `Ano ${selectedYear}`}
              </div>
              <div className="text-[9px] text-brand-text-secondary font-mono">
                {filteredRecords.length.toLocaleString()} itens filtrados
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ETAPA 2: ANÁLISE DOS ANOS ANTERIORES E VENDAS REALIZADAS */}
      {(activeStep === 'all' || activeStep === 'step2') && (
        <div className="bg-brand-card dark:bg-zinc-900 border border-brand-border dark:border-white/5 rounded-3xl p-6 shadow-soft premium-glass space-y-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-purple-500/10 text-purple-500">
                <BarChart3 className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-purple-500">Etapa 2 de 4</span>
                  <span className="text-xs font-black uppercase text-brand-text-primary dark:text-white">• Análise das Vendas Realizadas</span>
                </div>
                <p className="text-[11px] text-brand-text-secondary">
                  Cálculo do que foi vendido no ano anterior ({previousYear}) confrontado com as vendas do ano de 2025.
                </p>
              </div>
            </div>
          </div>

          {/* Cards de Métricas de Venda */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-2xl bg-brand-bg/40 dark:bg-zinc-800/40 border border-brand-border/30">
              <div className="text-[10px] uppercase font-black tracking-wider text-purple-500 mb-1">
                Vendido no Ano Anterior ({previousYear})
              </div>
              <div className="text-2xl font-black font-mono text-brand-text-primary dark:text-white">
                {salesAnalysis.totalVendasAnoAnterior.toLocaleString()} un
              </div>
              <div className="text-[10px] text-brand-text-secondary mt-1 font-mono">
                Média: {Math.round(salesAnalysis.mediaMensalAnterior).toLocaleString()} un/mês
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-brand-bg/40 dark:bg-zinc-800/40 border border-brand-border/30">
              <div className="text-[10px] uppercase font-black tracking-wider text-emerald-500 mb-1">
                Vendido no Ano de 2025
              </div>
              <div className="text-2xl font-black font-mono text-brand-text-primary dark:text-white">
                {salesAnalysis.totalVendas2025.toLocaleString()} un
              </div>
              <div className="text-[10px] text-brand-text-secondary mt-1 font-mono">
                Média: {Math.round(salesAnalysis.mediaMensalAtual).toLocaleString()} un/mês
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-brand-bg/40 dark:bg-zinc-800/40 border border-brand-border/30">
              <div className="text-[10px] uppercase font-black tracking-wider text-brand-blue mb-1">
                Variação de Vendas ({previousYear} &rarr; 2025)
              </div>
              <div className="flex items-center gap-2">
                <span className={`text-2xl font-black font-mono ${
                  salesAnalysis.variacaoPct >= 0 ? 'text-emerald-500' : 'text-rose-500'
                }`}>
                  {salesAnalysis.variacaoPct >= 0 ? `+${salesAnalysis.variacaoPct.toFixed(1)}%` : `${salesAnalysis.variacaoPct.toFixed(1)}%`}
                </span>
                {salesAnalysis.variacaoPct >= 0 ? (
                  <TrendingUp className="w-5 h-5 text-emerald-500" />
                ) : (
                  <TrendingDown className="w-5 h-5 text-rose-500" />
                )}
              </div>
              <div className="text-[10px] text-brand-text-secondary mt-1 font-mono">
                Demanda Ponderada: {Math.round(salesAnalysis.mediaMensalPonderadaTotal).toLocaleString()} un/mês
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-brand-bg/40 dark:bg-zinc-800/40 border border-brand-border/30">
              <div className="text-[10px] uppercase font-black tracking-wider text-amber-500 mb-1">
                SKUs com Giro vs Sem Giro
              </div>
              <div className="text-2xl font-black font-mono text-brand-text-primary dark:text-white">
                {salesAnalysis.skusComVenda.toLocaleString()} <span className="text-xs text-brand-text-secondary">com vendas</span>
              </div>
              <div className="text-[10px] text-brand-text-secondary mt-1 font-mono">
                {salesAnalysis.skusSemGiro.toLocaleString()} SKUs parados sem vendas
              </div>
            </div>
          </div>

          {/* Gráfico Comparativo Mensal Ano a Ano */}
          <div className="p-5 rounded-2xl bg-brand-bg/30 dark:bg-zinc-800/30 border border-brand-border/30 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase text-brand-text-primary dark:text-white">
                Evolução Mensal das Vendas Realizadas (Comparativo por Ano)
              </span>
              <span className="text-[10px] font-mono text-brand-text-secondary">Unidades Vendidas / Mês</span>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={salesAnalysis.monthlyChartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartColors.grid} />
                  <XAxis dataKey="mes" stroke={chartColors.text} fontSize={11} tickLine={false} />
                  <YAxis stroke={chartColors.text} fontSize={11} tickLine={false} />
                  <Tooltip 
                    contentStyle={{ 
                      backgroundColor: chartColors.tooltipBg, 
                      borderColor: 'rgba(255,255,255,0.1)', 
                      borderRadius: '12px',
                      color: chartColors.tooltipText,
                      fontSize: '11px',
                      fontWeight: 'bold'
                    }} 
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                  {availableYears.map((yr, idx) => {
                    const colors = ['#8b5cf6', '#10b981', '#3b82f6', '#f59e0b', '#ec4899'];
                    const barColor = colors[idx % colors.length];
                    return (
                      <Bar 
                        key={yr} 
                        dataKey={`Ano ${yr}`} 
                        fill={barColor} 
                        radius={[4, 4, 0, 0]} 
                      />
                    );
                  })}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* ETAPA 3: CONFRONTO COM O ESTOQUE ATUAL */}
      {(activeStep === 'all' || activeStep === 'step3') && (
        <div className="bg-brand-card dark:bg-zinc-900 border border-brand-border dark:border-white/5 rounded-3xl p-6 shadow-soft premium-glass space-y-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-500">
                <Scale className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-amber-500">Etapa 3 de 4</span>
                  <span className="text-xs font-black uppercase text-brand-text-primary dark:text-white">• Confronto Vendas x Estoque Atual</span>
                </div>
                <p className="text-[11px] text-brand-text-secondary">
                  Comparação direta do saldo físico disponível contra a demanda histórica para diagnosticar rupturas e excedentes.
                </p>
              </div>
            </div>
          </div>

          {/* Confrontation Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-2xl bg-brand-bg/40 dark:bg-zinc-800/40 border border-brand-border/30">
              <div className="text-[10px] uppercase font-black tracking-wider text-brand-blue mb-1">
                Estoque Físico Atual (Saldo)
              </div>
              <div className="text-2xl font-black font-mono text-brand-text-primary dark:text-white">
                {salesAnalysis.totalSaldoFisico.toLocaleString()} un
              </div>
              <div className="text-[10px] text-brand-text-secondary mt-1 font-mono">
                Valor Total: {formatCurrency(salesAnalysis.valorTotalEstoque)}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-brand-bg/40 dark:bg-zinc-800/40 border border-brand-border/30">
              <div className="text-[10px] uppercase font-black tracking-wider text-emerald-500 mb-1">
                Cobertura Geral da Rede
              </div>
              <div className="text-2xl font-black font-mono text-emerald-500">
                {salesAnalysis.coberturaMesesGeral.toFixed(1)} meses
              </div>
              <div className="text-[10px] text-brand-text-secondary mt-1 font-mono">
                Tempo estimado de autonomia global
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-brand-bg/40 dark:bg-zinc-800/40 border border-brand-border/30">
              <div className="text-[10px] uppercase font-black tracking-wider text-rose-500 mb-1">
                Ruptura de Estoque (Falta)
              </div>
              <div className="text-2xl font-black font-mono text-rose-500">
                {kpis.ruptura + kpis.abaixoMin} SKUs
              </div>
              <div className="text-[10px] text-rose-500/80 mt-1 font-mono">
                Demanda Desatendida: {formatCurrency(salesAnalysis.valorTotalRuptura)}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-brand-bg/40 dark:bg-zinc-800/40 border border-brand-border/30">
              <div className="text-[10px] uppercase font-black tracking-wider text-blue-500 mb-1">
                Capital Parado em Excesso
              </div>
              <div className="text-2xl font-black font-mono text-blue-500">
                {formatCurrency(salesAnalysis.valorTotalExcesso)}
              </div>
              <div className="text-[10px] text-brand-text-secondary mt-1 font-mono">
                {kpis.acimaMax} SKUs acima da capacidade máxima
              </div>
            </div>
          </div>

          {/* Visual Health Breakdown Bar */}
          <div className="p-5 rounded-2xl bg-brand-bg/30 dark:bg-zinc-800/30 border border-brand-border/30 space-y-3">
            <div className="flex items-center justify-between text-xs font-bold text-brand-text-secondary">
              <span>Distribuição da Situação do Estoque ({kpis.totalItems} SKUs)</span>
              <span className="font-mono">Confronto Realizado</span>
            </div>

            <div className="h-4 w-full bg-black/10 dark:bg-white/10 rounded-full overflow-hidden flex">
              <div 
                className="bg-rose-500 h-full" 
                style={{ width: `${kpis.totalItems ? (kpis.abaixoMin / kpis.totalItems) * 100 : 0}%` }}
                title={`Abaixo do Mínimo / Ruptura: ${kpis.abaixoMin}`}
              />
              <div 
                className="bg-amber-500 h-full" 
                style={{ width: `${kpis.totalItems ? (kpis.proximoMin / kpis.totalItems) * 100 : 0}%` }}
                title={`Próximo ao Mínimo: ${kpis.proximoMin}`}
              />
              <div 
                className="bg-emerald-500 h-full" 
                style={{ width: `${kpis.totalItems ? (kpis.faixaIdeal / kpis.totalItems) * 100 : 0}%` }}
                title={`Faixa Ideal: ${kpis.faixaIdeal}`}
              />
              <div 
                className="bg-blue-500 h-full" 
                style={{ width: `${kpis.totalItems ? (kpis.acimaMax / kpis.totalItems) * 100 : 0}%` }}
                title={`Acima do Máximo: ${kpis.acimaMax}`}
              />
              <div 
                className="bg-zinc-500 h-full" 
                style={{ width: `${kpis.totalItems ? (kpis.semMovimento / kpis.totalItems) * 100 : 0}%` }}
                title={`Sem Movimento: ${kpis.semMovimento}`}
              />
            </div>

            <div className="flex flex-wrap items-center gap-4 text-[10px] font-bold">
              <div className="flex items-center gap-1.5">
                <div className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                <span>Ruptura / Abaixo Mín: {kpis.abaixoMin} ({kpis.pctAbaixo}%)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <div className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                <span>Próximo ao Mín: {kpis.proximoMin}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <div className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                <span>Faixa Ideal: {kpis.faixaIdeal} ({kpis.pctIdeal}%)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <div className="w-2.5 h-2.5 rounded-full bg-blue-500" />
                <span>Excesso: {kpis.acimaMax} ({kpis.pctAcima}%)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <div className="w-2.5 h-2.5 rounded-full bg-zinc-500" />
                <span>Sem Giro: {kpis.semMovimento}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ETAPA 4: ESTOQUE MÍNIMO E MÁXIMO BASEADO NAS VENDAS */}
      {(activeStep === 'all' || activeStep === 'step4') && (
        <div className="bg-brand-card dark:bg-zinc-900 border border-brand-border dark:border-white/5 rounded-3xl p-6 shadow-soft premium-glass space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-500">
                <Target className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-emerald-500">Etapa 4 de 4</span>
                  <span className="text-xs font-black uppercase text-brand-text-primary dark:text-white">• Parametrização e Cálculo de Estoque Mínimo & Máximo</span>
                </div>
                <p className="text-[11px] text-brand-text-secondary">
                  Fórmula ponderada considerando o consumo de vendas nos anos anteriores e no ano atual com margens por Curva ABC.
                </p>
              </div>
            </div>

            <button
              onClick={handleRecalculateDynamically}
              className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 shadow-lg shadow-emerald-600/20 transition-all active:scale-95 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" /> Recalcular Mín / Máx Dinâmico
            </button>
          </div>

          {/* Parameter Tuning Bar */}
          <div className="p-5 rounded-2xl bg-brand-bg/40 dark:bg-zinc-800/40 border border-brand-border/40 grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
            <div>
              <label className="text-[10px] font-black uppercase tracking-wider text-brand-text-secondary block mb-1">
                Peso Ano Atual vs Anos Anteriores
              </label>
              <div className="flex items-center gap-2">
                <input 
                  type="range" 
                  min="10" 
                  max="90" 
                  value={weightCurrentYear} 
                  onChange={e => setWeightCurrentYear(parseInt(e.target.value, 10))}
                  className="w-full accent-emerald-500 cursor-pointer"
                />
                <span className="font-mono font-black text-brand-text-primary dark:text-white shrink-0 text-xs">
                  {weightCurrentYear}% / {100 - weightCurrentYear}%
                </span>
              </div>
              <span className="text-[9px] text-brand-text-secondary">
                {weightCurrentYear}% {currentYear} + {100 - weightCurrentYear}% Histórico
              </span>
            </div>

            <div>
              <label className="text-[10px] font-black uppercase tracking-wider text-brand-text-secondary block mb-1">
                Lead Time Padrão (Dias Entrega)
              </label>
              <div className="flex items-center gap-2">
                <input 
                  type="number" 
                  min="5" 
                  max="120" 
                  value={defaultLeadTime} 
                  onChange={e => setDefaultLeadTime(Math.max(1, parseInt(e.target.value, 10) || 1))}
                  className="w-20 px-2 py-1 font-mono font-bold text-center rounded-lg border border-brand-border dark:border-white/10 bg-brand-bg dark:bg-black/30"
                />
                <span className="text-[10px] text-brand-text-secondary">dias de reposição</span>
              </div>
            </div>

            <div>
              <label className="text-[10px] font-black uppercase tracking-wider text-brand-text-secondary block mb-1">
                Fator de Segurança (Mínimo)
              </label>
              <div className="flex items-center gap-2 font-mono text-[10px]">
                <span className="text-emerald-500 font-bold">A: +{safetyCurveA}%</span>
                <span className="text-blue-500 font-bold">B: +{safetyCurveB}%</span>
                <span className="text-amber-500 font-bold">C: +{safetyCurveC}%</span>
              </div>
              <span className="text-[9px] text-brand-text-secondary">Buffer contra volatilidade</span>
            </div>

            <div>
              <label className="text-[10px] font-black uppercase tracking-wider text-brand-text-secondary block mb-1">
                Ciclo de Compra (Máximo)
              </label>
              <div className="flex items-center gap-2 font-mono text-[10px]">
                <span className="text-emerald-500 font-bold">A: {maxCycleA}d</span>
                <span className="text-blue-500 font-bold">B: {maxCycleB}d</span>
                <span className="text-amber-500 font-bold">C: {maxCycleC}d</span>
              </div>
              <span className="text-[9px] text-brand-text-secondary">Teto máximo para evitar capital parado</span>
            </div>
          </div>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="bg-brand-card dark:bg-zinc-900 border border-brand-border dark:border-white/5 rounded-3xl p-4 shadow-soft premium-glass">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[280px]">
            {/* Search Input with Instant Autocomplete */}
            <div className="relative flex-1 min-w-[280px]">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-brand-text-secondary opacity-50" />
              <input
                type="text"
                value={activeSearchTerm}
                onChange={e => { updateSearchTerm(e.target.value); setSelectedItemCode(null); }}
                onFocus={() => setIsSearchFocused(true)}
                onBlur={() => setTimeout(() => setIsSearchFocused(false), 250)}
                placeholder="Buscar SKU / Catálogo ou Descrição..."
                className="w-full pl-9 pr-9 py-2 bg-brand-bg/50 dark:bg-black/30 border border-brand-border dark:border-white/10 rounded-xl text-xs font-bold text-brand-text-primary dark:text-white placeholder:text-brand-text-secondary/50 outline-none focus:border-emerald-500 transition-all"
              />
              {activeSearchTerm && (
                <button 
                  onClick={() => { updateSearchTerm(''); setSelectedItemCode(null); }} 
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-brand-text-secondary hover:text-brand-text-primary cursor-pointer p-0.5"
                  title="Limpar busca"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}

              {/* Autocomplete Suggestions Popup */}
              {isSearchFocused && searchSuggestions.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1.5 bg-brand-card dark:bg-zinc-900 border border-brand-border dark:border-white/15 rounded-2xl shadow-2xl p-2 z-50 max-h-80 overflow-y-auto divide-y divide-brand-border/30 dark:divide-white/5">
                  <div className="text-[10px] font-black uppercase tracking-wider text-brand-text-secondary px-2.5 py-1.5 flex items-center justify-between">
                    <span>Itens correspondentes ({searchSuggestions.length})</span>
                    <span className="text-emerald-500 font-mono text-[9px]">Clique para filtrar o item</span>
                  </div>
                  {searchSuggestions.map((item) => (
                    <button
                      key={`${item.cod}-${item.filial}`}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setSelectedItemCode(item.cod);
                        updateSearchTerm(item.cod);
                        setIsSearchFocused(false);
                      }}
                      className="w-full text-left p-2.5 rounded-xl hover:bg-emerald-500/10 hover:border-emerald-500/30 border border-transparent transition-all flex items-center justify-between gap-3 group cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-black text-xs text-brand-text-primary dark:text-white group-hover:text-emerald-500">
                            SKU: {item.cod}
                          </span>
                          {item.num_cat_fab && (
                            <span className="text-[10px] font-mono bg-brand-bg dark:bg-zinc-800 px-1.5 py-0.5 rounded text-brand-text-secondary">
                              Cat: {item.num_cat_fab}
                            </span>
                          )}
                          <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-brand-bg dark:bg-zinc-800 text-brand-text-secondary font-bold">
                            {cleanFilialName(item.filial).toUpperCase()}
                          </span>
                        </div>
                        <div className="text-xs text-brand-text-secondary truncate mt-0.5 font-medium group-hover:text-brand-text-primary dark:group-hover:text-zinc-200">
                          {item.desc}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-[10px] font-mono font-black text-brand-text-primary dark:text-white">
                          Estoque: {item.saldo} {item.un}
                        </div>
                        <div className="text-[9px] mt-0.5">
                          {getStatusBadge(item.status)}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Status Select */}
            <select
              value={statusFilter}
              onChange={e => { setStatusFilter(e.target.value as any); setPage(0); }}
              className="px-3 py-2 bg-brand-bg/50 dark:bg-black/30 border border-brand-border dark:border-white/10 rounded-xl text-xs font-bold text-brand-text-primary dark:text-white outline-none cursor-pointer"
            >
              <option value="ALL">Status: Todos</option>
              <option value="RUPTURA">🔴 Ruptura Imediata</option>
              <option value="ABAIXO_MINIMO">🔴 Abaixo do Mínimo</option>
              <option value="PROXIMO_MINIMO">🟡 Próximo ao Mínimo</option>
              <option value="FAIXA_IDEAL">🟢 Faixa Ideal</option>
              <option value="ACIMA_MAXIMO">🔵 Acima do Máximo (Excesso)</option>
              <option value="SEM_MOVIMENTO">⚪ Sem Giro (Obsoleto)</option>
              <option value="SEM_PARAMETRO">⚪ Sem Parâmetro</option>
              <option value="EDITED">✏️ Somente Editados Manuais</option>
            </select>

            {/* Filial Select - Displays in uppercase */}
            <select
              value={filialFilter}
              onChange={e => { setFilialFilter(e.target.value); setPage(0); }}
              className="px-3 py-2 bg-brand-bg/50 dark:bg-black/30 border border-brand-border dark:border-white/10 rounded-xl text-xs font-bold uppercase text-brand-text-primary dark:text-white outline-none cursor-pointer"
            >
              <option value="">Filial: Todas</option>
              {availableFiliais.map(f => (
                <option key={f} value={f}>{cleanFilialName(f).toUpperCase()}</option>
              ))}
            </select>

            {/* Grupo Select */}
            <select
              value={groupFilter}
              onChange={e => { setGroupFilter(e.target.value); setPage(0); }}
              className="px-3 py-2 bg-brand-bg/50 dark:bg-black/30 border border-brand-border dark:border-white/10 rounded-xl text-xs font-bold text-brand-text-primary dark:text-white outline-none cursor-pointer max-w-[160px]"
            >
              <option value="">Grupo: Todos</option>
              {availableGroups.map(g => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>

            {/* Curva ABC Select */}
            <select
              value={curvaFilter}
              onChange={e => { setCurvaFilter(e.target.value); setPage(0); }}
              className="px-3 py-2 bg-brand-bg/50 dark:bg-black/30 border border-brand-border dark:border-white/10 rounded-xl text-xs font-bold text-brand-text-primary dark:text-white outline-none cursor-pointer"
            >
              <option value="">Curva: Todas</option>
              <option value="A">Curva A</option>
              <option value="B">Curva B</option>
              <option value="C">Curva C</option>
            </select>
          </div>

          {/* Results count & Page size */}
          <div className="flex items-center gap-3 text-xs text-brand-text-secondary">
            <span className="font-mono font-bold">
              {filteredRecords.length.toLocaleString()} itens analisados
            </span>
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] uppercase font-bold">Por página:</span>
              {[50, 100, 250, 'all'].map(size => (
                <button
                  key={size}
                  onClick={() => { setPageSize(size as any); setPage(0); }}
                  className={`px-2 py-1 rounded-lg text-[10px] font-mono font-bold transition-all ${
                    pageSize === size 
                      ? 'bg-emerald-500 text-white' 
                      : 'bg-brand-bg dark:bg-zinc-800 text-brand-text-secondary hover:text-brand-text-primary'
                  }`}
                >
                  {size === 'all' ? 'Todas' : size}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Active Filter Pill when Item or Search Term is Selected */}
        {(selectedItemCode || activeSearchTerm) && (
          <div className="mt-3.5 pt-3 border-t border-brand-border/40 dark:border-white/10 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-md bg-emerald-500 text-white text-[9px] font-black uppercase tracking-wider font-mono">
                Filtro Ativo
              </span>
              <span className="text-xs font-bold text-brand-text-primary dark:text-white">
                {selectedItemCode 
                  ? `Filtrando exclusivamente o SKU: ${selectedItemCode}` 
                  : `Filtrando por: "${activeSearchTerm}"`}
              </span>
              <span className="text-[11px] text-brand-text-secondary font-mono">
                ({filteredRecords.length} {filteredRecords.length === 1 ? 'item retornado' : 'itens retornados'})
              </span>
            </div>
            <button
              onClick={() => {
                setSelectedItemCode(null);
                updateSearchTerm('');
              }}
              className="px-3 py-1 bg-brand-bg dark:bg-zinc-800 hover:bg-rose-500/10 hover:text-rose-500 border border-brand-border/50 dark:border-white/10 rounded-xl text-[10px] font-black uppercase tracking-wider text-brand-text-secondary transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <X className="w-3 h-3" /> Limpar Filtro & Exibir Todos
            </button>
          </div>
        )}
      </div>

      {/* Main Table Container with 4-Step Columns */}
      <div className="bg-brand-card dark:bg-zinc-900 border border-brand-border dark:border-white/5 rounded-3xl overflow-hidden shadow-2xl premium-glass">
        <div className="overflow-x-auto max-h-[680px]">
          <table className="w-full text-left border-collapse min-w-[1300px]">
            <thead className="sticky top-0 bg-brand-card/95 dark:bg-zinc-900/95 backdrop-blur-md z-20 border-b border-brand-border dark:border-white/10 text-[10px] font-black uppercase tracking-wider text-brand-text-secondary">
              <tr>
                <th className="py-3.5 px-4 w-[160px]">Diagnóstico</th>
                <th className="py-3.5 px-4 w-[130px]">SKU / Catálogo</th>
                <th className="py-3.5 px-4">Descrição & Curva</th>
                <th className="py-3.5 px-3 w-[110px]">Filial</th>
                <th className="py-3.5 px-3 text-right w-[115px] text-purple-500 bg-purple-500/5">
                  Vendido Ano Anterior ({previousYear})
                </th>
                <th className="py-3.5 px-3 text-right w-[115px] text-emerald-500 bg-emerald-500/5">
                  Vendido no Ano de 2025
                </th>
                <th className="py-3.5 px-3 text-right w-[90px]">Demanda Mês</th>
                <th className="py-3.5 px-3 text-right w-[90px] font-black">Estoque Atual</th>
                <th className="py-3.5 px-3 text-center w-[80px]">Cobertura</th>
                <th className="py-3.5 px-3 text-center w-[110px] text-emerald-500 bg-emerald-500/5">
                  Estoque Mínimo
                </th>
                <th className="py-3.5 px-3 text-center w-[110px] text-blue-500 bg-blue-500/5">
                  Estoque Máximo
                </th>
                <th className="py-3.5 px-3 text-right w-[120px] text-rose-500">Sugestão Compra</th>
                <th className="py-3.5 px-3 text-right w-[100px] text-blue-500">Excesso</th>
                <th className="py-3.5 px-3 text-center w-[60px]">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-border/40 dark:divide-white/5 text-xs font-sans">
              {paginatedRows.length === 0 ? (
                <tr>
                  <td colSpan={14} className="py-16 text-center text-brand-text-secondary font-mono">
                    Nenhum produto atende aos critérios de filtro selecionados.
                  </td>
                </tr>
              ) : (
                paginatedRows.map((r) => {
                  const safeMin = r.estoqueMin;
                  const safeMax = Math.max(safeMin, r.estoqueMax);
                  const saldo = r.saldo;
                  const media = r.mediaMensalPonderada || r.mediaMensal || 0;
                  const cobertura = media > 0 ? (saldo / media) : (saldo > 0 ? 99 : 0);

                  return (
                    <tr 
                      key={`${r.cod}-${r.filial}`}
                      className="hover:bg-brand-blue/5 dark:hover:bg-white/[0.02] transition-colors group"
                    >
                      {/* Diagnóstico */}
                      <td className="py-3 px-4">
                        {getStatusBadge(r.status)}
                      </td>

                      {/* SKU / Part Number */}
                      <td className="py-3 px-4 font-mono">
                        <div className="font-black text-brand-text-primary dark:text-white flex items-center gap-1.5">
                          <span>{r.cod}</span>
                          {r.isEdited && (
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" title="Editado manualmente" />
                          )}
                        </div>
                        {r.num_cat_fab && (
                          <div className="text-[9px] text-brand-text-secondary opacity-70 truncate max-w-[120px]">
                            {r.num_cat_fab}
                          </div>
                        )}
                      </td>

                      {/* Descricao & Curva */}
                      <td className="py-3 px-4">
                        <div className="font-bold text-brand-text-primary dark:text-zinc-200 line-clamp-1" title={r.desc}>
                          {r.desc}
                        </div>
                        <div className="flex items-center gap-2 mt-0.5 text-[9px] text-brand-text-secondary">
                          <span className="font-mono">{r.grupo}</span>
                          {r.curva && (
                            <span className={`px-1.5 py-0.2 rounded font-black font-mono ${
                              r.curva === 'A' ? 'bg-emerald-500/10 text-emerald-500' :
                              r.curva === 'B' ? 'bg-blue-500/10 text-blue-500' : 'bg-amber-500/10 text-amber-500'
                            }`}>
                              Curva {r.curva}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Filial - Always in uppercase */}
                      <td className="py-3 px-3">
                        <span className="px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold uppercase bg-brand-bg dark:bg-black/30 border border-brand-border/40 text-brand-text-primary dark:text-zinc-300">
                          {cleanFilialName(r.filial).toUpperCase()}
                        </span>
                      </td>

                      {/* Vendido no Ano Anterior */}
                      <td className="py-3 px-3 text-right font-mono font-bold text-purple-600 dark:text-purple-400 bg-purple-500/[0.02]">
                        {((r.vendasAnoAnterior !== undefined ? r.vendasAnoAnterior : r.vendasAnosAnteriores) || 0).toLocaleString()} {r.un}
                      </td>

                      {/* Vendido no Ano de 2025 */}
                      <td className="py-3 px-3 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/[0.02]">
                        {((r.vendas2025 !== undefined ? r.vendas2025 : r.vendasAnoAtual) || 0).toLocaleString()} {r.un}
                      </td>

                      {/* Demanda Média Mensal */}
                      <td className="py-3 px-3 text-right font-mono text-brand-text-secondary">
                        {Math.round(media * 10) / 10} /mês
                      </td>

                      {/* Saldo Físico (Estoque Atual) */}
                      <td className="py-3 px-3 text-right font-mono font-black text-brand-text-primary dark:text-white">
                        {r.saldo.toLocaleString()} {r.un}
                      </td>

                      {/* Cobertura em Meses */}
                      <td className="py-3 px-3 text-center font-mono">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          cobertura < 1 ? 'bg-rose-500/10 text-rose-500' :
                          cobertura <= 2.5 ? 'bg-emerald-500/10 text-emerald-500' :
                          'bg-blue-500/10 text-blue-500'
                        }`}>
                          {cobertura >= 99 ? '99+ m' : `${cobertura.toFixed(1)} m`}
                        </span>
                      </td>

                      {/* Estoque Mínimo (Editable Input) */}
                      <td className="py-2.5 px-3 text-center bg-emerald-500/[0.02]">
                        <input
                          type="number"
                          min="0"
                          value={r.estoqueMin}
                          onChange={(e) => {
                            const val = parseInt(e.target.value, 10) || 0;
                            handleUpdateItem(r.cod, r.filial, val, r.estoqueMax);
                          }}
                          className="w-20 px-2 py-1 text-center font-mono font-black text-xs rounded-lg border border-brand-border dark:border-white/10 bg-brand-bg/60 dark:bg-zinc-800 text-emerald-600 dark:text-emerald-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 outline-none transition-all"
                          title="Clique para alterar o Estoque Mínimo"
                        />
                      </td>

                      {/* Estoque Máximo (Editable Input) */}
                      <td className="py-2.5 px-3 text-center bg-blue-500/[0.02]">
                        <input
                          type="number"
                          min={r.estoqueMin}
                          value={r.estoqueMax}
                          onChange={(e) => {
                            const val = parseInt(e.target.value, 10) || 0;
                            handleUpdateItem(r.cod, r.filial, r.estoqueMin, val);
                          }}
                          className="w-20 px-2 py-1 text-center font-mono font-black text-xs rounded-lg border border-brand-border dark:border-white/10 bg-brand-bg/60 dark:bg-zinc-800 text-blue-600 dark:text-blue-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 outline-none transition-all"
                          title="Clique para alterar o Estoque Máximo"
                        />
                      </td>

                      {/* Sugestão de Reposição */}
                      <td className="py-3 px-3 text-right">
                        {r.sugestaoCompra > 0 ? (
                          <div>
                            <div className="font-mono font-black text-rose-500">
                              +{r.sugestaoCompra} {r.un}
                            </div>
                            <div className="text-[9px] font-mono text-brand-text-secondary">
                              {formatCurrency(r.sugestaoCompra * (r.custo || r.preco || 0))}
                            </div>
                          </div>
                        ) : (
                          <span className="font-mono text-brand-text-secondary opacity-40">-</span>
                        )}
                      </td>

                      {/* Excesso */}
                      <td className="py-3 px-3 text-right">
                        {r.excessoQtd > 0 ? (
                          <div>
                            <div className="font-mono font-black text-blue-500">
                              {r.excessoQtd} {r.un}
                            </div>
                            <div className="text-[9px] font-mono text-brand-text-secondary">
                              {formatCurrency(r.excessoQtd * (r.custo || r.preco || 0))}
                            </div>
                          </div>
                        ) : (
                          <span className="font-mono text-brand-text-secondary opacity-40">-</span>
                        )}
                      </td>

                      {/* Ações */}
                      <td className="py-3 px-3 text-center">
                        <button
                          onClick={() => handleResetSingle(r.cod, r.filial)}
                          className="p-1.5 rounded-lg text-brand-text-secondary hover:text-emerald-500 hover:bg-emerald-500/10 transition-all cursor-pointer opacity-40 group-hover:opacity-100"
                          title="Recalcular parâmetros com base na demanda"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Table Footer with Pagination */}
        {pageSize !== 'all' && totalPages > 1 && (
          <div className="px-6 py-4 border-t border-brand-border dark:border-white/5 flex flex-wrap items-center justify-between gap-4 bg-brand-bg/30 dark:bg-black/20">
            <span className="text-xs font-mono text-brand-text-secondary font-bold">
              Página <strong className="text-brand-text-primary dark:text-white">{page + 1}</strong> de {totalPages} ({filteredRecords.length.toLocaleString()} SKUs)
            </span>

            <div className="flex items-center gap-2">
              <button
                disabled={page === 0}
                onClick={() => setPage(p => Math.max(0, p - 1))}
                className="px-3 py-1.5 rounded-xl border border-brand-border dark:border-white/10 text-xs font-bold font-mono disabled:opacity-30 disabled:cursor-not-allowed hover:bg-brand-hover"
              >
                Anterior
              </button>

              <div className="flex items-center gap-1">
                {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                  let pNum = i;
                  if (totalPages > 5 && page > 2) {
                    pNum = Math.min(totalPages - 1, page - 2 + i);
                  }
                  return (
                    <button
                      key={pNum}
                      onClick={() => setPage(pNum)}
                      className={`w-8 h-8 rounded-xl font-mono text-xs font-bold transition-all ${
                        page === pNum
                          ? 'bg-emerald-500 text-white shadow-md'
                          : 'text-brand-text-secondary hover:bg-brand-hover'
                      }`}
                    >
                      {pNum + 1}
                    </button>
                  );
                })}
              </div>

              <button
                disabled={page >= totalPages - 1}
                onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))}
                className="px-3 py-1.5 rounded-xl border border-brand-border dark:border-white/10 text-xs font-bold font-mono disabled:opacity-30 disabled:cursor-not-allowed hover:bg-brand-hover"
              >
                Próxima
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal: Parametrização em Massa */}
      {isMassModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-brand-card dark:bg-zinc-900 border border-brand-border dark:border-white/10 rounded-3xl p-6 max-w-lg w-full shadow-2xl space-y-5 animate-scale-up">
            <div className="flex items-center justify-between pb-3 border-b border-brand-border dark:border-white/10">
              <div className="flex items-center gap-2.5">
                <div className="p-2.5 rounded-xl bg-brand-blue/10 text-brand-blue">
                  <Wand2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black uppercase tracking-wider text-brand-text-primary dark:text-white">
                    Parametrização de Estoque em Massa
                  </h3>
                  <span className="text-[10px] text-brand-text-secondary font-mono">
                    Calibre o Estoque Mínimo e Máximo por dias de cobertura de vendas
                  </span>
                </div>
              </div>
              <button 
                onClick={() => setIsMassModalOpen(false)}
                className="p-1.5 rounded-xl text-brand-text-secondary hover:text-brand-text-primary hover:bg-brand-hover cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scope selection */}
            <div className="space-y-2">
              <label className="text-[10px] font-black uppercase tracking-wider text-brand-text-secondary">
                Aplicar Regras Para:
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setMassTargetScope('filtered')}
                  className={`py-2 px-3 rounded-xl text-xs font-bold transition-all border ${
                    massTargetScope === 'filtered'
                      ? 'border-emerald-500 bg-emerald-500/10 text-emerald-500'
                      : 'border-brand-border text-brand-text-secondary'
                  }`}
                >
                  Itens Filtrados ({filteredRecords.length.toLocaleString()})
                </button>
                <button
                  type="button"
                  onClick={() => setMassTargetScope('all')}
                  className={`py-2 px-3 rounded-xl text-xs font-bold transition-all border ${
                    massTargetScope === 'all'
                      ? 'border-emerald-500 bg-emerald-500/10 text-emerald-500'
                      : 'border-brand-border text-brand-text-secondary'
                  }`}
                >
                  Todos os SKUs ({records.length.toLocaleString()})
                </button>
              </div>
            </div>

            {/* Curve Parameters */}
            <div className="space-y-3">
              <div className="p-3 rounded-2xl bg-brand-bg/50 dark:bg-zinc-800/50 border border-brand-border/40 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-emerald-500 font-mono">Curva A (Alto Giro)</span>
                  <span className="text-[10px] text-brand-text-secondary font-mono">Dias de Venda</span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[9px] font-bold text-brand-text-secondary block mb-1">Mínimo (Dias)</label>
                    <input 
                      type="number"
                      min="1"
                      value={massCurveA_Min}
                      onChange={e => setMassCurveA_Min(Math.max(1, parseInt(e.target.value, 10) || 1))}
                      className="w-full px-3 py-1.5 rounded-lg border border-brand-border dark:border-white/10 bg-brand-bg dark:bg-black/30 text-xs font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-[9px] font-bold text-brand-text-secondary block mb-1">Máximo (Dias)</label>
                    <input 
                      type="number"
                      min="1"
                      value={massCurveA_Max}
                      onChange={e => setMassCurveA_Max(Math.max(1, parseInt(e.target.value, 10) || 1))}
                      className="w-full px-3 py-1.5 rounded-lg border border-brand-border dark:border-white/10 bg-brand-bg dark:bg-black/30 text-xs font-mono font-bold"
                    />
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-brand-bg/50 dark:bg-zinc-800/50 border border-brand-border/40 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-blue-500 font-mono">Curva B (Giro Médio)</span>
                  <span className="text-[10px] text-brand-text-secondary font-mono">Dias de Venda</span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[9px] font-bold text-brand-text-secondary block mb-1">Mínimo (Dias)</label>
                    <input 
                      type="number"
                      min="1"
                      value={massCurveB_Min}
                      onChange={e => setMassCurveB_Min(Math.max(1, parseInt(e.target.value, 10) || 1))}
                      className="w-full px-3 py-1.5 rounded-lg border border-brand-border dark:border-white/10 bg-brand-bg dark:bg-black/30 text-xs font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-[9px] font-bold text-brand-text-secondary block mb-1">Máximo (Dias)</label>
                    <input 
                      type="number"
                      min="1"
                      value={massCurveB_Max}
                      onChange={e => setMassCurveB_Max(Math.max(1, parseInt(e.target.value, 10) || 1))}
                      className="w-full px-3 py-1.5 rounded-lg border border-brand-border dark:border-white/10 bg-brand-bg dark:bg-black/30 text-xs font-mono font-bold"
                    />
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-brand-bg/50 dark:bg-zinc-800/50 border border-brand-border/40 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-amber-500 font-mono">Curva C (Baixo Giro)</span>
                  <span className="text-[10px] text-brand-text-secondary font-mono">Dias de Venda</span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[9px] font-bold text-brand-text-secondary block mb-1">Mínimo (Dias)</label>
                    <input 
                      type="number"
                      min="1"
                      value={massCurveC_Min}
                      onChange={e => setMassCurveC_Min(Math.max(1, parseInt(e.target.value, 10) || 1))}
                      className="w-full px-3 py-1.5 rounded-lg border border-brand-border dark:border-white/10 bg-brand-bg dark:bg-black/30 text-xs font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-[9px] font-bold text-brand-text-secondary block mb-1">Máximo (Dias)</label>
                    <input 
                      type="number"
                      min="1"
                      value={massCurveC_Max}
                      onChange={e => setMassCurveC_Max(Math.max(1, parseInt(e.target.value, 10) || 1))}
                      className="w-full px-3 py-1.5 rounded-lg border border-brand-border dark:border-white/10 bg-brand-bg dark:bg-black/30 text-xs font-mono font-bold"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsMassModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-brand-text-secondary hover:text-brand-text-primary cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleApplyMassRules}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase tracking-wider shadow-lg shadow-emerald-600/20 cursor-pointer"
              >
                Aplicar Parâmetros
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Seletor e Mapeador de Colunas dos Anos */}
      {isYearColumnsModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-brand-card dark:bg-zinc-900 border border-brand-border dark:border-white/10 rounded-3xl p-6 max-w-xl w-full shadow-2xl space-y-5 animate-scale-up">
            <div className="flex items-center justify-between pb-3 border-b border-brand-border dark:border-white/10">
              <div className="flex items-center gap-2.5">
                <div className="p-2.5 rounded-xl bg-purple-500/10 text-purple-500">
                  <Calendar className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black uppercase tracking-wider text-brand-text-primary dark:text-white">
                    Seletor de Colunas dos Anos (Ano Anterior & {currentYear})
                  </h3>
                  <span className="text-[10px] text-brand-text-secondary font-mono">
                    Defina as colunas de vendas para apurar o histórico e confrontar com o estoque atual
                  </span>
                </div>
              </div>
              <button 
                onClick={() => setIsYearColumnsModalOpen(false)}
                className="p-1.5 rounded-xl text-brand-text-secondary hover:text-brand-text-primary hover:bg-brand-hover cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              {/* Colunas do Ano Anterior */}
              <div className="p-4 rounded-2xl bg-purple-500/5 border border-purple-500/20 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-purple-500" />
                    <span className="font-black uppercase tracking-wider text-purple-600 dark:text-purple-400">
                      1. Colunas do Ano Anterior ({previousYear})
                    </span>
                  </div>
                  <span className="text-[10px] font-mono text-brand-text-secondary">
                    Total vendido apurado: <strong>{salesAnalysis.totalVendasAnoAnterior.toLocaleString()} un</strong>
                  </span>
                </div>
                <p className="text-[11px] text-brand-text-secondary">
                  Colunas da planilha utilizadas para somar e analisar as vendas realizadas nos anos anteriores:
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  {selectedPrevYearCols.map((colName) => (
                    <span 
                      key={colName}
                      className="px-2.5 py-1 rounded-lg bg-purple-500/10 text-purple-600 dark:text-purple-300 font-mono text-[11px] font-bold border border-purple-500/20 flex items-center gap-1.5"
                    >
                      <Check className="w-3 h-3 text-purple-500" />
                      {colName}
                    </span>
                  ))}
                  {selectedPrevYearCols.length === 0 && (
                    <span className="text-rose-500 text-[10px] font-mono">Nenhuma coluna configurada para o Ano Anterior.</span>
                  )}
                </div>
              </div>

              {/* Colunas do Ano Atual */}
              <div className="p-4 rounded-2xl bg-emerald-500/5 border border-emerald-500/20 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                    <span className="font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                      2. Colunas do Ano Atual ({currentYear})
                    </span>
                  </div>
                  <span className="text-[10px] font-mono text-brand-text-secondary">
                    Total vendido apurado: <strong>{salesAnalysis.totalVendas2025.toLocaleString()} un</strong>
                  </span>
                </div>
                <p className="text-[11px] text-brand-text-secondary">
                  Colunas da planilha utilizadas para somar e analisar as vendas realizadas no ano de {currentYear}:
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  {selectedCurrentYearCols.map((colName) => (
                    <span 
                      key={colName}
                      className="px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 font-mono text-[11px] font-bold border border-emerald-500/20 flex items-center gap-1.5"
                    >
                      <Check className="w-3 h-3 text-emerald-500" />
                      {colName}
                    </span>
                  ))}
                  {selectedCurrentYearCols.length === 0 && (
                    <span className="text-rose-500 text-[10px] font-mono">Nenhuma coluna configurada para {currentYear}.</span>
                  )}
                </div>
              </div>

              {/* Confronto e Dimensionamento */}
              <div className="p-3.5 rounded-2xl bg-brand-bg/60 dark:bg-zinc-800/60 border border-brand-border/40 space-y-1.5">
                <span className="text-[10px] font-black uppercase tracking-wider text-brand-text-secondary block">
                  3. Confronto com Estoque Atual & Dimensionamento Mín/Máx:
                </span>
                <ul className="text-[11px] text-brand-text-secondary space-y-1 list-disc pl-4">
                  <li>Calcula o total vendido no ano anterior ({previousYear}) e no ano de {currentYear}.</li>
                  <li>Confronta as vendas com o Estoque Físico Atual ({salesAnalysis.totalSaldoFisico.toLocaleString()} un).</li>
                  <li>Calcula a Demanda Mensal Ponderada ({weightCurrentYear}% ano atual + {100 - weightCurrentYear}% ano anterior).</li>
                  <li>Recalcula Estoque Mínimo com Margem de Segurança Estatística e Estoque Máximo por Ciclo de Compra.</li>
                </ul>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-brand-border/40 dark:border-white/10">
              <button
                type="button"
                onClick={() => setIsYearColumnsModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-brand-text-secondary hover:text-brand-text-primary cursor-pointer"
              >
                Fechar
              </button>
              <button
                type="button"
                onClick={handleCalculateYearSales}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase tracking-wider shadow-lg shadow-emerald-600/20 flex items-center gap-2 cursor-pointer transition-all active:scale-95"
              >
                <Zap className="w-3.5 h-3.5" />
                Calcular Vendas dos Anos & Projetar Mín/Máx
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
