/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import * as XLSX from 'xlsx';
import { 
  Upload, 
  BarChart3, 
  LayoutDashboard, 
  AlertCircle, 
  RefreshCcw, 
  FileSpreadsheet, 
  Users, 
  LogIn,
  ClipboardList, 
  History,
  Package,
  ChevronRight,
  Filter,
  X,
  Maximize2,
  Minimize2,
  TrendingDown,
  TrendingUp,
  ShoppingCart,
  DollarSign,
  Clock,
  ArrowUpRight,
  ArrowDownRight,
  FileText,
  Box,
  Hash,
  FilePlus,
  CheckCircle2,
  EyeOff,
  Sparkles,
  Tag,
  ChevronLeft,
  Zap,
  ShieldCheck,
  BrainCircuit,
  AlertTriangle,
  Workflow,
  Terminal,
  FileDown,
  Share2,
  ArrowRight,
  Eye,
  Quote,
  Activity,
  ChevronDown,
  Plus,
  Cpu,
  BarChart2,
  PackageSearch,
  Sun,
  Moon,
  MapPin,
  RefreshCw,
  Ghost,
  Archive,
  Layers,
  Network,
  LayoutGrid,
  TableProperties,
  Search,
  ArrowRightLeft,
  Building2,
  PieChart,
  Settings,
  Printer,
  Trash2,
  Factory,
  Mail,
  Send,
  Check,
  MessageSquare,
  Phone,
  Calendar,
  Info,
  SlidersHorizontal,
  Download,
  ArrowUpDown,
  ArrowUp,
  ArrowDown
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

import { AuthProvider, useAuth } from './lib/AuthContext';
import UsersManagement from './components/UsersManagement';
import AuditLogs from './components/AuditLogs';
import MinMaxDashboardView from './components/MinMaxDashboardView';
import { useVirtualScroll } from './utils/useVirtualScroll';

type Module = 'dashboard' | 'predictive' | 'transfers' | 'purchases' | 'sem_giro' | 'settings' | 'users' | 'audit' | 'logs' | 'permissions' | 'integrations';

const MONTH_NAMES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const FULL_MONTH_NAMES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  Cell,
  LineChart,
  Line,
  ComposedChart,
  AreaChart,
  Area,
  ScatterChart,
  Scatter,
  ZAxis,
  Legend,
  ReferenceLine
} from 'recharts';
import { DashboardData, PurchaseRecord, AppMode } from './types';
import { formatCurrency, formatFullCurrency, downloadMinMaxTemplateExcel, cleanFilialName } from './utils/processFile';
import { processFileInBackground } from './utils/processFileWorkerClient';
import { setItemSafe, getItemSafe } from './utils/storage';
import { useToast } from './components/Toast';
import { OrderHistoryModal } from './components/OrderHistoryModal';
import {
  loadCartDraft,
  saveCartDraft,
  loadOrderHistory,
  saveOrderHistory,
  buildOrderHistoryEntry,
  buildRecentOrderedSkuMap,
  OrderHistoryEntry,
} from './utils/orderHistory';
import { 
  StatusPill, 
  TransferStatusBadge, 
  CRIT_LABELS, 
  CRIT_COLORS_LIGHT, 
  CRIT_COLORS_DARK, 
  CRIT_COLORS, 
  CRIT_ICONS 
} from './components/StatusPill';
import { ItemDetailModal } from './components/ItemDetailModal';
import { TransferModal } from './components/TransferModal';
import { FinanceDashboardView } from './components/FinanceDashboardView';
import { PartnerDetailsModal } from './components/PartnerDetailsModal';
import { GroupDetailsModal } from './components/GroupDetailsModal';
import { SemGiroDashboardView } from './components/SemGiroDashboardView';
import { PurchaseTransferDecisionModal, DecisionTransferAction } from './components/PurchaseTransferDecisionModal';
import { PurchaseSweepModal } from './components/PurchaseSweepModal';
import {
  computeReservedBySourceMap,
  getDonorOptionsForItem,
  buildOptimalSplitPlan,
  analyzePurchaseCartSweep,
  getBranchRegion,
  getRegionLabel,
  isSameRegion,
  getUnitCost,
  getReservationKey,
  getInventoryByCodMap,
  EMPTY_SWEEP_SUMMARY,
  DonorBranchOption,
  PurchaseSweepCandidate,
} from './utils/transferIntelligence';

const PT_COLLATOR = new Intl.Collator('pt-BR', { sensitivity: 'base' });

const GOOGLE_DRIVE_FILE_ID = "1hS4LpPqSavyxsK_B1PBiCxMcKnpNYyIT";
const CSV_URL = `https://drive.google.com/uc?export=download&id=${GOOGLE_DRIVE_FILE_ID}`;

/**
 * Normalizes and processes CSV or XLSX data from Google Drive
 */
async function carregarPlanilha(): Promise<DashboardData | null> {
  const CACHE_KEY = 'cortex_drive_cache_v1';
  console.log("Iniciando carregamento da planilha do Google Drive...");
  
  try {
    const tryFetch = async (url: string) => {
      try {
        const proxyUrl = `/api/proxy-drive?url=${encodeURIComponent(url)}`;
        console.log(`Buscando via proxy: ${proxyUrl.substring(0, 50)}...`);
        const response = await fetch(proxyUrl);
        
        if (!response.ok) {
          let errorInfo = "";
          try {
            const errorJson = await response.json();
            errorInfo = errorJson.error || JSON.stringify(errorJson);
          } catch (e) {
            errorInfo = response.statusText;
          }
          console.error(`Status de erro na resposta do proxy (${response.status}): ${errorInfo}`);
          return null;
        }
        
        const contentType = response.headers.get('content-type') || '';
        const arrayBuffer = await response.arrayBuffer();

        // If it looks like HTML, it's probably a Google Drive landing page/error/login
        if (contentType.includes('text/html')) {
          const text = new TextDecoder().decode(arrayBuffer);
          if (text.trim().toLowerCase().startsWith('<!doctype html') || text.trim().toLowerCase().startsWith('<html')) {
            console.warn("Recebido HTML em vez de Planilha. Verifique se o arquivo está público e se o link está correto. URL:", url);
            return null;
          }
        }
        
        return arrayBuffer;
      } catch (e: any) {
        console.error(`Erro de rede ao tentar buscar no proxy para URL ${url}:`, e.message);
        return null;
      }
    };

    // Priority 1: Google Sheets Export (More reliable for shared docs)
    const sheetsUrl = `https://docs.google.com/spreadsheets/d/${GOOGLE_DRIVE_FILE_ID}/export?format=xlsx&t=${Date.now()}`;
    let buffer = await tryFetch(sheetsUrl);

    // Priority 2: Direct UC Download (Fallback)
    if (!buffer) {
      console.log("Tentando fallback para UC download link...");
      buffer = await tryFetch(`${CSV_URL}&t=${Date.now()}`);
    }

    if (!buffer) {
      // Try to return from cache if fetch fails
      const cached = await getItemSafe<DashboardData>(CACHE_KEY);
      if (cached) {
        console.log("Falha na rede - carregando do cache seguro (IndexedDB)");
        return cached;
      }
      throw new Error("Erro ao baixar planilha do Google Drive. Verifique se o arquivo está público (Qualquer pessoa com o link).");
    }

    console.log("Planilha recebida com sucesso. Tamanho:", buffer.byteLength, "bytes");

    const workbook = XLSX.read(buffer, { type: 'array' });
    console.log("Workbook lido. Abas encontradas:", workbook.SheetNames);
    
    let bestData: any[] = [];
    let usedSheet = "";

    // Tentativa de encontrar a melhor aba (a que tem mais dados úteis)
    for (const sheetName of workbook.SheetNames) {
      const worksheet = workbook.Sheets[sheetName];
      const sheetData = XLSX.utils.sheet_to_json(worksheet, { defval: "" }) as any[];
      
      // Prioriza abas que parecem conter dados (pelo nome)
      const nameLower = sheetName.toLowerCase();
      const isDataSheet = nameLower.includes('dado') || nameLower.includes('estoq') || 
                          nameLower.includes('prod') || nameLower.includes('mov') || 
                          nameLower.includes('geral') || nameLower.includes('itens');
      
      if (isDataSheet && sheetData.length > 5) {
        bestData = sheetData;
        usedSheet = sheetName;
        break; 
      }

      if (sheetData.length > bestData.length) {
        bestData = sheetData;
        usedSheet = sheetName;
      }
    }

    if (bestData.length === 0) {
      console.warn("Nenhum dado encontrado em nenhuma aba da planilha.");
      return null;
    }

    console.log(`Usando aba: "${usedSheet}" com ${bestData.length} linhas.`);

    const targetWorksheet = workbook.Sheets[usedSheet];
    // Encontrar os cabeçalhos reais (procurar linha com Código e Descrição)
    let headerRowIdx = -1;
    const rawData = XLSX.utils.sheet_to_json(targetWorksheet, { header: 1, defval: "" }) as any[][];
    
    for (let r = 0; r < Math.min(rawData.length, 20); r++) {
      const row = rawData[r].map(v => String(v || '').toLowerCase().trim());
      const hasCod = row.some(c => c.includes('cod') || c.includes('material') || c.includes('item'));
      const hasDesc = row.some(c => c.includes('desc') || c.includes('item') || c.includes('produto'));
      if (hasCod && hasDesc) {
        headerRowIdx = r;
        break;
      }
    }

    let saldoColIdx = -1;
    let fallbackSaldoIdx = -1;
    if (headerRowIdx >= 0) {
      const headerRowCells = rawData[headerRowIdx] || [];
      for (let c = 0; c < headerRowCells.length; c++) {
        const cellVal = String(headerRowCells[c] || '').toLowerCase().trim()
          .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-z0-9]/g, '_')
          .replace(/_+/g, '_')
          .replace(/^_+|_+$/g, '');
        
        if (cellVal === 'saldo_atual_fisico' || cellVal === 'saldo' || cellVal === 'estoque' || 
            cellVal === 'qtd' || cellVal === 'quantidade' || cellVal === 'saldo_atual' || 
            cellVal === 'estoque_atual' || cellVal.includes('fisico') || cellVal === 'saldo_fisico') {
          saldoColIdx = c;
          break;
        }
        if (cellVal.includes('saldo') || cellVal.includes('estoque') || cellVal.includes('qtd')) {
          fallbackSaldoIdx = c;
        }
      }
      if (saldoColIdx === -1 && fallbackSaldoIdx !== -1) {
        saldoColIdx = fallbackSaldoIdx;
      }
    }

    const sheetData = XLSX.utils.sheet_to_json(targetWorksheet, { 
      defval: "",
      range: headerRowIdx >= 0 ? headerRowIdx : 0
    }) as any[];
    
    // Normalização agressiva de cabeçalhos
    const normalizedData = sheetData.map(row => {
      const newRow: any = { _original: row };
      const keys = Object.keys(row);
      
      keys.forEach((key, index) => {
        // Remove acentos, caracteres especiais e espaços para facilitar o match
        const normKey = key.toLowerCase().trim()
          .normalize("NFD").replace(/[\u0300-\u036f]/g, "") 
          .replace(/[^a-z0-9]/g, '_') 
          .replace(/_+/g, '_') 
          .replace(/^_+|_+$/g, ''); 
        
        if (normKey) newRow[normKey] = row[key];
        // Mapeamento por posição (fallback se os nomes falharem)
        newRow[`col_${index}`] = row[key];
      });
      return newRow;
    });

    if (normalizedData.length > 0) {
      console.log("Colunas normalizadas identificadas:", Object.keys(normalizedData[0]).filter(k => !k.startsWith('_') && !k.startsWith('col_')));
    }

    // Helper para extrair numero de strings formatadas
    const parseNum = (v: any) => {
      if (typeof v === 'number') return v;
      if (v === null || v === undefined || v === "") return 0;
      if (typeof v === 'string') {
        const cleaned = v.replace(/[R$\s.]/g, '').replace(',', '.');
        const num = parseFloat(cleaned);
        return isNaN(num) ? 0 : num;
      }
      return parseFloat(v) || 0;
    };

    // Helper to parse month index and year from a key
    const parseMonthAndYear = (key: string): { monthIndex: number; year: number } | null => {
      if (!key) return null;
      let normKey = key.toLowerCase().trim()
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "");

      // 1. Check for Excel Serial Dates
      const num = Number(normKey);
      if (!isNaN(num) && num >= 44000 && num <= 49000 && Number.isInteger(num)) {
        const dateObj = new Date((num - 25569) * 86400 * 1000);
        if (!isNaN(dateObj.getTime())) {
          return { monthIndex: dateObj.getUTCMonth(), year: dateObj.getUTCFullYear() };
        }
      }

      // 2. Check for standard Date parsing if it looks like a full Date string
      if (normKey.includes(' gmt') || normKey.includes(' utc')) {
        const parsedDate = new Date(key);
        if (!isNaN(parsedDate.getTime())) {
          const year = parsedDate.getFullYear();
          if (year >= 2020 && year <= 2035) {
            return { monthIndex: parsedDate.getMonth(), year };
          }
        }
      }

      // 3. Try to parse purely numeric dates with separators (e.g. 01/25, 01/01/25, 2025-01-01)
      const cleanKey = normKey.replace(/[-.\s]/g, '/');
      const parts = cleanKey.split('/').filter(p => p.length > 0);
      const allNumeric = parts.length > 0 && parts.every(p => /^\d+$/.test(p));

      if (allNumeric) {
        if (parts.length === 3) {
          const p1 = parseInt(parts[0], 10);
          const p2 = parseInt(parts[1], 10);
          let p3 = parseInt(parts[2], 10);
          
          if (p1 >= 2020 && p1 <= 2035) {
            if (p2 >= 1 && p2 <= 12) {
              return { monthIndex: p2 - 1, year: p1 };
            }
          }
          
          if (p3 < 100) p3 += 2000;
          if (p3 >= 2020 && p3 <= 2035) {
            let month = -1;
            if (p1 > 12 && p2 >= 1 && p2 <= 12) {
              month = p2;
            } else if (p2 > 12 && p1 >= 1 && p1 <= 12) {
              month = p1;
            } else if (p1 >= 1 && p1 <= 12 && p2 >= 1 && p2 <= 12) {
              month = p2;
            }
            if (month >= 1 && month <= 12) {
              return { monthIndex: month - 1, year: p3 };
            }
          }
        } else if (parts.length === 2) {
          const p1 = parseInt(parts[0], 10);
          const p2 = parseInt(parts[1], 10);
          
          if (p1 >= 2020 && p1 <= 2035 && p2 >= 1 && p2 <= 12) {
            return { monthIndex: p2 - 1, year: p1 };
          }
          if (p2 >= 2020 && p2 <= 2035 && p1 >= 1 && p1 <= 12) {
            return { monthIndex: p1 - 1, year: p2 };
          }
          
          let yr1 = p1;
          let yr2 = p2;
          if (yr1 < 100) yr1 += 2000;
          if (yr2 < 100) yr2 += 2000;
          
          if (yr2 >= 2020 && yr2 <= 2035 && p1 >= 1 && p1 <= 12) {
            return { monthIndex: p1 - 1, year: yr2 };
          } else if (yr1 >= 2020 && yr1 <= 2035 && p2 >= 1 && p2 <= 12) {
            return { monthIndex: p2 - 1, year: yr1 };
          }
        }
      }

      // 4. Text-based month names detection
      const monthTerms = [
        { index: 11, names: ['dezembro', 'dez', 'december', 'dec', 'mes_12', 'm12'] },
        { index: 10, names: ['novembro', 'nov', 'november', 'mes_11', 'm11'] },
        { index: 9, names: ['outubro', 'out', 'october', 'oct', 'mes_10', 'm10'] },
        { index: 8, names: ['setembro', 'set', 'september', 'sep', 'mes_9', 'm9'] },
        { index: 7, names: ['agosto', 'ago', 'august', 'aug', 'mes_8', 'm8'] },
        { index: 6, names: ['julho', 'jul', 'july', 'jul', 'mes_7', 'm7'] },
        { index: 5, names: ['junho', 'jun', 'june', 'mes_6', 'm6'] },
        { index: 4, names: ['maio', 'mai', 'may', 'mes_5', 'm5'] },
        { index: 3, names: ['abril', 'abr', 'april', 'apr', 'mes_4', 'm4'] },
        { index: 2, names: ['marco', 'mar', 'march', 'mes_3', 'm3'] },
        { index: 1, names: ['fevereiro', 'fev', 'february', 'feb', 'mes_2', 'm2'] },
        { index: 0, names: ['janeiro', 'jan', 'january', 'mes_1', 'm1'] }
      ];

      let foundMonthIndex = -1;
      for (const term of monthTerms) {
        for (const name of term.names) {
          const hasExactWord = normKey === name || 
                               normKey.startsWith(name + '_') || 
                               normKey.startsWith(name + '/') || 
                               normKey.startsWith(name + ' ') || 
                               normKey.startsWith(name + '-') || 
                               normKey.endsWith('_' + name) || 
                               normKey.endsWith('/' + name) || 
                               normKey.endsWith('-' + name) || 
                               normKey.includes('_' + name + '_') || 
                               normKey.includes('/' + name + '/') ||
                               normKey.includes('-' + name + '-') ||
                               (normKey.includes(name) && !normKey.includes('media') && !normKey.includes('meta'));
          
          if (hasExactWord) {
            foundMonthIndex = term.index;
            break;
          }
        }
        if (foundMonthIndex !== -1) break;
      }

      if (foundMonthIndex === -1) return null;

      const matchYear4 = normKey.match(/(?:^|[^0-9])(201[8-9]|202[0-9]|203[0-5])(?:$|[^0-9])/);
      if (matchYear4) {
        return { monthIndex: foundMonthIndex, year: parseInt(matchYear4[1], 10) };
      }

      const matchYear2 = normKey.match(/(?:^|[^0-9])(1[8-9]|2[0-9]|3[0-5])(?:$|[^0-9])/);
      if (matchYear2) {
        return { monthIndex: foundMonthIndex, year: 2000 + parseInt(matchYear2[1], 10) };
      }

      return { monthIndex: foundMonthIndex, year: null as any };
    };

    const globalDetectedYearsSet = new Set<number>();
    if (normalizedData.length > 0) {
      Object.keys(normalizedData[0]).forEach(key => {
        const parsed = parseMonthAndYear(key);
        if (parsed && parsed.year !== null) {
          globalDetectedYearsSet.add(parsed.year);
        } else {
          const annualMatch = key.match(/(?:vendas?|movimento|sa[ií]das?|total|faturamento)?\s*[-_./\s]?\s*(201[8-9]|202[0-9]|203[0-5])(?:\s*\(?un\)?|\s*total)?$/i);
          if (annualMatch) {
            globalDetectedYearsSet.add(parseInt(annualMatch[1], 10));
          }
        }
      });
    }
    const availableYears = globalDetectedYearsSet.size > 0 
      ? Array.from(globalDetectedYearsSet).sort() 
      : [2025];

    const inventoryRecords = normalizedData.map((r, index) => {
       // Mapeamento extensivo de aliases + Fallback por posição
       const saldo = parseNum(r.saldo_atual_fisico || r.saldo || r.estoque || r.qtd || r.quantidade || r.saldo_atual || r.estoque_atual || r.col_2 || r.col_3);
       const media = parseNum(r.media || r.media_mensal || r.venda_media || r.saida_media || r.col_4 || r.col_5);
       const total_mov = parseNum(r.total_mov || r.movimento_12m || r.venda_12m || r.total_vendas || r.col_6);
       
       // Meses
       const meses = [
         parseNum(r.jan || r.janeiro || r.mes_1 || r.m1), 
         parseNum(r.fev || r.fevereiro || r.mes_2 || r.m2), 
         parseNum(r.mar || r.marco || r.mes_3 || r.m3), 
         parseNum(r.abr || r.abril || r.mes_4 || r.m4),
         parseNum(r.mai || r.maio || r.mes_5 || r.m5), 
         parseNum(r.jun || r.junho || r.mes_6 || r.m6), 
         parseNum(r.jul || r.julho || r.mes_7 || r.m7), 
         parseNum(r.ago || r.agosto || r.mes_8 || r.m8),
         parseNum(r.set || r.setembro || r.mes_9 || r.m9), 
         parseNum(r.out || r.outubro || r.mes_10 || r.m10), 
         parseNum(r.nov || r.novembro || r.mes_11 || r.m11), 
         parseNum(r.dez || r.dezembro || r.mes_12 || r.m12)
       ];

       // Meses by Year
       const mesesByYear: Record<number, number[]> = {};
       availableYears.forEach(yr => {
         mesesByYear[yr] = Array(12).fill(0);
       });

       Object.keys(r).forEach(key => {
         const parsed = parseMonthAndYear(key);
         if (parsed) {
           let yr = parsed.year;
           if (yr === null) {
             yr = availableYears[0] || 2025;
           }
           if (!mesesByYear[yr]) {
             mesesByYear[yr] = Array(12).fill(0);
           }
           mesesByYear[yr][parsed.monthIndex] = parseNum(r[key]);
         }
       });

       // Re-populate meses array with the sum across all years in mesesByYear
       for (let i = 0; i < 12; i++) {
         let sum = 0;
         Object.keys(mesesByYear).forEach(yrStr => {
           const yr = parseInt(yrStr, 10);
           sum += mesesByYear[yr][i] || 0;
         });
         meses[i] = sum;
       }

       // Fallback for default year if mesesByYear is still empty
       const defaultYear = availableYears[0] || 2025;
       if (!mesesByYear[defaultYear]) {
         mesesByYear[defaultYear] = [...meses];
       } else {
         const sumY = mesesByYear[defaultYear].reduce((a, b) => a + b, 0);
         if (sumY === 0) {
           mesesByYear[defaultYear] = [...meses];
         }
       }

       // Codigo e Descrição mais flexíveis
       const cod = String(r.n_do_item || r.n_item || r.cod || r.codigo || r.sku || r.ref || r.referencia || r.id || r.col_0 || '').trim();
       const desc = String(r.descricao_do_item || r.descricao || r.desc || r.descr || r.item || r.produto || r.nome || r.col_1 || 'N/I').trim();

       // Filtra linhas vazias ou de cabeçalho
       if ((!cod || cod === "0") && (desc === 'N/I' || desc === "" || desc.toLowerCase().includes('descricao'))) return null;

       const total_calc = total_mov || (meses.reduce((a, b) => a + b, 0)) || (media * 12);
       const media_calc = media || (total_calc / 12);
       const coverage = media_calc > 0 ? saldo / media_calc : (saldo > 0 ? 99 : 0);

       const statusText = String(r.criterio || r.status || r.situacao || '').toUpperCase();
       
       const normalizeCrit = (s: string, saldo: number, totalMov: number, coverage: number) => {
          if (totalMov === 0 && saldo === 0) return 'OK';
          if (totalMov === 0 && saldo > 0) return 'SEM_MOVIMENTO';
          if (saldo <= 0 && totalMov > 0) return 'URGENTE';
          if (saldo > totalMov && totalMov > 0) return 'ESTOQUE_ALTO';
          if (coverage <= 1.0) return 'COMPRAR_JA';
          if (coverage <= 2.0) return 'COMPRAR_BREVE';
          return 'OK';
       };

       const custo = parseNum(r.custo || r.vlr_custo || r.preco_custo || r.valor_custo);
       const preco = parseNum(r.preco || r.vlr_venda || r.tabela || r.valor_venda);
       const num_cat_fab = String(
         r.n_do_catalogo_do_fabricante ||
         r.num_cat_fab ||
         r.n_cat_fab ||
         r.num_cat ||
         r.n_cat ||
         r.cat_fab ||
         r.cat_fabricante ||
         r.catalogo ||
         r.num_catalogo ||
         r.catalogo_fabricante ||
         r.num_cat_fabricante ||
         r.num_catalogo_fabricante ||
         r.cod_fabricante ||
         r.ref_fabricante ||
         r.part_number ||
         r.partnumber ||
         r.p_n ||
         r.cod_fab ||
         r.codigo_fabricante ||
         r.referencia_fabricante ||
         r.n_catalogo ||
         r.col_7 ||
         ''
       ).trim();

       return {
         cod: cod || `S-${Math.random().toString(36).substr(2, 5)}`,
         num_cat_fab,
         desc,
         curva: String(r.curva_abc || r.curva || r.abc || r.classe || '').toUpperCase().slice(0, 1),
         filial: String(r.nome_da_filial || r.filial || r.unidade || r.loja || 'GERAL').toUpperCase(),
         grupo: String(r.grupo_de_itens || r.grupo_de_item || r.grupo || r.familia || r.categoria || 'OUTROS').toUpperCase(),
         fab: String(r.nome_do_fabricante || r.fabricante || r.marca || r.fornecedor || r.fab || 'N/I').toUpperCase(),
         un: String(r.un || r.unidade_medida || r.um || 'UN').toUpperCase(),
         saldo,
         media: media_calc,
         total_mov: total_calc,
         cobertura: parseNum(r.cobertura || coverage),
         meses_com_mov: meses.filter(m => m > 0).length,
         mov3: meses.slice(-3).reduce((a, b) => a + b, 0),
         custo,
         preco,
         valor_ruptura: ((saldo <= 0 && total_calc > 0) ? (media_calc * (preco || custo || 0)) : 0),
         capital_parado: ((saldo > total_calc && total_calc > 0) ? (saldo * custo) : 0),
         saldoTransferivel: Math.max(0, saldo - total_calc),
         sugestao: parseNum(r.sugestao || r.sugestao_compra || Math.max(0, (media_calc * 2) - saldo)),
         criterio: normalizeCrit(statusText, saldo, total_calc, coverage),
         meses,
         t1: meses.slice(0, 3).reduce((a, b) => a + b, 0),
         t2: meses.slice(3, 6).reduce((a, b) => a + b, 0),
         t3: meses.slice(6, 9).reduce((a, b) => a + b, 0),
         t4: meses.slice(9, 12).reduce((a, b) => a + b, 0),
         sheetName: usedSheet,
         sheetRowIdx: headerRowIdx + index + 2,
         mesesByYear,
         sheetColIdx: saldoColIdx
       };
    }).filter((r): r is any => r !== null); 

    console.log(`Processamento concluído. ${inventoryRecords.length} registros válidos encontrados.`);

    // --- ABC Classification Logic ---
    const sortedByMov = [...inventoryRecords].sort((a, b) => b.total_mov - a.total_mov);
    const globalTotalMov = sortedByMov.reduce((acc, rs) => acc + (rs.total_mov || 0), 0);
    let cumulativeMov = 0;

    sortedByMov.forEach(rs => {
      // Analyze ABC automatically as requested
      cumulativeMov += (rs.total_mov || 0);
      if (globalTotalMov > 0) {
        const pct = (cumulativeMov / globalTotalMov) * 100;
        // Classe A: 80% Top, B: 15% (80-95%), C: 5% (95-100%)
        if (pct <= 80) rs.curva = 'A';
        else if (pct <= 95) rs.curva = 'B';
        else rs.curva = 'C';
      } else {
        rs.curva = 'C';
      }
    });

    if (inventoryRecords.length === 0) {
      console.error("DEBUG - Cabeçalhos brutos da primeira linha:", Object.keys(bestData[0] || {}));
      console.error("Nenhum registro válido foi encontrado. Verifique se os nomes das colunas na planilha são mapeáveis (ex: Codigo, Produto, Saldo, etc).");
      return null;
    }

    const filiais = [...new Set(inventoryRecords.map(r => r.filial))].sort();
    const groups = [...new Set(inventoryRecords.map(r => r.grupo))].sort();
    const fabs = [...new Set(inventoryRecords.map(r => r.fab))].sort();

    const result: DashboardData = {
      mode: 'missing_items',
      filename: 'Google Drive Spreadsheet',
      rowCount: inventoryRecords.length,
      filiais,
      groups,
      fabs,
      availableYears,
      inventoryRecords
    };

    // Cache successfully parsed data in resilient storage (IndexedDB)
    try {
      await setItemSafe(CACHE_KEY, result);
    } catch (e) {
      console.warn("Storage IndexedDB aviso:", e);
    }

    return result;
  } catch (error) {
    console.error("Erro carregarPlanilha:", error);
    // Try to return from cache if error occurs
    try {
      const cached = await getItemSafe<DashboardData>(CACHE_KEY);
      if (cached) return cached;
    } catch (e) {
      console.warn("Erro ao ler cache IndexedDB:", e);
    }
    return null;
  }
}

const branchIdCache = new Map<string, string>();
const getBranchId = (name: string) => {
  if (!name) return 'GERAL';
  const cached = branchIdCache.get(name);
  if (cached !== undefined) return cached;
  const id = cleanFilialName(name).toUpperCase();
  branchIdCache.set(name, id);
  return id;
};

type Screen = 'selection' | 'upload' | 'processing' | 'dashboard' | 'error';

function fmtBRLSimple(v: number) {
  if (v >= 1000000) return `${(v / 1000000).toFixed(1)}M`;
  if (v >= 1000) return `${(v / 1000).toFixed(0)}k`;
  return v.toString();
}

/** 
 * Utility to remove accents and special characters for fuzzy/robust search 
 */
function normalizeString(str: string): string {
  if (!str) return '';
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

function InventoryDashboardView({ 
  data, 
  filteredData,
  filters,
  setFilters,
  selectedFiliais,
  onToggleFilial,
  onClearFilials,
  theme,
  onExportExcel,
  onExportPDF,
  onPrint,
  activeModule,
  setActiveModule,
  viewType: propViewType,
  setViewType: propSetViewType,
  setData,
  filterAno = ''
}: { 
  data: DashboardData, 
  filteredData: any,
  filters: { filial: string, group: string, fab: string, criterio: string, search: string, abc: string },
  setFilters: { 
    setFilial: (v: string) => void, 
    setGroup: (v: string) => void, 
    setFab: (v: string) => void,
    setCriterio: (v: string) => void, 
    setSearch: (v: string) => void,
    setAbc: (v: string) => void
  },
  selectedFiliais: string[],
  onToggleFilial: (f: string) => void,
  onClearFilials: () => void,
  theme: 'light' | 'dark',
  onExportExcel: (items: any[], type: string) => void,
  onExportPDF: (items: any[], type: string) => void,
  onPrint: () => void,
  activeModule?: Module,
  setActiveModule?: (m: Module) => void,
  viewType?: 'grid' | 'table',
  setViewType?: (vt: 'grid' | 'table') => void,
  setData?: React.Dispatch<React.SetStateAction<DashboardData | null>>,
  filterAno?: string
}) {
  const [page, setPage] = useState(0);
  const [selectedItem, setSelectedItem] = useState<any | null>(null);
  const [desiredQtys, setDesiredQtys] = useState<Record<string, number>>({});
  const toast = useToast();

  const { loginWithGoogle, googleAccessToken } = useAuth();
  const [updateSheets, setUpdateSheets] = useState(true);

  const getColumnLetter = (colIndex: number): string => {
    let temp = colIndex;
    let letter = '';
    while (temp >= 0) {
      letter = String.fromCharCode((temp % 26) + 65) + letter;
      temp = Math.floor(temp / 26) - 1;
    }
    return letter;
  };

  const [pageSize, setPageSize] = useState<number | 'all'>(80);

  const transferableMap = filteredData?.transferableMap || filteredData?.inventory?.transferableMap || {};

  const getTransferFiliais = useCallback((r: any) => {
    const isSaida = r.transferDirection === 'SAIDA';
    const originRaw = isSaida ? r.filial : r.transferIdealFilial;
    const destRaw = isSaida ? r.transferIdealFilial : r.filial;

    const originName = cleanFilialName(originRaw || '');
    const destName = cleanFilialName(destRaw || '');
    
    const originSaldo = isSaida ? r.saldo : r.saldoDestino;
    const destSaldo = isSaida ? r.saldoDestino : r.saldo;

    return { originRaw, destRaw, originName, destName, originSaldo, destSaldo };
  }, []);
  
  // Reset page only when individual filter values actually change
  useEffect(() => {
    setPage(0);
  }, [filters.filial, filters.group, filters.fab, filters.criterio, filters.search, filters.abc]);

  if (!filteredData) {
    return (
      <div className="flex flex-col items-center justify-center p-20 text-center bg-brand-card/30 border border-brand-border/20 rounded-[3rem] backdrop-blur-3xl premium-glass premium-shadow">
        <div className="w-24 h-24 bg-brand-yellow/10 rounded-[2rem] flex items-center justify-center mb-8 glow-orange">
          <AlertCircle className="w-12 h-12 text-brand-yellow animate-pulse" />
        </div>
        <h3 className="text-3xl font-black mb-4 tracking-tighter text-brand-text-primary">DADOS INEXISTENTES</h3>
        <p className="text-brand-text-secondary max-w-sm mb-10 font-medium leading-relaxed opacity-80">
          A planilha carregada não possui a estrutura necessária para este modo de visualização. Verifique os títulos das colunas ou altere o tipo de dashboard.
        </p>
        <button 
          onClick={() => window.location.reload()}
          className="px-10 py-4 bg-brand-blue text-white rounded-2xl font-black tracking-widest hover:scale-105 active:scale-95 transition-all shadow-2xl shadow-brand-blue/20 flex items-center gap-3 group"
        >
          <RefreshCcw className="w-5 h-5 group-hover:rotate-180 transition-transform duration-700" /> RECARREGAR SISTEMA
        </button>
      </div>
    );
  }
  
  const { metrics } = filteredData;
  const {
    totalSaldo,
    totalMov,
    totalValorRuptura,
    totalCapitalExcesso,
    totalSemGiroValue,
    totalTransferableVolume,
    totalItemsCount,
    stockoutHighABC,
    uniqueItems,
    uniqueGroups,
    itemsInStockoutCount,
    excessCount,
    semGiroCount,
    filialAgg,
    totalSugestaoSemestre,
    avgCoverage,
    criticalFiliaisCount,
    transferableCount,
    lowMovCount
  } = metrics;

  const [viewMode, setViewModeInternal] = useState<'standard' | 'predictive' | 'purchases' | 'transfers'>('standard');

  const setViewMode = (mode: 'standard' | 'predictive' | 'purchases' | 'transfers') => {
    setViewModeInternal(mode);
    if (setActiveModule) {
      if (mode === 'standard') setActiveModule('dashboard');
      else if (mode === 'predictive') setActiveModule('predictive');
      else if (mode === 'transfers') setActiveModule('transfers');
      else if (mode === 'purchases') setActiveModule('purchases');
    }
  };

  useEffect(() => {
    if (activeModule === 'dashboard') {
      setViewModeInternal('standard');
    } else if (activeModule === 'predictive') {
      setViewModeInternal('predictive');
    } else if (activeModule === 'transfers') {
      setViewModeInternal('transfers');
    } else if (activeModule === 'purchases') {
      setViewModeInternal('purchases');
    }
  }, [activeModule]);

  // filteredData.filtered is already sorted via PT_COLLATOR (and search score when searching)
  const predictions = useMemo(() => {
    const base = filteredData?.filtered || [];
    if (viewMode === 'predictive') {
      return base.filter((r: any) =>
        (['RUPTURA', 'REPOSIÇÃO'].includes(r.statusSignal) || (r.suggestedPurchase > 0 && r.statusSignal === 'SAUDÁVEL')) && r.total_mov > 0
      );
    }
    return base;
  }, [filteredData?.filtered, viewMode]);

  // Predictive Logic
  const currentMonthIdx = filteredData.currentMonthIdx || 0;
  
  const [localViewType, setLocalViewType] = useState<'grid' | 'table'>('table');
  const viewType = propViewType !== undefined ? propViewType : localViewType;
  const setViewType = propSetViewType !== undefined ? propSetViewType : setLocalViewType;
  const [cartItems, setCartItems] = useState<Record<string, { item: any, qty: number, sourceFilial?: string, reason?: string }>>(() => loadCartDraft());
  const [orderHistory, setOrderHistory] = useState<OrderHistoryEntry[]>(() => loadOrderHistory());
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [purchaseViewMode, setPurchaseViewMode] = useState<'by_branch' | 'consolidated'>('by_branch');
  const [quickFilter, setQuickFilter] = useState<'ALL' | 'SP_MG_SURPLUS' | 'CURVA_A_RUPTURA' | 'SEM_GIRO_SALDO' | 'SUGESTAO_POS' | 'NO_CARRINHO'>('ALL');
  const [sortConfig, setSortConfig] = useState<{
    key: 'default' | 'cod' | 'desc' | 'filial' | 'saldo' | 'total_mov' | 'media' | 'curva' | 'suggestedPurchase' | 'transferBalance' | 'recommendedTransferQty' | 'totalProjected';
    dir: 'asc' | 'desc';
  }>({ key: 'default', dir: 'desc' });
  const [transferModalItem, setTransferModalItem] = useState<{ item: any, qty?: number } | null>(null);
  const [transferSelection, setTransferSelection] = useState<{ item: any, qty: number, donorOptions: DonorBranchOption[] } | null>(null);
  const [showPurchaseSweepModal, setShowPurchaseSweepModal] = useState(false);
  const [separationModal, setSeparationModal] = useState<{ isOpen: boolean, destBranch: string, email: string, phone: string } | null>(null);
  const [selectedSources, setSelectedSources] = useState<string[]>([]);
  const [isSendingEmail, setIsSendingEmail] = useState(false);

  // Auto-save do rascunho do carrinho em localStorage
  useEffect(() => {
    saveCartDraft(cartItems);
  }, [cartItems]);

  // Mapa O(1) de SKUs no carrinho (necessário para quickFilter e tabela)
  const cartItemKeySet = useMemo(() => {
    const set = new Set<string>();
    (Object.values(cartItems) as { item: any; qty: number; sourceFilial?: string; reason?: string }[]).forEach((entry) => {
      if (entry?.item) {
        set.add(`${entry.item.cod}-${entry.item.filial}`);
      }
    });
    return set;
  }, [cartItems]);

  const isItemInCart = useCallback((cod: string, filial: string) => {
    return cartItemKeySet.has(`${cod}-${filial}`);
  }, [cartItemKeySet]);

  // Mapa de pedidos/transferências recentes (7 dias) para alerta anti-duplicidade
  const recentOrderedSkuMap = useMemo(() => buildRecentOrderedSkuMap(orderHistory, 7), [orderHistory]);

  const recordOrderHistory = useCallback(
    (type: 'Compra' | 'Transferencia', channel: 'Excel' | 'PDF' | 'WhatsApp' | 'Email', items: any[], targetLabel?: string) => {
      if (!items || items.length === 0) return;
      const entry = buildOrderHistoryEntry({ type, channel, items, targetLabel });
      setOrderHistory((prev) => {
        const next = [entry, ...prev].slice(0, 60);
        saveOrderHistory(next);
        return next;
      });
    },
    []
  );

  const handleDeleteHistoryEntry = useCallback(
    (id: string) => {
      setOrderHistory((prev) => {
        const next = prev.filter((e) => e.id !== id);
        saveOrderHistory(next);
        return next;
      });
      toast.info('Registro removido do histórico.');
    },
    [toast]
  );

  const handleClearOrderHistory = useCallback(() => {
    toast.confirm({
      title: 'Limpar Histórico',
      message: 'Deseja apagar todo o histórico de pedidos e transferências registrados neste navegador?',
      confirmLabel: 'Limpar Tudo',
      cancelLabel: 'Cancelar',
      isDestructive: true,
      onConfirm: () => {
        setOrderHistory([]);
        saveOrderHistory([]);
        toast.info('Histórico limpo com sucesso.');
      },
    });
  }, [toast]);

  const handleRestoreHistoryToCart = useCallback(
    (entry: OrderHistoryEntry) => {
      const invByCod = getInventoryByCodMap(data?.inventoryRecords || []);
      setCartItems((prev) => {
        const next = { ...prev };
        entry.items.forEach((snap) => {
          const skuRecords = invByCod.get(snap.cod) || [];
          const matched = skuRecords.find(
            (ir: any) => ir.filial === snap.filial || getBranchId(ir.filial) === getBranchId(snap.filial)
          );
          const itemObj = matched || {
            cod: snap.cod,
            desc: snap.desc,
            un: snap.un || 'UN',
            filial: snap.filial,
            fab: snap.fab || 'NÃO INFORMADO',
            num_cat_fab: snap.num_cat_fab || '',
            saldo: snap.saldo ?? 0,
            suggestedPurchase: snap.suggestedPurchase ?? snap.qty,
            custo: snap.unitCost,
            total_mov: 0,
          };
          const myFilial = itemObj.filial.split(' - ')[0];
          if (entry.type === 'Transferencia' && snap.sourceFilial) {
            const srcCode = snap.sourceFilial.split(' - ')[0].trim();
            const key = `${itemObj.cod}-${itemObj.filial}-${srcCode}`;
            next[key] = {
              item: itemObj,
              qty: snap.qty,
              sourceFilial: snap.sourceFilial,
              reason: snap.originReason || 'Restaurado do Histórico',
            };
          } else {
            const key = `${itemObj.cod}-${itemObj.filial}`;
            next[key] = {
              item: itemObj,
              qty: snap.qty,
              sourceFilial: myFilial,
              reason: snap.originReason || 'Restaurado do Histórico',
            };
          }
        });
        return next;
      });
      setShowHistoryModal(false);
      setViewMode(entry.type === 'Compra' ? 'purchases' : 'transfers');
      toast.success(
        `${entry.items.length} ${entry.items.length === 1 ? 'item restaurado' : 'itens restaurados'} para ${entry.type === 'Compra' ? 'Compras' : 'Transferências'}.`
      );
    },
    [data?.inventoryRecords, toast]
  );

  // Contagens dos chips de filtro rápido em uma única passagem O(N)
  const quickFilterCounts = useMemo(() => {
    let spMgSurplus = 0;
    let curvaARuptura = 0;
    let semGiroSaldo = 0;
    let sugestaoPos = 0;
    let noCarrinho = 0;

    for (let i = 0; i < predictions.length; i++) {
      const r: any = predictions[i];
      const myFilialCode = r.filial ? r.filial.split(' - ')[0] : '';
      const donors = transferableMap[r.cod];
      if (donors && donors.some((opt: any) => opt.saldo > 0 && opt.filial !== myFilialCode && isSameRegion(opt.filial, r.filial))) {
        spMgSurplus++;
      }
      if (r.curva === 'A' && (r.statusSignal === 'RUPTURA' || r.saldo <= 0)) {
        curvaARuptura++;
      }
      if (r.total_mov === 0 && r.saldo > 0) {
        semGiroSaldo++;
      }
      if ((r.suggestedPurchase || 0) > 0) {
        sugestaoPos++;
      }
      if (cartItemKeySet.has(`${r.cod}-${r.filial}`)) {
        noCarrinho++;
      }
    }

    return {
      ALL: predictions.length,
      SP_MG_SURPLUS: spMgSurplus,
      CURVA_A_RUPTURA: curvaARuptura,
      SEM_GIRO_SALDO: semGiroSaldo,
      SUGESTAO_POS: sugestaoPos,
      NO_CARRINHO: noCarrinho,
    };
  }, [predictions, transferableMap, cartItemKeySet]);

  // Aplica filtro rápido + ordenação por coluna sobre predictions (zero-copy quando padrão)
  const processedPredictions = useMemo(() => {
    let list = predictions;
    if (quickFilter !== 'ALL') {
      list = predictions.filter((r: any) => {
        if (quickFilter === 'SP_MG_SURPLUS') {
          const myFilialCode = r.filial ? r.filial.split(' - ')[0] : '';
          const donors = transferableMap[r.cod];
          return Boolean(donors && donors.some((opt: any) => opt.saldo > 0 && opt.filial !== myFilialCode && isSameRegion(opt.filial, r.filial)));
        }
        if (quickFilter === 'CURVA_A_RUPTURA') {
          return r.curva === 'A' && (r.statusSignal === 'RUPTURA' || r.saldo <= 0);
        }
        if (quickFilter === 'SEM_GIRO_SALDO') {
          return r.total_mov === 0 && r.saldo > 0;
        }
        if (quickFilter === 'SUGESTAO_POS') {
          return (r.suggestedPurchase || 0) > 0;
        }
        if (quickFilter === 'NO_CARRINHO') {
          return cartItemKeySet.has(`${r.cod}-${r.filial}`);
        }
        return true;
      });
    }

    if (sortConfig.key === 'default') return list;

    const dir = sortConfig.dir === 'asc' ? 1 : -1;
    const sorted = [...list];
    sorted.sort((a: any, b: any) => {
      switch (sortConfig.key) {
        case 'cod':
          return PT_COLLATOR.compare(String(a.cod || ''), String(b.cod || '')) * dir;
        case 'desc':
          return PT_COLLATOR.compare(String(a.desc || ''), String(b.desc || '')) * dir;
        case 'filial':
          return PT_COLLATOR.compare(cleanFilialName(a.filial || ''), cleanFilialName(b.filial || '')) * dir;
        case 'curva':
          return PT_COLLATOR.compare(String(a.curva || 'Z'), String(b.curva || 'Z')) * dir;
        case 'saldo':
          return ((a.saldo || 0) - (b.saldo || 0)) * dir;
        case 'total_mov':
          return ((a.total_mov || 0) - (b.total_mov || 0)) * dir;
        case 'media':
          return (((a.total_mov || 0) / 12) - ((b.total_mov || 0) / 12)) * dir;
        case 'suggestedPurchase':
          return ((a.suggestedPurchase || 0) - (b.suggestedPurchase || 0)) * dir;
        case 'transferBalance':
          return ((a.transferBalance || 0) - (b.transferBalance || 0)) * dir;
        case 'recommendedTransferQty':
          return ((a.recommendedTransferQty || 0) - (b.recommendedTransferQty || 0)) * dir;
        case 'totalProjected':
          return ((a.totalProjected || 0) - (b.totalProjected || 0)) * dir;
        default:
          return 0;
      }
    });
    return sorted;
  }, [predictions, quickFilter, sortConfig, transferableMap, cartItemKeySet]);

  useEffect(() => {
    setPage(0);
  }, [quickFilter, sortConfig.key, sortConfig.dir]);

  const toggleSort = useCallback(
    (key: 'cod' | 'desc' | 'filial' | 'saldo' | 'total_mov' | 'media' | 'curva' | 'suggestedPurchase' | 'transferBalance' | 'recommendedTransferQty' | 'totalProjected') => {
      setSortConfig((prev) => {
        if (prev.key !== key) {
          const defaultDir = key === 'cod' || key === 'desc' || key === 'filial' || key === 'curva' ? 'asc' : 'desc';
          return { key, dir: defaultDir };
        }
        if (prev.dir === 'desc') return { key, dir: 'asc' };
        return { key: 'default', dir: 'desc' };
      });
    },
    []
  );

  const renderSortIcon = (key: string) => {
    if (sortConfig.key !== key) return <ArrowUpDown className="w-3 h-3 opacity-35 inline-block ml-1 shrink-0" />;
    return sortConfig.dir === 'asc'
      ? <ArrowUp className="w-3 h-3 text-brand-blue inline-block ml-1 shrink-0" />
      : <ArrowDown className="w-3 h-3 text-brand-blue inline-block ml-1 shrink-0" />;
  };

  // Reserva virtual do saldo na sessão (abate transferências pendentes no carrinho em tempo real)
  const reservedBySourceMap = useMemo(() => computeReservedBySourceMap(cartItems), [cartItems]);

  // Formats WhatsApp message nicely for the destination manager
  const getWhatsAppMessage = (destBranch: string, items: any[]) => {
    let text = `*📦 Solicitação de Separação para Transferência*\n`;
    text += `*Destino:* _${destBranch}_\n\n`;
    text += `*Itens a Serem Separados:*\n`;
    
    items.forEach((it: any, idx: number) => {
      text += `*${idx + 1}.* ${it.desc}\n`;
      text += `   • *Código:* \`${it.cod}\`\n`;
      text += `   • *Qtd:* *${it.qty}* ${it.un || 'UN'}\n`;
      text += `   • *Origem:* ${it.source}\n`;
      text += `   • *Motivo:* ${it.reason}\n\n`;
    });
    
    text += `_Disparado pelo Cortex Inteligência Logística_`;
    return text;
  };

  const handleConfirmAndSend = async (method: 'email' | 'whatsapp' | 'pdf' | 'excel') => {
    if (!separationModal) return;
    const { destBranch, email, phone } = separationModal;
    
    if (method === 'email' && (!email || !email.includes('@'))) {
      toast.warning('Por favor, informe um e-mail válido.');
      return;
    }

    setIsSendingEmail(true);

    let token = googleAccessToken;
    if (updateSheets) {
      if (!token) {
        const confirmConnect = await new Promise<boolean>((resolve) => {
          toast.confirm({
            title: 'Conectar ao Google Sheets',
            message: 'Você escolheu atualizar a planilha do Google Sheets automaticamente. Deseja fazer login com sua conta Google agora?',
            confirmLabel: 'Conectar Google',
            cancelLabel: 'Enviar sem Sheets',
            onConfirm: () => resolve(true),
            onCancel: () => resolve(false),
          });
        });
        if (confirmConnect) {
          try {
            token = await loginWithGoogle();
          } catch (loginErr: any) {
            toast.warning(`Falha no login com o Google: ${loginErr.message || loginErr}. Prosseguindo sem atualização automática no Sheets.`);
          }
        }
      }
    }

    // Get all items in this group
    const itemsInGroup = groupedTransfers[destBranch] || [];
    
    const itemsPayload = itemsInGroup.map(r => ({
      cod: r.cod,
      desc: r.desc,
      qty: r.desiredQty,
      un: r.un,
      source: r.sourceFilial,
      reason: r.originReason || r.statusSignal || 'Reposição'
    }));

    let emailSentSuccessfully = false;
    let emailMessage = '';

    if (method === 'email') {
      const emailContent = {
        destination: destBranch,
        email: email,
        items: itemsPayload
      };

      try {
        const res = await fetch('/api/send-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(emailContent)
        });
        
        const resData = await res.json();
        if (!res.ok) {
          throw new Error(resData.error || 'Erro do servidor ao enviar e-mail');
        }
        emailSentSuccessfully = true;
        emailMessage = resData.message || `Solicitação de separação enviada com sucesso para ${email}!`;
      } catch (error: any) {
        console.error('Error sending email:', error);
        toast.error(`Erro ao enviar e-mail: ${error.message || error}. Você pode enviar instantaneamente via WhatsApp.`);
        setIsSendingEmail(false);
        return;
      }
    } else if (method === 'pdf') {
      try {
        onExportPDF(itemsInGroup, 'Transferencia');
      } catch (err: any) {
        console.error("Erro ao gerar PDF:", err);
      }
    } else if (method === 'excel') {
      try {
        onExportExcel(itemsInGroup, 'Transferencia');
      } catch (err: any) {
        console.error("Erro ao gerar Excel:", err);
      }
    }

    // Se "updateSheets" estiver ativo, persistimos as alterações na planilha no Google Sheets via API de forma não-bloqueante
    let sheetsSuccessStr = "";
    if (updateSheets && token && data && data.inventoryRecords) {
      try {
        const batchUpdates: any[] = [];
        
        data.inventoryRecords.forEach((img: any) => {
          let newSaldo = img.saldo;
          let changed = false;
          
          itemsInGroup.forEach(r => {
            if (img.cod === r.cod) {
              const myFilialCode = img.filial.split(' - ')[0].trim();
              const cleanSourceCode = r.sourceFilial?.split(' - ')[0].trim();
              const cleanDestCode = r.filial?.split(' - ')[0].trim();
              
              const matchesSource = myFilialCode === cleanSourceCode;
              const matchesDest = myFilialCode === cleanDestCode;
              
              if (matchesSource) {
                newSaldo = Math.max(0, newSaldo - (r.desiredQty || 0));
                changed = true;
              } else if (matchesDest) {
                newSaldo = newSaldo + (r.desiredQty || 0);
                changed = true;
              }
            }
          });
          
          if (changed && img.sheetName && img.sheetRowIdx && img.sheetColIdx !== -1) {
            const rangeStr = `'${img.sheetName}'!${getColumnLetter(img.sheetColIdx)}${img.sheetRowIdx}`;
            batchUpdates.push({
              range: rangeStr,
              values: [[newSaldo]]
            });
          }
        });

        if (batchUpdates.length > 0) {
          console.log("Enviando atualizações para o Google Sheets:", batchUpdates);
          const sheetsRes = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${GOOGLE_DRIVE_FILE_ID}/values:batchUpdate`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${token}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              valueInputOption: 'USER_ENTERED',
              data: batchUpdates
            })
          });

          if (!sheetsRes.ok) {
            const errBody = await sheetsRes.text();
            console.error("Erro Google Sheets API:", errBody);
            sheetsSuccessStr = " (Nota: Ocorreu um erro ao atualizar a planilha no Google Sheets automaticamente. Por favor, verifique suas permissões.)";
          } else {
            sheetsSuccessStr = " E a planilha do Google Sheets foi atualizada automaticamente com as novas quantidades!";
            console.log("Sucesso ao atualizar planilha no Sheets API!");
          }
        }
      } catch (sheetsErr: any) {
        console.error("Erro ao tentar atualizar Google Sheets:", sheetsErr);
        sheetsSuccessStr = " (Nota: Ocorreu um erro ao conectar com o Google Sheets API para atualizar as quantidades.)";
      }
    }

    // Update inventory records stock levels (Movimentação física de estoque na planilha/dashboard)
    if (setData) {
      setData(prevData => {
        if (!prevData || !prevData.inventoryRecords) return prevData;
        const updatedRecords = prevData.inventoryRecords.map((img: any) => {
          let newSaldo = img.saldo;
          let changed = false;
          
          itemsInGroup.forEach(r => {
            if (img.cod === r.cod) {
              const myFilialCode = img.filial.split(' - ')[0].trim();
              const cleanSourceCode = r.sourceFilial?.split(' - ')[0].trim();
              const cleanDestCode = r.filial?.split(' - ')[0].trim();
              
              const matchesSource = myFilialCode === cleanSourceCode;
              const matchesDest = myFilialCode === cleanDestCode;
              
              if (matchesSource) {
                newSaldo = Math.max(0, newSaldo - (r.desiredQty || 0));
                changed = true;
              } else if (matchesDest) {
                newSaldo = newSaldo + (r.desiredQty || 0);
                changed = true;
              }
            }
          });
          
          if (changed) {
            return {
              ...img,
              saldo: newSaldo
            };
          }
          return img;
        });
        
        return {
          ...prevData,
          inventoryRecords: updatedRecords
        };
      });
    }

    // Remove individual items from cartItems (limpar a lista de transferência)
    setCartItems(prev => {
      const next = { ...prev };
      itemsInGroup.forEach(r => {
        if (r.cartKey && next[r.cartKey]) {
          delete next[r.cartKey];
        } else {
          const key1 = `${r.cod}-${r.filial}`;
          delete next[key1];
          Object.keys(next).forEach(k => {
            if (k.startsWith(`${key1}-`) && !k.includes("AUTO-PURCHASE")) {
              delete next[k];
            }
          });
        }
      });
      return next;
    });

    // Registrar no histórico de transferências
    const methodLabel: 'Excel' | 'PDF' | 'WhatsApp' | 'Email' =
      method === 'email' ? 'Email' : method === 'whatsapp' ? 'WhatsApp' : method === 'pdf' ? 'PDF' : 'Excel';
    recordOrderHistory('Transferencia', methodLabel, itemsInGroup, destBranch);

    if (method === 'whatsapp') {
      const waText = getWhatsAppMessage(destBranch, itemsPayload);
      const cleanPhone = phone ? phone.replace(/\D/g, '') : '';
      const waUrl = cleanPhone 
        ? `https://api.whatsapp.com/send?phone=${cleanPhone}&text=${encodeURIComponent(waText)}`
        : `https://api.whatsapp.com/send?text=${encodeURIComponent(waText)}`;
      
      window.open(waUrl, '_blank');
      
      toast.success(`Estoques atualizados! WhatsApp preparado com ${itemsPayload.length} itens para ${destBranch}.${sheetsSuccessStr}`);
    } else if (method === 'pdf') {
      toast.success(`Lista de separação para ${destBranch} gerada em PDF e registrada no histórico!${sheetsSuccessStr}`);
    } else if (method === 'excel') {
      toast.success(`Lista de separação para ${destBranch} gerada em Excel e registrada no histórico!${sheetsSuccessStr}`);
    } else {
      toast.success((emailMessage || `Solicitação enviada para ${destBranch} (${email}) e registrada no histórico!`) + sheetsSuccessStr);
    }

    setSeparationModal(null);
    setIsSendingEmail(false);
  };

  useEffect(() => {
    if (transferSelection) {
      setSelectedSources([]);
    }
  }, [transferSelection]);

  const allBranches = useMemo(() => {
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
  }, [data?.inventoryRecords]);

  const transferToNucleus = (item: any, qty: number, destFilialCode: string) => {
    if (!destFilialCode) return;
    const sourceFilialCode = item.filial ? item.filial.split(' - ')[0].trim() : '';
    if (sourceFilialCode === destFilialCode) {
      toast.warning("O núcleo de destino não pode ser igual ao núcleo de origem.");
      return;
    }

    // Encontrar o registro de inventário para a filial de destino via índice O(1)
    const skuRecords = getInventoryByCodMap(data?.inventoryRecords || []).get(item.cod) || [];
    const destRecord = skuRecords.find(
      (ir: any) => ir.filial.split(' - ')[0].trim() === destFilialCode
    ) || {
      ...item,
      filial: `${destFilialCode} - NÚCLEO`,
      saldo: 0,
      total_mov: 0
    };

    const transferQty = qty > 0 ? qty : (item.saldo > 0 ? item.saldo : 1);
    const cartKey = `${item.cod}-${destRecord.filial}`;

    setCartItems(prev => ({
      ...prev,
      [cartKey]: {
        item: destRecord,
        qty: transferQty,
        sourceFilial: item.filial,
        reason: item.total_mov === 0 ? 'Redistribuição - Item Sem Movimentação' : 'Redistribuição de Estoque'
      }
    }));
  };

  const handleDecisionModalConfirm = (action: DecisionTransferAction) => {
    if (!transferSelection) return;
    const item = transferSelection.item;
    const myFilial = item.filial.split(' - ')[0];
    const baseReason = item.statusSignal === 'RUPTURA' ? 'Ruptura' : item.saldo <= 0 ? 'Estoque zerado' : 'Reposição Estratégica';

    setCartItems(prev => {
      const next = { ...prev };
      // Limpa entradas anteriores deste mesmo item+filial para evitar duplicidade ao re-otimizar
      const baseKey = `${item.cod}-${item.filial}`;
      delete next[baseKey];
      Object.keys(next).forEach(k => {
        if (k.startsWith(`${baseKey}-`)) {
          delete next[k];
        }
      });

      if (action.mode === 'purchase_all') {
        next[baseKey] = {
          item,
          qty: action.remainingPurchaseQty,
          sourceFilial: myFilial,
          reason: baseReason,
        };
      } else {
        action.allocations.forEach((alloc) => {
          if (alloc.qty > 0) {
            const srcCode = alloc.sourceFilial.split(' - ')[0].trim();
            const cartKey = `${baseKey}-${srcCode}`;
            next[cartKey] = {
              item,
              qty: alloc.qty,
              sourceFilial: alloc.sourceFilial,
              reason: alloc.isSemGiro
                ? 'Transferência - Sem Giro na Origem'
                : 'Otimização Pré-Compra (Rede)',
            };
          }
        });

        if (action.mode === 'optimize' && action.remainingPurchaseQty > 0) {
          next[`${baseKey}-AUTO-PURCHASE`] = {
            item,
            qty: action.remainingPurchaseQty,
            sourceFilial: myFilial,
            reason: 'Transferência insuficiente (Compra residual)',
          };
        }
      }

      return next;
    });

    setTransferSelection(null);
  };

  const addToCart = (item: any, qty: number, sourceFilial?: string, forcePurchase: boolean = false, autoSplit: boolean = false) => {
    const safeQty = Math.max(1, Math.round(qty || 1));
    const key = `${item.cod}-${item.filial}`;
    const myFilial = item.filial.split(' - ')[0];
    const reason = item.statusSignal === 'RUPTURA' ? 'Ruptura' : item.saldo <= 0 ? 'Estoque zerado' : 'Reposição Estratégica';

    if (forcePurchase) {
      sourceFilial = myFilial;
    }

    // Lógica para divisão automática entre transferência e compra respeitando SP/MG + reserva virtual + proteção da doadora
    if (autoSplit && !sourceFilial) {
      const donorOptions = getDonorOptionsForItem(
        item,
        data?.inventoryRecords || [],
        reservedBySourceMap,
        filterAno,
        true
      );
      let plan = buildOptimalSplitPlan(item, safeQty, donorOptions, {
        sameRegionOnly: true,
        respectDonorSafety: true,
      });
      if (plan.totalTransferQty === 0) {
        plan = buildOptimalSplitPlan(item, safeQty, donorOptions, {
          sameRegionOnly: false,
          respectDonorSafety: true,
        });
      }

      const newItems: Record<string, any> = {};
      plan.allocations.forEach((alloc) => {
        const srcCode = alloc.donor.filial.split(' - ')[0].trim();
        const cartKey = `${item.cod}-${item.filial}-${srcCode}`;
        newItems[cartKey] = {
          item,
          qty: alloc.qty,
          sourceFilial: alloc.donor.filial,
          reason: alloc.donor.isSemGiro
            ? 'Transferência - Sem Giro na Origem'
            : 'Redistribuição de Estoque',
        };
      });

      if (plan.remainingPurchaseQty > 0) {
        newItems[`${item.cod}-${item.filial}-AUTO-PURCHASE`] = {
          item,
          qty: plan.remainingPurchaseQty,
          sourceFilial: myFilial,
          reason: plan.totalTransferQty > 0 ? 'Transferência insuficiente (Compra residual)' : reason,
        };
      }

      setCartItems(prev => ({ ...prev, ...newItems }));
      setTransferSelection(null);
      return;
    }
    
    // Antes de adicionar compra, verifica se há estoque disponível na rede (descontando reserva virtual)
    if (!sourceFilial) {
      const donorOptions = getDonorOptionsForItem(
        item,
        data?.inventoryRecords || [],
        reservedBySourceMap,
        filterAno,
        true
      );

      if (donorOptions.length > 0) {
        setTransferSelection({ item, qty: safeQty, donorOptions });
        return;
      }
    }

    // Split logic usando saldo líquido da sessão se origem foi escolhida explicitamente
    const donorMatch = sourceFilial && getBranchId(sourceFilial) !== getBranchId(item.filial)
      ? getDonorOptionsForItem(item, data?.inventoryRecords || [], reservedBySourceMap, filterAno, false)
          .find((d) => getBranchId(d.filial) === getBranchId(sourceFilial) || d.filialCode === sourceFilial)
      : null;

    const availableToTransfer = donorMatch ? donorMatch.netSaldo : 0;
    
    if (donorMatch && safeQty > availableToTransfer && availableToTransfer > 0) {
      const transferQty = availableToTransfer;
      const purchaseQty = safeQty - availableToTransfer;

      setCartItems(prev => ({
        ...prev,
        [key]: {
          item,
          qty: transferQty,
          sourceFilial: donorMatch.filial,
          reason: donorMatch.isSemGiro ? 'Transferência Parcial - Sem Giro' : 'Redistribuição Parcial',
        },
        [`${key}-AUTO-PURCHASE`]: {
          item,
          qty: purchaseQty,
          sourceFilial: myFilial,
          reason: 'Transferência insuficiente (Compra residual)',
        }
      }));
    } else {
      setCartItems(prev => ({
        ...prev,
        [key]: {
          item,
          qty: safeQty,
          sourceFilial: donorMatch ? donorMatch.filial : sourceFilial,
          reason: donorMatch
            ? (donorMatch.isSemGiro ? 'Transferência - Sem Giro na Origem' : 'Redistribuição de Estoque')
            : (sourceFilial && getBranchId(sourceFilial) !== getBranchId(item.filial) ? 'Redistribuição de Estoque' : reason)
        }
      }));
    }
    
    setTransferSelection(null);
  };

  const removeFromCart = (key: string) => {
    setCartItems(prev => {
      const newCart = { ...prev };
      delete newCart[key];
      Object.keys(newCart).forEach(k => {
        if (k.startsWith(`${key}-`)) {
          delete newCart[k];
        }
      });
      return newCart;
    });
  };

  const updateCartQty = (key: string, newQty: number) => {
    const val = Math.max(1, newQty || 1);
    setCartItems(prev => {
      if (!prev[key]) return prev;
      return {
        ...prev,
        [key]: {
          ...prev[key],
          qty: val
        }
      };
    });
  };

  const clearCartByMode = () => {
    const isTransferMode = viewMode === 'transfers';
    toast.confirm({
      title: isTransferMode ? 'Limpar Lista de Transferências' : 'Limpar Lista de Compras',
      message: isTransferMode
        ? 'Deseja remover todos os itens da fila de transferências?'
        : 'Deseja remover todos os itens da fila de compras?',
      confirmLabel: 'Limpar Lista',
      cancelLabel: 'Cancelar',
      isDestructive: true,
      onConfirm: () => {
        setCartItems(prev => {
          const newCart = { ...prev };
          Object.entries(newCart).forEach(([key, value]: [string, any]) => {
            if (!value || !value.item) return;
            const itemBranch = getBranchId(value.item.filial || '');
            const sourceBranch = value.sourceFilial ? getBranchId(value.sourceFilial) : itemBranch;
            const isTransferItem = sourceBranch !== itemBranch;
            
            if (isTransferMode && isTransferItem) {
              delete newCart[key];
            } else if (!isTransferMode && !isTransferItem) {
              delete newCart[key];
            }
          });
          return newCart;
        });
        toast.info(isTransferMode ? 'Lista de transferências limpa.' : 'Lista de compras limpa.');
      },
    });
  };

  const processAllTransfers = () => {
    const newCart = { ...cartItems };
    const runningReserved = { ...computeReservedBySourceMap(newCart) };
    let transferCount = 0;
    let purchaseCount = 0;
    
    predictions.filter((p: any) => p.transferDirection !== 'NENHUMA').forEach((r: any) => {
      const desiredQty = desiredQtys[`${r.cod}-${r.filial}`] ?? r.recommendedTransferQty;
      if (desiredQty <= 0) return;

      const myFilialCode = r.filial.split(' - ')[0];
      
      if (r.transferDirection === 'SAIDA') {
        const srcKey = getReservationKey(r.cod, r.filial);
        const netAvail = Math.max(0, Number(r.saldo || 0) - (runningReserved[srcKey] || 0));
        const safeQty = Math.min(desiredQty, netAvail);
        if (safeQty <= 0) return;

        const destRecord = data.inventoryRecords.find((ir: any) => ir.cod === r.cod && ir.filial.startsWith(r.transferIdealFilial)) || r;
        const cartKey = `${r.cod}-${destRecord.filial}-${myFilialCode}`;
        if (!newCart[cartKey]) {
          newCart[cartKey] = { 
            item: destRecord, 
            qty: safeQty, 
            sourceFilial: r.filial,
            reason: r.total_mov === 0 ? 'Transferência - Sem Giro na Origem' : 'Redistribuição de Estoque'
          };
          runningReserved[srcKey] = (runningReserved[srcKey] || 0) + safeQty;
          transferCount++;
        }
      } else {
        // ENTRADA: Prioriza mesma região (SP x MG), depois Sem Giro, respeitando reserva virtual incremental
        const donors = getDonorOptionsForItem(r, data.inventoryRecords || [], runningReserved, filterAno, true);
        let plan = buildOptimalSplitPlan(r, desiredQty, donors, { sameRegionOnly: true, respectDonorSafety: true });
        if (plan.totalTransferQty === 0) {
          plan = buildOptimalSplitPlan(r, desiredQty, donors, { sameRegionOnly: false, respectDonorSafety: true });
        }

        plan.allocations.forEach((alloc) => {
          const srcCode = alloc.donor.filial.split(' - ')[0].trim();
          const cartKey = `${r.cod}-${r.filial}-${srcCode}`;
          if (!newCart[cartKey]) {
            newCart[cartKey] = {
              item: r,
              qty: alloc.qty,
              sourceFilial: alloc.donor.filial,
              reason: alloc.donor.isSemGiro ? 'Transferência - Sem Giro na Origem' : 'Redistribuição de Estoque'
            };
            const rKey = getReservationKey(r.cod, alloc.donor.filial);
            runningReserved[rKey] = (runningReserved[rKey] || 0) + alloc.qty;
            transferCount++;
          }
        });

        if (plan.remainingPurchaseQty > 0) {
          const purchaseKey = `${r.cod}-${r.filial}-AUTO-PURCHASE`;
          if (!newCart[purchaseKey]) {
            newCart[purchaseKey] = {
              item: r,
              qty: plan.remainingPurchaseQty,
              sourceFilial: myFilialCode,
              reason: plan.totalTransferQty > 0 ? 'Transferência insuficiente (Compra residual)' : 'Reposição Estratégica'
            };
            purchaseCount++;
          }
        }
      }
    });

    setCartItems(newCart);
    toast.success(`Processamento concluído: ${transferCount} transferências e ${purchaseCount} compras automáticas geradas (prioridade SP × MG e reserva virtual aplicados).`);
  };

  const { purchaseItems, transferItems } = useMemo(() => {
    const itemsInCart = Object.entries(cartItems) as [string, { item: any, qty: number, sourceFilial?: string, reason?: string }][];

    const pItems = itemsInCart.filter(([key, value]) => {
      if (!value || !value.item) return false;
      const myFilial = getBranchId(value.item.filial);
      const srcFilial = value.sourceFilial ? getBranchId(value.sourceFilial) : myFilial;
      return srcFilial === myFilial;
    }).map(([key, value]) => ({ 
      ...value.item, 
      desiredQty: value.qty, 
      originReason: value.reason,
      cartKey: key 
    })).sort((a: any, b: any) => PT_COLLATOR.compare(a.desc || '', b.desc || ''));

    const invByCod = getInventoryByCodMap(data?.inventoryRecords || []);

    const tItems = itemsInCart.filter(([, value]) => {
      if (!value || !value.item) return false;
      const myFilial = getBranchId(value.item.filial);
      const srcFilial = value.sourceFilial ? getBranchId(value.sourceFilial) : myFilial;
      return srcFilial !== myFilial;
    }).map(([key, value]) => {
      const destFilialId = getBranchId(value.item.filial);
      const chosenSource = value.sourceFilial || '?';
      const srcFilialId = getBranchId(chosenSource);
      const chosenSourceClean = cleanFilialName(chosenSource);
      const destFilialClean = cleanFilialName(value.item.filial);
      const skuRecords = invByCod.get(value.item.cod) || [];

      const srcRecord = skuRecords.find(
        (ir: any) => getBranchId(ir.filial) === srcFilialId || cleanFilialName(ir.filial) === chosenSourceClean
      );

      const destRecord = skuRecords.find(
        (ir: any) => getBranchId(ir.filial) === destFilialId || cleanFilialName(ir.filial) === destFilialClean
      );

      const realSourceSaldo = value.item.sourceSaldo ?? srcRecord?.saldo ?? 0;
      const realDestSaldo = destRecord?.saldo ?? value.item.saldo ?? 0;
      const isSourceSemGiro = srcRecord ? Number(srcRecord.total_mov || 0) === 0 : Boolean(value.reason?.toLowerCase().includes('sem giro'));
      const sourceRegion = getBranchRegion(chosenSource);
      const destRegion = getBranchRegion(value.item.filial);
      const unitCost = getUnitCost(value.item) || getUnitCost(srcRecord);

      return { 
        ...value.item, 
        saldo: realDestSaldo,
        sourceFilial: chosenSource,
        sourceSaldo: realSourceSaldo,
        isSourceSemGiro,
        sourceRegion,
        destRegion,
        sameRegionTransfer: isSameRegion(chosenSource, value.item.filial),
        estimatedSavings: value.qty * unitCost,
        desiredQty: value.qty,
        originReason: value.reason,
        cartKey: key
      };
    }).sort((a: any, b: any) => PT_COLLATOR.compare(a.desc || '', b.desc || ''));
    
    return { purchaseItems: pItems, transferItems: tItems };
  }, [cartItems, transferableMap, data?.inventoryRecords]);

  // Economia gerada e indicadores financeiros do carrinho (Transferência vs Compra)
  const cartEconomics = useMemo(() => {
    const transferUnits = transferItems.reduce((acc, t: any) => acc + Number(t.desiredQty || 0), 0);
    const transferSavings = transferItems.reduce((acc, t: any) => acc + Number(t.estimatedSavings || 0), 0);
    const semGiroUnits = transferItems.reduce((acc, t: any) => acc + (t.isSourceSemGiro ? Number(t.desiredQty || 0) : 0), 0);
    const semGiroSavings = transferItems.reduce((acc, t: any) => acc + (t.isSourceSemGiro ? Number(t.estimatedSavings || 0) : 0), 0);
    const purchaseUnits = purchaseItems.reduce((acc, p: any) => acc + Number(p.desiredQty || 0), 0);
    const purchaseCost = purchaseItems.reduce((acc, p: any) => acc + Number(p.desiredQty || 0) * getUnitCost(p), 0);

    return {
      transferUnits,
      transferSavings,
      semGiroUnits,
      semGiroSavings,
      purchaseUnits,
      purchaseCost,
    };
  }, [transferItems, purchaseItems]);

  // Varredura automática pré-fechamento executada apenas na aba Compras ou modal de varredura
  const shouldComputeSweep = (viewMode === 'purchases' || showPurchaseSweepModal) && purchaseItems.length > 0;
  const purchaseSweepSameRegion = useMemo(
    () => shouldComputeSweep
      ? analyzePurchaseCartSweep(purchaseItems, data?.inventoryRecords || [], cartItems, filterAno, false)
      : EMPTY_SWEEP_SUMMARY,
    [shouldComputeSweep, purchaseItems, data?.inventoryRecords, cartItems, filterAno]
  );

  const purchaseSweepAllRegions = useMemo(
    () => shouldComputeSweep
      ? analyzePurchaseCartSweep(purchaseItems, data?.inventoryRecords || [], cartItems, filterAno, true)
      : EMPTY_SWEEP_SUMMARY,
    [shouldComputeSweep, purchaseItems, data?.inventoryRecords, cartItems, filterAno]
  );

  const handleApplyPurchaseSweep = (selectedCandidates: PurchaseSweepCandidate[]) => {
    if (selectedCandidates.length === 0) return;

    setCartItems((prev) => {
      const next = { ...prev };
      selectedCandidates.forEach((cand) => {
        const item = cand.purchaseItem;
        const myFilial = item.filial.split(' - ')[0];
        // Remove a entrada de compra original
        delete next[cand.cartKey];

        // Adiciona as transferências otimizadas
        cand.plan.allocations.forEach((alloc) => {
          const srcCode = alloc.donor.filial.split(' - ')[0].trim();
          const tKey = `${item.cod}-${item.filial}-${srcCode}`;
          const existingQty = next[tKey]?.qty || 0;
          next[tKey] = {
            item,
            qty: existingQty + alloc.qty,
            sourceFilial: alloc.donor.filial,
            reason: alloc.donor.isSemGiro
              ? 'Transferência - Sem Giro na Origem'
              : 'Convertido da Varredura Pré-Compra',
          };
        });

        // Se restar diferença, mantém apenas a compra residual
        if (cand.plan.remainingPurchaseQty > 0) {
          next[`${item.cod}-${item.filial}-AUTO-PURCHASE`] = {
            item,
            qty: cand.plan.remainingPurchaseQty,
            sourceFilial: myFilial,
            reason: 'Transferência insuficiente (Compra residual)',
          };
        }
      });
      return next;
    });
  };

  // Group transfer items by destination filial
  const groupedTransfers = useMemo(() => {
    const groups: Record<string, any[]> = {};
    transferItems.forEach(item => {
      const dest = item.filial.split(' - ')[0];
      if (!groups[dest]) groups[dest] = [];
      groups[dest].push(item);
    });
    Object.keys(groups).forEach(k => {
      groups[k].sort((a: any, b: any) => PT_COLLATOR.compare(a.desc || '', b.desc || ''));
    });
    return groups;
  }, [transferItems]);

  const groupedPurchases = useMemo(() => {
    const groups: Record<string, Record<string, any[]>> = {};
    purchaseItems.forEach(item => {
      const vendor = item.fab || 'NÃO INFORMADO';
      const branch = item.filial ? item.filial.split(' - ')[0] : 'GERAL';
      if (!groups[vendor]) groups[vendor] = {};
      if (!groups[vendor][branch]) groups[vendor][branch] = [];
      groups[vendor][branch].push(item);
    });
    Object.keys(groups).forEach(vendor => {
      Object.keys(groups[vendor]).forEach(branch => {
        groups[vendor][branch].sort((a: any, b: any) =>
          PT_COLLATOR.compare(a.desc || '', b.desc || '')
        );
      });
    });
    return groups;
  }, [purchaseItems]);

  // Resumo consolidado por fornecedor (unifica o mesmo SKU entre múltiplas filiais)
  const consolidatedPurchasesByVendor = useMemo(() => {
    const vendorMap = new Map<
      string,
      {
        vendor: string;
        totalUnits: number;
        totalCost: number;
        uniqueSkus: number;
        multiBranchCount: number;
        items: Array<{
          cod: string;
          desc: string;
          un: string;
          num_cat_fab: string;
          totalQty: number;
          totalEstimatedCost: number;
          isMultiBranch: boolean;
          branches: Array<{ branch: string; qty: number; saldo: number; cartKey: string }>;
        }>;
      }
    >();

    purchaseItems.forEach((item: any) => {
      const vendor = item.fab || 'NÃO INFORMADO';
      const branch = cleanFilialName(item.filial || 'GERAL').toUpperCase();
      const qty = Number(item.desiredQty || 1);
      const unitCost = getUnitCost(item);

      if (!vendorMap.has(vendor)) {
        vendorMap.set(vendor, {
          vendor,
          totalUnits: 0,
          totalCost: 0,
          uniqueSkus: 0,
          multiBranchCount: 0,
          items: [],
        });
      }
      const vGroup = vendorMap.get(vendor)!;
      vGroup.totalUnits += qty;
      vGroup.totalCost += qty * unitCost;

      let existing = vGroup.items.find((x) => x.cod === item.cod);
      if (!existing) {
        existing = {
          cod: item.cod,
          desc: item.desc,
          un: item.un || 'UN',
          num_cat_fab: item.num_cat_fab || '',
          totalQty: 0,
          totalEstimatedCost: 0,
          isMultiBranch: false,
          branches: [],
        };
        vGroup.items.push(existing);
      }

      existing.totalQty += qty;
      existing.totalEstimatedCost += qty * unitCost;
      const existingBranch = existing.branches.find((b) => b.branch === branch);
      if (existingBranch) {
        existingBranch.qty += qty;
      } else {
        existing.branches.push({
          branch,
          qty,
          saldo: Number(item.saldo || 0),
          cartKey: item.cartKey || `${item.cod}-${item.filial}`,
        });
      }
    });

    const result = Array.from(vendorMap.values()).map((v) => {
      v.items.forEach((it) => {
        it.isMultiBranch = it.branches.length > 1;
        it.branches.sort((a, b) => b.qty - a.qty);
      });
      v.items.sort((a, b) => Number(b.isMultiBranch) - Number(a.isMultiBranch) || PT_COLLATOR.compare(a.desc || '', b.desc || ''));
      v.uniqueSkus = v.items.length;
      v.multiBranchCount = v.items.filter((it) => it.isMultiBranch).length;
      return v;
    });

    result.sort((a, b) => b.totalCost - a.totalCost || b.totalUnits - a.totalUnits);
    return result;
  }, [purchaseItems]);

  const effectiveSlice = useMemo(() => {
    if (pageSize === 'all') return processedPredictions;
    return processedPredictions.slice(page * pageSize, (page + 1) * pageSize);
  }, [processedPredictions, page, pageSize]);

  const effectiveTotalPages = pageSize === 'all' ? 1 : Math.max(1, Math.ceil(processedPredictions.length / pageSize));
  const actionFilteredData = effectiveSlice;

  const virtualScroll = useVirtualScroll({
    count: actionFilteredData.length,
    rowHeight: 52,
    overscan: 8
  });

  const predictiveVirtualScroll = useVirtualScroll({
    count: processedPredictions.length,
    rowHeight: 52,
    overscan: 8
  });

  useEffect(() => {
    virtualScroll.scrollToTop();
  }, [page, pageSize, quickFilter, sortConfig.key, sortConfig.dir, filters.search, filters.filial, filters.group, filters.fab, filters.criterio, filters.abc]);

  useEffect(() => {
    predictiveVirtualScroll.scrollToTop();
  }, [quickFilter, sortConfig.key, sortConfig.dir, filters.search, filters.filial, filters.group, filters.fab, filters.criterio, filters.abc]);

  return (
    <React.Fragment>
      <AnimatePresence>
        {transferSelection && (
          <PurchaseTransferDecisionModal
            item={transferSelection.item}
            requestedQty={transferSelection.qty}
            donorOptions={transferSelection.donorOptions}
            onClose={() => setTransferSelection(null)}
            onConfirm={handleDecisionModalConfirm}
          />
        )}
        {showPurchaseSweepModal && (
          <PurchaseSweepModal
            purchaseItems={purchaseItems}
            inventoryRecords={data?.inventoryRecords || []}
            cartItems={cartItems}
            filterAno={filterAno}
            onClose={() => setShowPurchaseSweepModal(false)}
            onApplySweep={handleApplyPurchaseSweep}
          />
        )}
        {showHistoryModal && (
          <OrderHistoryModal
            entries={orderHistory}
            onClose={() => setShowHistoryModal(false)}
            onExportExcel={(items, type) => {
              onExportExcel(items, type);
              toast.success('Arquivo Excel reexportado do histórico!');
            }}
            onExportPDF={(items, type) => {
              onExportPDF(items, type);
              toast.success('Arquivo PDF reexportado do histórico!');
            }}
            onRestoreToCart={handleRestoreHistoryToCart}
            onDeleteEntry={handleDeleteHistoryEntry}
            onClearAll={handleClearOrderHistory}
          />
        )}
      </AnimatePresence>

      <div className="space-y-10">
        {/* Interactive Criteria Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-9 gap-3">
            {[
              { id: '', label: 'Panorama', count: filteredData.counts.ALL, color: 'brand-blue', icon: LayoutDashboard },
              { id: 'COMPRA', label: 'Compra', count: filteredData.counts.COMPRA, color: 'brand-red', icon: ShoppingCart },
              { id: 'TRANSFERENCIA', label: 'Transferir', count: filteredData.counts.TRANSFERENCIA, color: 'brand-green', icon: ArrowRightLeft },
              { id: 'URGENTE', label: 'Ruptura', count: filteredData.counts.URGENTE, color: 'brand-red', icon: AlertCircle },
              { id: 'COMPRAR_JA', label: 'Crítico', count: filteredData.counts.COMPRAR_JA, color: 'brand-orange', icon: RefreshCcw },
              { id: 'COMPRAR_BREVE', label: 'Atenção', count: filteredData.counts.COMPRAR_BREVE, color: 'brand-blue', icon: FilePlus },
              { id: 'OK', label: 'Saudável', count: filteredData.counts.OK, color: 'brand-green', icon: CheckCircle2 },
              { id: 'ESTOQUE_ALTO', label: 'Excesso', count: filteredData.counts.ESTOQUE_ALTO, color: 'brand-purple', icon: Package },
              { id: 'SEM_MOVIMENTO', label: 'Sem Movimento', count: filteredData.counts.SEM_MOVIMENTO, color: 'brand-text-secondary', icon: EyeOff },
            ].map((card, idx) => {
              const isActive = filters.criterio === card.id;
              const Icon = card.icon as any;
              const colorClass = 
                card.color === 'brand-blue' ? 'text-brand-blue' :
                card.color === 'brand-red' ? 'text-brand-red' :
                card.color === 'brand-green' ? 'text-brand-green' :
                card.color === 'brand-orange' ? 'text-brand-orange' :
                card.color === 'brand-purple' ? 'text-brand-purple' :
                card.color === 'brand-text-secondary' ? 'text-brand-text-secondary' : 'text-brand-text-primary';
              
              return (
                <button
                  key={card.id || 'all'}
                  onClick={() => setFilters.setCriterio(isActive ? '' : card.id)}
                  className={`p-4 rounded-xl border-2 transition-colors transition-shadow flex flex-col justify-between min-h-[110px] relative overflow-hidden group shadow-soft ${
                    isActive 
                    ? 'bg-brand-card border-brand-blue/60 shadow-xl ring-4 ring-brand-blue/5 z-20' 
                    : 'bg-brand-card dark:bg-brand-card/60 border-brand-border dark:border-white/5 hover:border-brand-blue/40 hover:bg-brand-hover hover:shadow-md'
                  }`}
                >
                  <div className="flex items-center justify-between w-full relative z-10">
                    <Icon className={`w-4 h-4 ${colorClass}`} />
                    {isActive && <div className="w-1.5 h-1.5 rounded-full bg-brand-blue" />}
                  </div>
                  
                  <div className="mt-3 relative z-10 text-left">
                    <div className={`text-3xl font-black tracking-tighter leading-tight mb-0.5 ${colorClass}`}>
                      {card.count.toLocaleString()}
                    </div>
                    <div className={`text-[11px] font-black uppercase tracking-[0.1em] opacity-80 ${colorClass}`}>
                      {card.label}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        
        {/* Performance por Unidade - Fixed in all tabs */}
        <div className="bg-brand-container/20 border-y border-brand-border/5 py-6 premium-shadow relative">
            <div className="max-w-7xl mx-auto px-4 mb-4 flex items-center justify-between gap-6 relative z-20">
              <div>
                <h3 className="text-[9px] font-black uppercase tracking-[0.4em] text-brand-text-secondary mb-0.5 font-mono flex items-center gap-2">
                  <div className="w-4 h-0.5 bg-brand-purple rounded-full" />
                  Performance por Unidade
                </h3>
              </div>
            </div>
            
            <div className="w-full px-6 pb-12">
              <div className="flex flex-wrap gap-2.5 justify-center max-w-full mx-auto">
              {data.filiais.map((f: string, idx: number) => {
                const isSelected = selectedFiliais.includes(f);
                const active = selectedFiliais.length === 0 || isSelected;
                
                return (
                  <div 
                    key={f} 
                    onClick={() => onToggleFilial(f)}
                    className={`px-6 py-4 rounded-xl border-2 transition-colors transition-transform duration-150 hover:-translate-y-0.5 active:scale-[0.98] cursor-pointer group flex items-center justify-center min-w-[140px] max-w-[200px] flex-1 min-h-[70px] relative overflow-hidden shadow-soft ${
                      isSelected 
                      ? 'bg-brand-purple shadow-[0_12px_24px_rgba(168,85,247,0.35)] border-brand-purple ring-2 ring-white/10' 
                      : 'bg-brand-card dark:bg-[#162033] border-brand-border dark:border-white/10 hover:border-brand-purple/50 hover:bg-brand-hover hover:shadow-md'
                    } ${!active ? 'opacity-30 grayscale' : 'opacity-100'}`}
                  >
                    <div className="relative z-10 text-center">
                      <div className={`text-[12px] font-black tracking-tighter uppercase line-clamp-1 transition-colors ${isSelected ? 'text-white' : 'text-brand-text-primary dark:text-brand-text-secondary dark:group-hover:text-white'}`}>
                        {cleanFilialName(f).toUpperCase()}
                      </div>
                    </div>

                    {isSelected && (
                      <div 
                        className="absolute inset-0 bg-gradient-to-tr from-white/20 via-transparent to-transparent pointer-events-none" 
                      />
                    )}
                  </div>
                );
              })}
              </div>
            </div>
          </div>



        {/* Predictive Control Bar */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-brand-container border border-brand-border p-3 rounded-[1.5rem] premium-shadow">
          <div className="flex items-center gap-4 w-full md:w-auto">
            <div className="flex p-1 bg-brand-card dark:bg-black/50 rounded-xl border border-brand-border dark:border-white/5 transition-colors w-full md:w-auto overflow-x-auto custom-scrollbar flex-nowrap gap-1 shadow-inner">
              <button 
                onClick={() => setViewMode('standard')}
                className={`flex items-center gap-2 px-5 py-2 rounded-lg text-[10px] font-black uppercase tracking-[0.2em] transition-colors shrink-0 ${
                  viewMode === 'standard' 
                    ? 'bg-brand-blue text-white shadow-md shadow-brand-blue/25 z-10' 
                    : 'text-brand-text-secondary hover:text-brand-text-primary hover:bg-brand-hover dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/5'
                }`}
              >
                <LayoutDashboard className="w-3.5 h-3.5" />
                Operacional
              </button>
              <button 
                onClick={() => setViewMode('predictive')}
                className={`flex items-center gap-2 px-5 py-2 rounded-lg text-[10px] font-black uppercase tracking-[0.2em] transition-colors shrink-0 ${
                  viewMode === 'predictive' 
                    ? 'bg-brand-purple text-white shadow-md shadow-brand-purple/25 z-10' 
                    : 'text-brand-text-secondary hover:text-brand-text-primary hover:bg-brand-hover dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/5'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                Inteligência Preditiva
              </button>
              <button 
                onClick={() => setViewMode('purchases')}
                className={`flex items-center gap-2 px-5 py-2 rounded-lg text-[10px] font-black uppercase tracking-[0.2em] transition-colors relative shrink-0 ${
                  viewMode === 'purchases' 
                    ? 'bg-brand-red text-white shadow-md shadow-brand-red/25 z-10' 
                    : 'text-brand-text-secondary hover:text-brand-text-primary hover:bg-brand-hover dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/5'
                }`}
              >
                <ShoppingCart className="w-3.5 h-3.5" />
                Compras
                {purchaseItems.length > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-brand-red text-[8px] font-black text-white ring-2 ring-brand-card dark:ring-zinc-950">
                    {purchaseItems.length}
                  </span>
                )}
              </button>
              <button 
                onClick={() => setViewMode('transfers')}
                className={`flex items-center gap-2 px-5 py-2 rounded-lg text-[10px] font-black uppercase tracking-[0.2em] transition-colors relative shrink-0 ${
                  viewMode === 'transfers' 
                    ? 'bg-brand-green text-white shadow-md shadow-brand-green/25 z-10' 
                    : 'text-brand-text-secondary hover:text-brand-text-primary hover:bg-brand-hover dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/5'
                }`}
              >
                <RefreshCcw className="w-3.5 h-3.5" />
                Transferências
                {transferItems.length > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-brand-red text-[8px] font-black text-white ring-2 ring-brand-card dark:ring-zinc-950">
                    {transferItems.length}
                  </span>
                )}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowHistoryModal(true)}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-card dark:bg-black/50 hover:bg-brand-blue/10 border border-brand-border dark:border-white/10 text-[10px] font-black uppercase tracking-widest text-brand-text-secondary hover:text-brand-blue transition-all cursor-pointer"
              title="Ver histórico de pedidos e transferências"
            >
              <History className="w-3.5 h-3.5" />
              Histórico
              {orderHistory.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-md bg-brand-blue/15 text-brand-blue font-mono text-[9px]">
                  {orderHistory.length}
                </span>
              )}
            </button>
          </div>
        </div>

      <div className="bg-brand-container border border-brand-border rounded-[2.5rem] overflow-hidden shadow-xl relative">
        <div className="flex flex-col md:flex-row md:items-center justify-between px-8 py-6 gap-6 border-b border-brand-border bg-brand-container sticky top-0 z-[30]">
                <div className="flex flex-wrap items-center gap-4">
                  {viewMode === 'standard' && (
                    <div className="flex items-center gap-3.5 bg-brand-blue/5 dark:bg-brand-blue/10 border border-brand-blue/10 dark:border-brand-blue/20 px-4 py-2 rounded-xl">
                      <div className="h-2 w-2 rounded-full bg-brand-blue animate-pulse shadow-[0_0_10px_rgba(37,99,235,0.4)]" />
                      <span className="text-[10px] font-black font-mono text-brand-blue uppercase tracking-widest">
                        {filteredData.filtered.length.toLocaleString()} SKUs INDEXADOS
                      </span>
                    </div>
                  )}

                  {/* Active Filter Indicators */}
                  {(filters.filial || filters.group || filters.fab || filters.abc || filters.criterio) && (
                    <div className="flex items-center gap-2">
                      <div className="h-4 w-px bg-brand-border mx-1" />
                      <span className="text-[9px] font-black text-brand-text-secondary uppercase">Ativos:</span>
                      <div className="flex flex-wrap gap-1.5">
                        {filters.filial && <span className="px-2 py-0.5 bg-brand-blue/10 text-brand-blue text-[8px] font-black rounded-lg border border-brand-blue/20">Filial</span>}
                        {filters.group && <span className="px-2 py-0.5 bg-brand-blue/10 text-brand-blue text-[8px] font-black rounded-lg border border-brand-blue/20">Grupo</span>}
                        {filters.fab && <span className="px-2 py-0.5 bg-brand-blue/10 text-brand-blue text-[8px] font-black rounded-lg border border-brand-blue/20">Fabricante</span>}
                        {filters.abc && <span className="px-2 py-0.5 bg-brand-purple/10 text-brand-purple text-[8px] font-black rounded-lg border border-brand-purple/20">Curva {filters.abc}</span>}
                        {filters.criterio && <span className="px-2 py-0.5 bg-brand-yellow/10 text-brand-yellow text-[8px] font-black rounded-lg border border-brand-yellow/20">Status</span>}
                        
                        <button 
                          onClick={() => {
                            setFilters.setFilial('');
                            setFilters.setGroup('');
                            setFilters.setFab('');
                            setFilters.setAbc('');
                            setFilters.setCriterio('');
                          }}
                          className="ml-1 p-1 hover:bg-black/10 rounded-full transition-colors group"
                          title="Limpar filtros da lista"
                        >
                          <X className="w-3 h-3 text-brand-text-secondary opacity-50 group-hover:opacity-100" />
                        </button>
                      </div>
                    </div>
                  )}
                  


                  {(viewMode === 'standard' || viewMode === 'predictive') && (
                    <div className="flex items-center gap-1.5 p-1 bg-brand-card dark:bg-black/50 rounded-2xl border border-brand-border dark:border-white/5 shadow-inner w-full md:w-auto overflow-x-auto custom-scrollbar flex-nowrap">
                      {[
                        { id: '', label: 'Panorama Geral', icon: Layers, color: 'brand-blue' },
                        { id: 'COMPRA', label: 'Direcionados para Compra', icon: ShoppingCart, color: 'brand-red' },
                        { id: 'TRANSFERENCIA', label: 'Direcionados para Transferência', icon: ArrowRightLeft, color: 'brand-green' },
                      ].map((tab) => (
                        <button
                          key={tab.id}
                          onClick={() => setFilters.setCriterio(tab.id)}
                          className={`flex items-center gap-3 px-5 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-colors relative overflow-hidden group shrink-0 ${
                            filters.criterio === tab.id 
                            ? `${
                                tab.color === 'brand-blue' ? 'bg-brand-blue shadow-md shadow-brand-blue/25' :
                                tab.color === 'brand-red' ? 'bg-brand-red shadow-md shadow-brand-red/25' :
                                tab.color === 'brand-green' ? 'bg-brand-green shadow-md shadow-brand-green/25' : 'bg-brand-blue'
                              } text-white z-10` 
                            : 'text-brand-text-secondary hover:text-brand-text-primary hover:bg-brand-hover dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/5'
                          }`}
                        >
                          <tab.icon className="w-4 h-4" />
                          {tab.label}
                          {filters.criterio === tab.id && (
                            <div className="absolute inset-0 bg-white/10 pointer-events-none" />
                          )}
                        </button>
                      ))}
                    </div>
                  )}

                  {(viewMode === 'standard' || viewMode === 'predictive') && filters.criterio === '' && (
                    <>
                      <div className="h-6 w-px bg-brand-border mx-2" />
                      
                      <div className="flex bg-brand-card dark:bg-black/60 border border-brand-border dark:border-white/5 rounded-xl p-0.5 gap-0.5 shadow-inner">
                        <button
                          onClick={() => setViewMode('standard')}
                          className={`px-3 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-wider transition-all shrink-0 ${
                            viewMode === 'standard' 
                              ? 'bg-brand-blue text-white shadow-lg shadow-brand-blue/30 scale-[1.02] z-10' 
                              : 'text-brand-text-secondary hover:text-brand-text-primary hover:bg-brand-hover dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/5'
                          }`}
                        >
                          Padrão
                        </button>
                        <button
                          onClick={() => setViewMode('predictive')}
                          className={`px-3 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-wider transition-all shrink-0 ${
                            viewMode === 'predictive' 
                              ? 'bg-brand-purple text-white shadow-lg shadow-brand-purple/30 scale-[1.02] z-10' 
                              : 'text-brand-text-secondary hover:text-brand-text-primary hover:bg-brand-hover dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/5'
                          }`}
                        >
                          Preditivo
                        </button>
                      </div>
                    </>
                  )}
                </div>

                {selectedFiliais.length > 0 && (
                  <button 
                    onClick={onClearFilials}
                    className="flex items-center gap-2 text-brand-blue hover:text-brand-blue/80 transition-colors"
                  >
                    <X className="w-4 h-4" />
                    <span className="text-[10px] font-black uppercase tracking-widest">Limpar Filtros ({selectedFiliais.length})</span>
                  </button>
                )}
              </div>
            </div>

        {/* Barra de Chips de Filtro Rápido + Atalhos de Lote */}
        {(viewMode === 'standard' || viewMode === 'predictive') && predictions.length > 0 && (
          <div className="px-6 py-3.5 border-b border-brand-border/40 bg-brand-card/60 dark:bg-black/25 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'ALL' as const, label: 'Todos', count: quickFilterCounts.ALL, activeCls: 'bg-brand-blue text-white border-brand-blue shadow-sm' },
                { id: 'SP_MG_SURPLUS' as const, label: 'Sobra SP × MG', count: quickFilterCounts.SP_MG_SURPLUS, activeCls: 'bg-brand-green text-white border-brand-green shadow-sm' },
                { id: 'CURVA_A_RUPTURA' as const, label: 'Curva A Ruptura', count: quickFilterCounts.CURVA_A_RUPTURA, activeCls: 'bg-brand-red text-white border-brand-red shadow-sm' },
                { id: 'SEM_GIRO_SALDO' as const, label: 'Sem Giro c/ Saldo', count: quickFilterCounts.SEM_GIRO_SALDO, activeCls: 'bg-amber-600 text-white border-amber-600 shadow-sm' },
                { id: 'SUGESTAO_POS' as const, label: 'Sugestão > 0', count: quickFilterCounts.SUGESTAO_POS, activeCls: 'bg-brand-purple text-white border-brand-purple shadow-sm' },
                { id: 'NO_CARRINHO' as const, label: 'No Carrinho', count: quickFilterCounts.NO_CARRINHO, activeCls: 'bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900 border-slate-800 dark:border-slate-200 shadow-sm' },
              ].map((chip) => {
                const isActive = quickFilter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setQuickFilter(chip.id)}
                    className={`px-3 py-1.5 rounded-xl text-[9px] font-black uppercase tracking-wider border transition-all flex items-center gap-1.5 cursor-pointer ${
                      isActive
                        ? chip.activeCls
                        : 'bg-brand-bg/70 dark:bg-white/[0.04] text-brand-text-secondary border-brand-border/50 dark:border-white/10 hover:border-brand-blue/40 hover:text-brand-text-primary'
                    }`}
                  >
                    <span>{chip.label}</span>
                    <span className={`px-1.5 py-0.2 rounded-md font-mono text-[8px] ${isActive ? 'bg-white/20 text-current' : 'bg-black/5 dark:bg-white/10'}`}>
                      {chip.count.toLocaleString('pt-BR')}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              {sortConfig.key !== 'default' && (
                <button
                  type="button"
                  onClick={() => setSortConfig({ key: 'default', dir: 'desc' })}
                  className="px-2.5 py-1.5 rounded-xl text-[9px] font-black uppercase tracking-wider bg-brand-blue/10 text-brand-blue border border-brand-blue/25 hover:bg-brand-blue hover:text-white transition-all flex items-center gap-1 cursor-pointer"
                  title="Restaurar ordenação padrão"
                >
                  <X className="w-3 h-3" /> Ordem Padrão
                </button>
              )}
            </div>
          </div>
        )}

        {processedPredictions.length === 0 && (viewMode === 'standard' || viewMode === 'predictive') && (
          <div className="flex flex-col items-center justify-center py-32 px-10 text-center animate-in fade-in duration-700 bg-brand-card/20 rounded-[3rem] border border-brand-border/20">
            <div className="w-24 h-24 bg-brand-border/20 rounded-[2.5rem] flex items-center justify-center mb-8 border-2 border-brand-border/10">
              <Search className="w-10 h-10 text-brand-text-secondary opacity-30" />
            </div>
            <h3 className="text-2xl font-black text-brand-text-primary uppercase tracking-tighter mb-4">Item não localizado na planilha.</h3>
            <p className="text-brand-text-secondary max-w-sm font-medium opacity-60 leading-relaxed uppercase text-[10px] tracking-widest font-mono">
              Não encontramos nenhum registro que corresponda aos filtros atuais ou ao termo de pesquisa digitado.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 mt-8">
              {quickFilter !== 'ALL' && (
                <button
                  onClick={() => setQuickFilter('ALL')}
                  className="px-6 py-3 bg-brand-purple/10 text-brand-purple rounded-2xl text-[10px] font-black uppercase tracking-widest hover:bg-brand-purple hover:text-white transition-all border border-brand-purple/20 cursor-pointer"
                >
                  Limpar Filtro Rápido
                </button>
              )}
              {filters.search && (
                <button 
                  onClick={() => setFilters.setSearch('')}
                  className="px-8 py-3 bg-brand-blue/10 text-brand-blue rounded-2xl text-[10px] font-black uppercase tracking-widest hover:bg-brand-blue hover:text-white transition-all border border-brand-blue/20 cursor-pointer"
                >
                  Limpar Pesquisa
                </button>
              )}
            </div>
          </div>
        )}

        {processedPredictions.length > 0 && viewMode === 'predictive' && (
          <motion.div 
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-8"
          >
            {filters.criterio === 'TRANSFERENCIA' && (
              <div className="bg-brand-blue/5 border border-brand-blue/20 rounded-[2rem] p-6 flex flex-col md:flex-row items-center justify-between gap-4 shadow-sm animate-in fade-in slide-in-from-top-2 duration-700">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 bg-brand-blue/20 rounded-2xl flex items-center justify-center border border-brand-blue/30 shadow-inner">
                    <Zap className="w-6 h-6 text-brand-blue animate-pulse" />
                  </div>
                  <div>
                    <h4 className="text-sm font-black text-brand-text-primary uppercase tracking-tight">Automação de Transferência Inteligente</h4>
                    <p className="text-[10px] text-brand-text-secondary font-medium opacity-70">Identificamos {predictions.filter((p:any) => p.transferDirection !== 'NENHUMA').length} oportunidades de otimização de estoque.</p>
                  </div>
                </div>
                <button 
                  onClick={processAllTransfers}
                  className="w-full md:w-auto px-8 py-3 bg-brand-blue text-white text-[10px] font-black rounded-2xl uppercase tracking-[0.2em] hover:brightness-110 active:scale-95 transition-all shadow-xl shadow-brand-blue/20 flex items-center justify-center gap-3"
                >
                  <RefreshCcw className="w-4 h-4" /> Processar Todas as Sugestões
                </button>
              </div>
            )}

            {viewType === 'grid' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
                {processedPredictions.slice(0, 100).map((r: any, idx: number) => {
                  const s = r.ruptureRisk;
                  const color = s === 'CRÍTICO' ? '#ef4444' : s === 'MÉDIO' ? '#f59e0b' : '#10b981';
                  
                  return (
                    <div 
                      key={`${r.cod}-${r.filial}-${idx}`} 
                      onClick={() => setSelectedItem(r)}
                      className="group relative bg-brand-card dark:bg-brand-card border border-brand-border dark:border-white/5 rounded-[2rem] overflow-hidden hover:border-brand-purple/40 dark:hover:border-brand-purple/30 transition-colors duration-200 cursor-pointer shadow-md hover:shadow-xl flex flex-col h-full"
                    >
                      {/* Status Bar */}
                      <div className="h-1.5 w-full flex">
                        <div className="h-full flex-1" style={{ backgroundColor: color }} />
                        <div className="h-full w-24 bg-brand-border/30 dark:bg-white/5" />
                      </div>

                      <div className="p-6 flex-1 flex flex-col">
                        <div className="flex justify-between items-start mb-4">
                          <div className="flex flex-col gap-1.5">
                            <div className="flex items-center gap-2">
                              <span className="px-2 py-0.5 rounded-lg bg-brand-purple text-white font-black text-[9px] tracking-widest shadow-sm border border-white/10">
                                {r.curva}
                              </span>
                              <span className="font-mono text-[9px] text-brand-text-secondary font-medium opacity-40">
                                #{r.cod}
                              </span>
                            </div>
                            <h4 className="text-[14px] font-bold text-brand-text-primary leading-snug break-words h-auto group-hover:text-brand-purple transition-colors select-all" title={r.desc}>
                              {r.desc}
                            </h4>
                          </div>
                          
                          <div 
                            className="shrink-0 flex flex-col items-end"
                          >
                            <StatusPill status={r.ruptureRisk} theme={theme} />
                            <span className="text-[8px] font-black text-brand-text-secondary uppercase tracking-tighter opacity-40 mt-1">
                              {cleanFilialName(r.filial)}
                            </span>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3 mb-6">
                          <div className="p-3 rounded-2xl bg-brand-bg/50 dark:bg-black/40 border border-brand-border/30 dark:border-white/5 flex flex-col relative overflow-hidden group/item">
                            <div className="absolute top-0 right-0 w-8 h-8 bg-brand-text-secondary/5 -mr-4 -mt-4 rounded-full group-hover/item:scale-150 transition-transform" />
                            <span className="text-[8px] font-bold text-brand-text-secondary uppercase tracking-widest mb-1.5 opacity-60">Saldo Atual</span>
                            <div className="flex items-baseline gap-1 relative z-10">
                              <span className="text-[18px] font-black tracking-tighter text-brand-text-primary">
                                {r.saldo.toLocaleString()}
                              </span>
                              <span className="text-[9px] font-medium text-brand-text-secondary uppercase font-mono opacity-40">{r.un}</span>
                            </div>
                          </div>
                          <div className="p-3 rounded-2xl bg-brand-purple/5 border border-brand-purple/10 dark:border-brand-purple/20 flex flex-col relative overflow-hidden group/item">
                            <div className="absolute top-0 right-0 w-8 h-8 bg-brand-purple/5 -mr-4 -mt-4 rounded-full group-hover/item:scale-150 transition-transform" />
                            <span className="text-[8px] font-bold text-brand-purple uppercase tracking-widest mb-1.5 opacity-70">Sugestão AI</span>
                            <div className="relative z-10">
                              <span className="text-[18px] font-black tracking-tighter text-brand-purple">
                                {r.suggestedPurchase.toLocaleString()}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-4 pt-4 border-t border-brand-border dark:border-white/5">
                          <div className="flex flex-col">
                             <span className="text-[8px] font-bold text-brand-text-secondary uppercase opacity-50 tracking-widest mb-1">Demanda 4M (Proj)</span>
                             <div className="flex items-center gap-2">
                               <TrendingUp className="w-3 h-3 text-brand-blue" />
                               <span className="text-[13px] font-black text-brand-blue">{Math.round(r.totalProjected).toLocaleString()}</span>
                             </div>
                          </div>
                          <div className="flex flex-col items-end">
                             <span className="text-[8px] font-bold text-brand-text-secondary uppercase opacity-50 tracking-widest mb-1">Média 12M</span>
                             <div className="flex items-center gap-2">
                               <Activity className="w-3 h-3 text-brand-text-primary opacity-30" />
                               <span className="text-[13px] font-black text-brand-text-primary">{Math.round(r.total_mov / 12).toLocaleString()}</span>
                             </div>
                          </div>
                        </div>

                        {/* Transfer Options & Nucleus Destination Selector */}
                        <div className="mt-4 pt-4 border-t border-brand-border dark:border-white/5 flex flex-col gap-2" onClick={e => e.stopPropagation()}>
                          {r.total_mov === 0 && (
                            <div className="px-2.5 py-1 text-[8px] font-black rounded-lg bg-brand-green/10 text-brand-green border border-brand-green/20 flex items-center justify-between gap-1.5">
                              <span className="flex items-center gap-1.5">
                                <Package className="w-3 h-3 text-brand-green shrink-0 animate-pulse" />
                                <span>SEM MOVIMENTAÇÃO ({r.saldo.toLocaleString()} {r.un})</span>
                              </span>
                              <span className="text-[7px] bg-brand-green text-white px-1 py-0.5 rounded font-black">SEM GIRO 12M</span>
                            </div>
                          )}

                          <button 
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const qty = desiredQtys[`${r.cod}-${r.filial}`] ?? (r.saldo > 0 ? r.saldo : 1);
                              setTransferModalItem({ item: r, qty });
                            }}
                            className="w-full py-2 bg-brand-green/10 hover:bg-brand-green text-brand-green hover:text-white border border-brand-green/30 rounded-xl font-black text-[10px] uppercase tracking-wider transition-all flex items-center justify-center gap-2 shadow-sm cursor-pointer active:scale-95 mt-1"
                          >
                            <RefreshCcw className="w-3.5 h-3.5" />
                            Transferir p/ Filiais
                          </button>

                          {(transferableMap[r.cod] || []).filter(opt => opt.filial !== r.filial.split(' - ')[0] && opt.saldo > 0).length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1">
                              <span className="text-[7px] font-semibold text-brand-text-secondary opacity-50 block w-full">Fontes de estoque na rede:</span>
                              {(transferableMap[r.cod] || [])
                                .filter(opt => opt.filial !== r.filial.split(' - ')[0] && opt.saldo > 0)
                                .slice(0, 3)
                                .map((opt, i) => (
                                  <button 
                                    key={i} 
                                    onClick={() => {
                                      addToCart(r, desiredQtys[`${r.cod}-${r.filial}`] ?? r.suggestedPurchase, opt.filial);
                                    }}
                                    className={`px-2 py-0.5 text-[7px] font-black rounded-lg border flex items-center gap-1 hover:scale-105 transition-all ${
                                      opt.total_mov === 0 
                                        ? 'bg-brand-green/10 text-brand-green border-brand-green/30' 
                                        : 'bg-brand-blue/10 text-brand-blue border-brand-blue/20'
                                    }`}
                                    title="Puxar transferência desta filial"
                                  >
                                    <MapPin className="w-2.5 h-2.5 opacity-50" />
                                    {cleanFilialName(opt.filial)} {opt.total_mov === 0 ? '• SM' : `(S:${opt.saldo})`}
                                  </button>
                                ))}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Footer Actions */}
                      <div className="px-6 py-4 bg-brand-bg/30 dark:bg-black/20 border-t border-brand-border dark:border-white/5 flex items-center justify-between gap-4 mt-auto" onClick={e => e.stopPropagation()}>
                        <div className="flex flex-col gap-1">
                          <span className="text-[8px] font-bold text-brand-text-secondary uppercase tracking-widest opacity-60">Qtd.</span>
                          <input 
                            type="number"
                            className="w-[84px] bg-brand-bg/50 dark:bg-black/40 border border-brand-border dark:border-white/5 rounded-xl px-3 py-1.5 text-[12px] font-black text-brand-purple dark:text-white focus:border-brand-purple outline-none transition-colors shadow-sm"
                            value={desiredQtys[`${r.cod}-${r.filial}`] ?? r.suggestedPurchase}
                            onChange={(e) => {
                              const val = parseInt(e.target.value) || 0;
                              const key = `${r.cod}-${r.filial}`;
                              setDesiredQtys(prev => ({ ...prev, [key]: val }));
                            }}
                          />
                        </div>
                        {isItemInCart(r.cod, r.filial) ? (
                          <button 
                            className="flex-1 bg-brand-red text-white h-10 rounded-2xl text-[10px] font-black uppercase tracking-widest hover:brightness-110 active:scale-95 transition-all flex items-center justify-center gap-2 shadow-lg shadow-brand-red/20"
                            onClick={() => removeFromCart(`${r.cod}-${r.filial}`)}
                          >
                            <X className="w-4 h-4" /> Remover
                          </button>
                        ) : (
                          <button 
                            className="flex-1 bg-brand-purple text-white h-10 rounded-2xl text-[10px] font-black uppercase tracking-widest hover:brightness-110 active:scale-95 transition-all flex items-center justify-center gap-2 shadow-lg shadow-brand-purple/20"
                            onClick={() => addToCart(r, desiredQtys[`${r.cod}-${r.filial}`] ?? (filters.criterio === 'TRANSFERENCIA' ? r.recommendedTransferQty : r.suggestedPurchase), undefined, false, true)}
                          >
                            <Sparkles className="w-4 h-4" /> Requisitar
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* Predictive Table */
              <div className="bg-brand-container border border-brand-border rounded-2xl overflow-hidden shadow-lg relative">
                <div className="px-6 py-3 border-b border-brand-border/20 flex items-center justify-between bg-brand-card">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-brand-purple/10 border border-brand-purple/20 text-brand-purple text-[10px] font-bold">
                      <Zap className="w-3 h-3 text-brand-purple" />
                      Virtualizado: {predictiveVirtualScroll.renderedCount} de {processedPredictions.length.toLocaleString()} itens no DOM
                    </span>
                  </div>
                  {predictiveVirtualScroll.scrollTop > 200 && (
                    <button
                      onClick={() => predictiveVirtualScroll.scrollToTop()}
                      className="text-[9px] font-bold text-brand-text-secondary hover:text-brand-purple uppercase"
                    >
                      ↑ Topo
                    </button>
                  )}
                </div>
                <div ref={predictiveVirtualScroll.containerRef} className="overflow-auto max-h-[600px] custom-scrollbar relative">
                  <table className="w-full text-left text-xs border-separate border-spacing-0">
                    <thead className="sticky top-0 bg-brand-container z-20 shadow-xs">
                      <tr>
                        <th onClick={() => toggleSort('cod')} className="px-6 py-4 border-b border-brand-border/10 text-[9px] uppercase font-black tracking-widest text-brand-text-secondary font-mono cursor-pointer hover:text-brand-purple select-none whitespace-nowrap">Cód{renderSortIcon('cod')}</th>
                        <th onClick={() => toggleSort('desc')} className="px-4 py-4 border-b border-brand-border/10 text-[9px] uppercase font-black tracking-widest text-brand-text-secondary font-mono cursor-pointer hover:text-brand-purple select-none whitespace-nowrap">Descrição{renderSortIcon('desc')}</th>
                        {filters.criterio === 'TRANSFERENCIA' ? (
                          <>
                            <th className="px-4 py-4 border-b border-brand-border/10 text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono">Filial Origem</th>
                            <th className="px-4 py-4 border-b border-brand-border/10 text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-right font-mono">Saldo Origem</th>
                            <th className="px-4 py-4 border-b border-brand-border/10 text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono">Filial Destino</th>
                            <th className="px-4 py-4 border-b border-brand-border/10 text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-right font-mono">Saldo Destino</th>
                            <th onClick={() => toggleSort('recommendedTransferQty')} className="px-4 py-4 border-b border-brand-border/10 text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono cursor-pointer hover:text-brand-purple select-none whitespace-nowrap">Qtd. Recomendada{renderSortIcon('recommendedTransferQty')}</th>
                            <th className="px-4 py-4 border-b border-brand-border/10 text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono">Qtd. Desejada</th>
                            <th className="px-6 py-4 border-b border-brand-border/10 text-[9px] uppercase font-black tracking-widest text-brand-text-secondary font-mono">Status / Justificativa</th>
                          </>
                        ) : (
                          <>
                            <th onClick={() => toggleSort('filial')} className="px-4 py-4 border-b border-brand-border/10 text-[9px] uppercase font-black tracking-widest text-brand-text-secondary font-mono text-center cursor-pointer hover:text-brand-purple select-none whitespace-nowrap">Filial{renderSortIcon('filial')}</th>
                            <th onClick={() => toggleSort('saldo')} className="px-4 py-4 border-b border-brand-border/10 text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono cursor-pointer hover:text-brand-purple select-none whitespace-nowrap">Saldo{renderSortIcon('saldo')}</th>
                            <th onClick={() => toggleSort('total_mov')} className="px-4 py-4 border-b border-brand-border/10 text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono cursor-pointer hover:text-brand-purple select-none whitespace-nowrap">Mov. 12M{renderSortIcon('total_mov')}</th>
                            <th onClick={() => toggleSort('totalProjected')} className="px-4 py-4 border-b border-brand-border/10 text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono cursor-pointer hover:text-brand-purple select-none whitespace-nowrap">Demanda 4m{renderSortIcon('totalProjected')}</th>
                            <th onClick={() => toggleSort('suggestedPurchase')} className="px-4 py-4 border-b border-brand-border/10 text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono cursor-pointer hover:text-brand-purple select-none whitespace-nowrap">Sugestão{renderSortIcon('suggestedPurchase')}</th>
                            <th className="px-4 py-4 border-b border-brand-border/10 text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono">Qtd. Desejada</th>
                            <th className="px-4 py-4 border-b border-brand-border/10 text-[9px] uppercase font-black tracking-widest text-brand-text-secondary font-mono text-center">Transferência / Núcleos</th>
                          </>
                        )}
                        <th className="px-4 py-4 border-b border-brand-border/10 text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center whitespace-nowrap font-mono">Ação</th>
</tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {predictiveVirtualScroll.topSpacerHeight > 0 && (
                        <tr style={{ height: `${predictiveVirtualScroll.topSpacerHeight}px` }} aria-hidden="true" className="pointer-events-none select-none border-0">
                          <td colSpan={10} style={{ height: `${predictiveVirtualScroll.topSpacerHeight}px`, padding: 0, border: 0 }} />
                        </tr>
                      )}
                      {processedPredictions.slice(predictiveVirtualScroll.startIndex, predictiveVirtualScroll.endIndex).map((r: any, relativeIdx: number) => {
                        const idx = predictiveVirtualScroll.startIndex + relativeIdx;
                        const transferInfo = getTransferFiliais(r);
                        const rowKey = `${r.cod}-${r.filial}`;
                        const recentBadge = recentOrderedSkuMap.get(rowKey);
                        return (
                          <tr key={`${r.cod}-${r.filial}-${idx}`} 
                            className="hover:bg-brand-purple/[0.03] transition-colors group cursor-pointer"
                            onClick={() => setSelectedItem(r)}
                          >
                            <td className="px-6 py-4 font-mono font-black text-[10px] text-brand-purple opacity-80">#{r.cod}</td>
                            <td className="px-4 py-4">
                              <div className="text-[13px] font-black text-brand-text-primary break-words max-w-[320px] group-hover:text-brand-purple transition-colors select-all" title={r.desc}>{r.desc}</div>
                              <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                <span className="text-[9px] uppercase font-bold text-brand-text-secondary opacity-60 tracking-widest">{r.curva} • {r.grupo}</span>
                                {recentBadge && (
                                  <span
                                    className="px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-[8px] font-black uppercase tracking-wider"
                                    title={`Já incluído em ${recentBadge.type === 'Compra' ? 'Compra' : 'Transferência'} (${recentBadge.qty} un.)`}
                                  >
                                    {recentBadge.daysAgo === 0 ? 'Pedido hoje' : `Pedido há ${recentBadge.daysAgo}d`}
                                  </span>
                                )}
                              </div>
                            </td>
                            {filters.criterio === 'TRANSFERENCIA' ? (
                              <>
                                <td className="px-4 py-4 text-center font-black text-[11px] text-brand-text-secondary uppercase tracking-tight">
                                  {transferInfo.originName}
                                </td>
                                <td className="px-4 py-4 text-right font-black text-[12px] text-brand-text-primary">
                                  {transferInfo.originSaldo.toLocaleString()}
                                </td>
                                <td className="px-4 py-4 text-center font-black text-[11px] text-brand-blue uppercase tracking-tight">
                                  {transferInfo.destName}
                                </td>
                                <td className="px-4 py-4 text-right font-black text-[12px] text-brand-text-primary">
                                  {transferInfo.destSaldo.toLocaleString()}
                                </td>
                              <td className="px-4 py-4 text-center">
                                <div className="px-2 py-1 bg-brand-orange/10 text-brand-orange text-[11px] font-black rounded border border-brand-orange/20">
                                  {r.recommendedTransferQty}
                                </div>
                              </td>
                              <td className="px-4 py-4 text-center" onClick={(e) => e.stopPropagation()}>
                                <input 
                                  type="number"
                                  className="w-16 bg-brand-bg/50 dark:bg-black/40 border border-brand-border dark:border-white/5 rounded-xl px-2 py-1 text-[11px] font-black text-center text-brand-text-primary dark:text-white focus:border-brand-blue outline-none transition-all shadow-inner"
                                  value={desiredQtys[`${r.cod}-${r.filial}`] ?? r.recommendedTransferQty}
                                  onChange={(e) => setDesiredQtys({
                                    ...desiredQtys,
                                    [`${r.cod}-${r.filial}`]: parseInt(e.target.value) || 0
                                  })}
                                />
                              </td>
                              <td className="px-6 py-4">
                                <div className="space-y-1.5 leading-tight">
                                  <TransferStatusBadge label={r.transferStatusLabel} />
                                  <div className="text-[10px] font-semibold text-brand-text-secondary italic max-w-[250px]">
                                    {r.transferJustification}
                                  </div>
                                </div>
                              </td>
                            </>
                          ) : (
                            <>
                              <td className="px-4 py-4 text-center font-black text-[11px] text-brand-text-secondary dark:text-zinc-400 uppercase tracking-tight">
                                {r.filial.split(' - ')[0]}
                              </td>
                              <td className="px-4 py-4 text-center font-black text-brand-text-primary text-[13px]">
                                {r.saldo.toLocaleString()} <span className="text-[9px] text-brand-text-secondary opacity-40 font-mono italic">{r.un}</span>
                              </td>
                              <td className="px-4 py-4 text-center">
                                <div className="font-black text-brand-text-primary text-[12px]">{Math.round(r.total_mov).toLocaleString()}</div>
                                {r.total_mov === 0 && (
                                  <span className="text-[7px] font-black text-brand-green bg-brand-green/10 px-1 py-0.5 rounded border border-brand-green/20 uppercase tracking-tight block mt-0.5">
                                    SEM GIRO
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-4 text-center">
                                <div className="font-black text-brand-blue text-[13px] tracking-tight">{Math.round(r.totalProjected).toLocaleString()}</div>
                                <div className="text-[8px] text-brand-text-secondary font-black tracking-widest uppercase mt-0.5 opacity-50 font-mono">SCORE 4M</div>
                              </td>
                              <td className="px-4 py-4 text-center">
                                <div className={`text-[14px] font-black ${r.suggestedPurchase > 0 ? 'text-brand-orange' : 'text-brand-green opacity-20'}`}>
                                  {r.suggestedPurchase.toLocaleString()}
                                </div>
                              </td>
                              <td className="px-4 py-4 text-center" onClick={(e) => e.stopPropagation()}>
                                <input 
                                  type="number"
                                  className="w-16 bg-brand-bg/50 dark:bg-black/40 border border-brand-border dark:border-white/5 rounded-xl px-2 py-1 text-[11px] font-black text-center text-brand-text-primary dark:text-white focus:border-brand-blue outline-none transition-all shadow-inner"
                                  value={desiredQtys[`${r.cod}-${r.filial}`] ?? r.suggestedPurchase}
                                  onChange={(e) => setDesiredQtys({
                                    ...desiredQtys,
                                    [`${r.cod}-${r.filial}`]: parseInt(e.target.value) || 0
                                  })}
                                />
                              </td>
                              <td className="px-4 py-4" onClick={(e) => e.stopPropagation()}>
                                <div className="flex flex-col gap-1.5 items-center justify-center max-w-[210px] mx-auto">
                                  <button 
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      const qty = desiredQtys[`${r.cod}-${r.filial}`] ?? (r.saldo > 0 ? r.saldo : 1);
                                      setTransferModalItem({ item: r, qty });
                                    }}
                                    className="px-3 py-1.5 bg-brand-green/10 hover:bg-brand-green text-brand-green hover:text-white border border-brand-green/30 rounded-lg font-black text-[9px] uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-sm active:scale-95"
                                  >
                                    <RefreshCcw className="w-3 h-3" />
                                    Transferir
                                  </button>

                                  <div className="flex flex-wrap gap-1 justify-center">
                                    {(transferableMap[r.cod] || [])
                                      .filter(opt => opt.filial !== r.filial.split(' - ')[0] && opt.saldo > 0)
                                      .map((opt, i) => {
                                        const isSelected = cartItems[`${r.cod}-${r.filial}`]?.sourceFilial === opt.filial || cartItems[`${r.cod}-${r.filial}-${opt.filial.split(' - ')[0]}`]?.sourceFilial === opt.filial;
                                        return (
                                          <button 
                                            key={i} 
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              addToCart(r, desiredQtys[`${r.cod}-${r.filial}`] ?? r.suggestedPurchase, opt.filial);
                                            }}
                                            className={`px-1.5 py-0.5 text-[7px] font-black rounded border uppercase transition-all ${
                                              isSelected 
                                                ? 'bg-brand-green text-white border-brand-green shadow-sm scale-105 z-10' 
                                                : opt.total_mov === 0 
                                                  ? 'bg-brand-green/10 text-brand-green border-brand-green/20' 
                                                  : 'bg-brand-blue/10 text-brand-blue border-brand-blue/20'
                                            }`}
                                            title={`Puxar estoque da filial ${opt.filial}`}
                                          >
                                            ← {opt.filial} {opt.total_mov === 0 && '• SM'}
                                          </button>
                                        );
                                      })}
                                  </div>
                                </div>
                              </td>
                            </>
                          )}
                          <td className="px-4 py-4 text-center" onClick={(e) => e.stopPropagation()}>
                            {isItemInCart(r.cod, r.filial) ? (
                              <button 
                                onClick={() => removeFromCart(`${r.cod}-${r.filial}`)}
                                className="p-2 bg-brand-red/10 hover:bg-brand-red text-brand-red hover:text-white rounded-lg transition-all"
                                title="Remover item"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            ) : (
                              <button 
                                onClick={() => addToCart(r, desiredQtys[`${r.cod}-${r.filial}`] ?? (filters.criterio === 'TRANSFERENCIA' ? r.recommendedTransferQty : r.suggestedPurchase), filters.criterio === 'TRANSFERENCIA' ? transferInfo.originRaw : undefined, false, true)}
                                className="p-2 bg-brand-blue/10 hover:bg-brand-blue text-brand-blue hover:text-white rounded-lg transition-all"
                                title="Adicionar item"
                              >
                                <ShoppingCart className="w-4 h-4" />
                              </button>
                            )}
                          </td>
                        </tr>
                      )})}
                      {predictiveVirtualScroll.bottomSpacerHeight > 0 && (
                        <tr style={{ height: `${predictiveVirtualScroll.bottomSpacerHeight}px` }} aria-hidden="true" className="pointer-events-none select-none border-0">
                          <td colSpan={10} style={{ height: `${predictiveVirtualScroll.bottomSpacerHeight}px`, padding: 0, border: 0 }} />
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </motion.div>
        )}

        {viewMode === 'purchases' && (
          <div className="p-8 space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <div className="max-w-4xl mx-auto">
              {/* CARD: COMPRA INTERNA */}
              <div className="bg-brand-card status-ruptura border-2 border-brand-red/20 dark:border-brand-red/10 rounded-[2.5rem] p-8 shadow-soft flex flex-col min-h-[600px] hover:shadow-xl hover:border-brand-red/30 hover:shadow-brand-red/5 transition-all duration-300">
                <div className="flex justify-between items-start mb-8">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 bg-brand-red/10 rounded-2xl flex items-center justify-center border border-brand-red/20 shadow-lg glow-red">
                      <ShoppingCart className="w-6 h-6 text-brand-red" />
                    </div>
                    <div>
                      <h3 className="text-xl font-black text-brand-text-primary tracking-tight mb-1 uppercase">Requisição de Compra</h3>
                      <p className="text-[10px] text-brand-text-secondary font-black uppercase tracking-widest opacity-60">Sem estoque transferível na rede</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {purchaseItems.length > 0 && (
                      <button
                        onClick={() => setShowPurchaseSweepModal(true)}
                        className="flex items-center gap-2 px-3.5 py-2 bg-brand-green text-white hover:brightness-110 rounded-xl text-[9px] font-black uppercase tracking-widest transition-all shadow-md shadow-brand-green/20 cursor-pointer"
                        title="Varre todos os itens do carrinho de compras em busca de sobras na rede"
                      >
                        <Sparkles className="w-4 h-4" />
                        Verificar Sobras na Rede
                        {purchaseSweepAllRegions.optimizableCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded-md bg-white/20 text-white font-mono">
                            {purchaseSweepAllRegions.optimizableCount}
                          </span>
                        )}
                      </button>
                    )}
                    <button 
                      onClick={() => {
                        if (purchaseItems.length === 0) {
                          toast.warning('Adicione itens à lista de compras antes de exportar.');
                          return;
                        }
                        onExportExcel(purchaseItems, 'Compra');
                        recordOrderHistory('Compra', 'Excel', purchaseItems);
                        toast.success(`Pedido de compra (${purchaseItems.length} itens) exportado em Excel e salvo no histórico!`);
                      }}
                      className="flex items-center gap-2 px-3 py-2 bg-black/[0.03] dark:bg-white/[0.04] hover:bg-brand-blue/10 rounded-xl text-[9px] font-black text-brand-text-secondary hover:text-brand-blue uppercase tracking-widest transition-all border border-brand-border/30 dark:border-white/10 cursor-pointer"
                    >
                      <FileSpreadsheet className="w-4 h-4" /> EXCEL
                    </button>
                    <button 
                      onClick={() => {
                        if (purchaseItems.length === 0) {
                          toast.warning('Adicione itens à lista de compras antes de exportar.');
                          return;
                        }
                        onExportPDF(purchaseItems, 'Compra');
                        recordOrderHistory('Compra', 'PDF', purchaseItems);
                        toast.success(`Pedido de compra (${purchaseItems.length} itens) exportado em PDF e salvo no histórico!`);
                      }}
                      className="flex items-center gap-2 px-3 py-2 bg-black/[0.03] dark:bg-white/[0.04] hover:bg-brand-red/10 rounded-xl text-[9px] font-black text-brand-text-secondary hover:text-brand-red uppercase tracking-widest transition-all border border-brand-border/30 dark:border-white/10 cursor-pointer"
                    >
                      <FileText className="w-4 h-4" /> PDF
                    </button>
                    <button 
                      onClick={onPrint}
                      className="flex items-center gap-2 px-3 py-2 bg-black/[0.03] dark:bg-white/[0.04] hover:bg-brand-purple/10 rounded-xl text-[9px] font-black text-brand-text-secondary hover:text-brand-purple uppercase tracking-widest transition-all border border-brand-border/30 dark:border-white/10 cursor-pointer"
                    >
                      <Printer className="w-4 h-4" /> IMPRIMIR
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowHistoryModal(true)}
                      className="flex items-center gap-2 px-3 py-2 bg-black/[0.03] dark:bg-white/[0.04] hover:bg-brand-blue/10 rounded-xl text-[9px] font-black text-brand-text-secondary hover:text-brand-blue uppercase tracking-widest transition-all border border-brand-border/30 dark:border-white/10 cursor-pointer"
                    >
                      <History className="w-4 h-4" /> HISTÓRICO
                    </button>
                    {purchaseItems.length > 0 && (
                      <button 
                        onClick={clearCartByMode}
                        className="flex items-center gap-2 px-3 py-2 bg-brand-red/5 hover:bg-brand-red/20 rounded-xl text-[9px] font-black text-brand-red uppercase tracking-widest transition-all border border-brand-red/20 ml-1 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" /> Limpar Todos
                      </button>
                    )}
                  </div>
                </div>

                {/* Resumo Financeiro + Banner de Varredura Pré-Compra */}
                {(purchaseItems.length > 0 || transferItems.length > 0) && (
                  <div className="mb-6 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="p-3.5 rounded-2xl bg-brand-red/[0.05] border border-brand-red/20">
                        <div className="text-[8px] font-black uppercase tracking-widest text-brand-red font-mono">Volume em Compra</div>
                        <div className="text-base font-black text-brand-text-primary dark:text-white font-mono mt-0.5 tabular-nums">
                          {cartEconomics.purchaseCost > 0
                            ? formatFullCurrency(cartEconomics.purchaseCost)
                            : `${cartEconomics.purchaseUnits.toLocaleString('pt-BR')} un.`}
                        </div>
                        <div className="text-[9px] text-brand-text-secondary font-bold">
                          {purchaseItems.length} {purchaseItems.length === 1 ? 'linha' : 'linhas'} • {cartEconomics.purchaseUnits.toLocaleString('pt-BR')} un.
                        </div>
                      </div>

                      <div className="p-3.5 rounded-2xl bg-emerald-500/[0.08] border border-emerald-500/25">
                        <div className="text-[8px] font-black uppercase tracking-widest text-emerald-600 dark:text-emerald-400 font-mono">Economia Já Gerada (Transf.)</div>
                        <div className="text-base font-black text-emerald-600 dark:text-emerald-400 font-mono mt-0.5 tabular-nums">
                          {cartEconomics.transferSavings > 0
                            ? formatFullCurrency(cartEconomics.transferSavings)
                            : `${cartEconomics.transferUnits.toLocaleString('pt-BR')} un.`}
                        </div>
                        <div className="text-[9px] text-brand-text-secondary font-bold">
                          {cartEconomics.transferUnits.toLocaleString('pt-BR')} un. evitadas na compra
                        </div>
                      </div>

                      <div className="p-3.5 rounded-2xl bg-amber-500/[0.08] border border-amber-500/25">
                        <div className="text-[8px] font-black uppercase tracking-widest text-amber-600 dark:text-amber-400 font-mono">Sem Giro Resgatado</div>
                        <div className="text-base font-black text-amber-600 dark:text-amber-400 font-mono mt-0.5 tabular-nums">
                          {cartEconomics.semGiroUnits.toLocaleString('pt-BR')} un.
                        </div>
                        <div className="text-[9px] text-brand-text-secondary font-bold">
                          {cartEconomics.semGiroSavings > 0
                            ? `${formatFullCurrency(cartEconomics.semGiroSavings)} liberados`
                            : 'Capital parado reaproveitado'}
                        </div>
                      </div>
                    </div>

                    {purchaseSweepAllRegions.optimizableCount > 0 && (
                      <div className="p-4 rounded-2xl bg-emerald-500/[0.09] border border-emerald-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <div className="w-9 h-9 rounded-xl bg-brand-green/20 text-brand-green flex items-center justify-center shrink-0">
                            <Sparkles className="w-4 h-4" />
                          </div>
                          <div>
                            <div className="text-xs font-black text-brand-text-primary dark:text-white">
                              {purchaseSweepSameRegion.optimizableCount > 0
                                ? `${purchaseSweepSameRegion.optimizableCount} ${purchaseSweepSameRegion.optimizableCount === 1 ? 'item' : 'itens'} deste pedido têm sobra na mesma região (SP × MG)!`
                                : `${purchaseSweepAllRegions.optimizableCount} ${purchaseSweepAllRegions.optimizableCount === 1 ? 'item' : 'itens'} deste pedido têm sobra disponível em outra região!`}
                            </div>
                            <p className="text-[10px] font-bold text-brand-text-secondary mt-0.5">
                              {purchaseSweepSameRegion.optimizableCount > 0
                                ? `Conversão potencial: ${purchaseSweepSameRegion.totalUnitsConvertible.toLocaleString('pt-BR')} un.${purchaseSweepSameRegion.totalPotentialSavings > 0 ? ` • Economia adicional de ${formatFullCurrency(purchaseSweepSameRegion.totalPotentialSavings)}` : ''}`
                                : `Conversão potencial (rede geral): ${purchaseSweepAllRegions.totalUnitsConvertible.toLocaleString('pt-BR')} un.${purchaseSweepAllRegions.totalPotentialSavings > 0 ? ` • Economia adicional de ${formatFullCurrency(purchaseSweepAllRegions.totalPotentialSavings)}` : ''}`}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowPurchaseSweepModal(true)}
                          className="px-4 py-2 rounded-xl bg-brand-green text-white text-[9px] font-black uppercase tracking-wider hover:brightness-110 active:scale-95 transition-all shadow-md shadow-brand-green/20 shrink-0 cursor-pointer"
                        >
                          Revisar & Converter em Lote
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Alternador de Visualização: Por Fornecedor e Filial vs Consolidado por Fornecedor */}
                {purchaseItems.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-4 pb-3 border-b border-brand-border/30">
                    <div className="inline-flex p-1 rounded-xl bg-brand-bg/70 dark:bg-black/40 border border-brand-border dark:border-white/10 gap-1">
                      <button
                        type="button"
                        onClick={() => setPurchaseViewMode('by_branch')}
                        className={`px-3.5 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-wider transition-all flex items-center gap-1.5 cursor-pointer ${
                          purchaseViewMode === 'by_branch'
                            ? 'bg-brand-red text-white shadow-sm'
                            : 'text-brand-text-secondary hover:text-brand-text-primary'
                        }`}
                      >
                        <Building2 className="w-3.5 h-3.5" />
                        Por Fornecedor e Filial
                      </button>
                      <button
                        type="button"
                        onClick={() => setPurchaseViewMode('consolidated')}
                        className={`px-3.5 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-wider transition-all flex items-center gap-1.5 cursor-pointer ${
                          purchaseViewMode === 'consolidated'
                            ? 'bg-brand-blue text-white shadow-sm'
                            : 'text-brand-text-secondary hover:text-brand-text-primary'
                        }`}
                      >
                        <Layers className="w-3.5 h-3.5" />
                        Consolidado por Fornecedor
                        {consolidatedPurchasesByVendor.reduce((acc, v) => acc + v.multiBranchCount, 0) > 0 && (
                          <span className={`px-1.5 py-0.2 rounded font-mono text-[8px] ${purchaseViewMode === 'consolidated' ? 'bg-white/20 text-white' : 'bg-brand-blue/15 text-brand-blue'}`}>
                            {consolidatedPurchasesByVendor.reduce((acc, v) => acc + v.multiBranchCount, 0)} multi-filial
                          </span>
                        )}
                      </button>
                    </div>
                    <div className="text-[9px] font-bold text-brand-text-secondary uppercase tracking-wider">
                      {consolidatedPurchasesByVendor.length} {consolidatedPurchasesByVendor.length === 1 ? 'fornecedor' : 'fornecedores'} • Rascunho salvo automaticamente
                    </div>
                  </div>
                )}

                <div className="flex-1 overflow-auto max-h-[600px] space-y-6 pr-2 custom-scrollbar">
                  {Object.keys(groupedPurchases).length === 0 ? (
                    <div className="h-[400px] flex flex-col items-center justify-center p-10 text-center opacity-40">
                      <CheckCircle2 className="w-16 h-16 mb-4 text-brand-red animate-pulse" />
                      <p className="text-sm font-black uppercase tracking-widest">Nenhuma compra adicionada</p>
                      <p className="text-[10px] mt-2 max-w-[250px]">Adicione itens na aba operacional ou use a inteligência para reposição.</p>
                    </div>
                  ) : purchaseViewMode === 'consolidated' ? (
                    consolidatedPurchasesByVendor.map((vendorGroup) => (
                      <div key={vendorGroup.vendor} className="bg-white dark:bg-brand-card border border-brand-border/40 dark:border-white/10 rounded-3xl overflow-hidden hover:border-brand-blue/40 transition-all shadow-sm">
                        <div className="px-6 py-3.5 bg-brand-blue/5 border-b border-brand-border/30 flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 bg-brand-blue/10 rounded-xl flex items-center justify-center border border-brand-blue/20 shadow-sm">
                              <Factory className="w-4 h-4 text-brand-blue" />
                            </div>
                            <div>
                              <h4 className="text-[11px] font-black text-brand-text-primary uppercase tracking-tight">Fornecedor: {vendorGroup.vendor}</h4>
                              <p className="text-[9px] text-brand-text-secondary font-bold opacity-70 uppercase">
                                {vendorGroup.uniqueSkus} {vendorGroup.uniqueSkus === 1 ? 'SKU único' : 'SKUs únicos'} • {vendorGroup.totalUnits.toLocaleString('pt-BR')} un. totais
                                {vendorGroup.multiBranchCount > 0 ? ` • ${vendorGroup.multiBranchCount} unificado${vendorGroup.multiBranchCount === 1 ? '' : 's'} entre filiais` : ''}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            {vendorGroup.totalCost > 0 && (
                              <span className="px-3 py-1 rounded-lg bg-brand-blue/10 border border-brand-blue/20 text-brand-blue text-[10px] font-black font-mono">
                                {formatFullCurrency(vendorGroup.totalCost)}
                              </span>
                            )}
                            <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[8px] font-black uppercase tracking-widest">
                              Consolidado
                            </span>
                          </div>
                        </div>

                        <div className="p-4 overflow-x-auto">
                          <table className="w-full text-left border-collapse">
                            <thead>
                              <tr className="bg-black/[0.02] dark:bg-white/[0.02]">
                                <th className="px-4 py-2 text-[8px] font-black uppercase tracking-widest text-brand-text-secondary border-b border-brand-border/10">Código / Produto</th>
                                <th className="px-4 py-2 text-[8px] font-black uppercase tracking-widest text-brand-text-secondary border-b border-brand-border/10 text-center font-mono">Qtd. Consolidada</th>
                                <th className="px-4 py-2 text-[8px] font-black uppercase tracking-widest text-brand-text-secondary border-b border-brand-border/10">Rateio por Filial</th>
                                <th className="px-4 py-2 text-[8px] font-black uppercase tracking-widest text-brand-text-secondary border-b border-brand-border/10 text-right font-mono">Valor Estimado</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-brand-border/20 dark:divide-white/5">
                              {vendorGroup.items.map((sku) => (
                                <tr key={sku.cod} className={`hover:bg-brand-hover/40 transition-colors ${sku.isMultiBranch ? 'bg-brand-blue/[0.02]' : ''}`}>
                                  <td className="px-4 py-3">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="text-[9px] font-mono font-black text-brand-blue">#{sku.cod}</span>
                                      {sku.num_cat_fab && (
                                        <span className="px-1.5 py-0.2 rounded bg-brand-blue/10 text-brand-blue border border-brand-blue/20 text-[8px] font-mono font-bold">
                                          Fab: {sku.num_cat_fab}
                                        </span>
                                      )}
                                      {sku.isMultiBranch && (
                                        <span className="px-1.5 py-0.2 rounded bg-brand-purple/15 text-brand-purple border border-brand-purple/30 text-[7px] font-black uppercase">
                                          Multi-filial ({sku.branches.length})
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[10px] font-black text-brand-text-primary uppercase mt-0.5">{sku.desc}</div>
                                  </td>
                                  <td className="px-4 py-3 text-center">
                                    <span className="px-2.5 py-1 rounded-lg bg-brand-red/10 text-brand-red border border-brand-red/20 font-mono font-black text-[12px]">
                                      {sku.totalQty.toLocaleString('pt-BR')}
                                    </span>
                                    <div className="text-[8px] font-mono text-brand-text-secondary opacity-50 uppercase mt-0.5">{sku.un}</div>
                                  </td>
                                  <td className="px-4 py-3">
                                    <div className="flex flex-wrap gap-1.5">
                                      {sku.branches.map((b) => (
                                        <span
                                          key={b.branch}
                                          className="px-2 py-0.5 rounded-md bg-brand-bg dark:bg-black/40 border border-brand-border/50 dark:border-white/10 text-[9px] font-black text-brand-text-primary uppercase font-mono"
                                        >
                                          {b.branch}: <span className="text-brand-blue">{b.qty.toLocaleString('pt-BR')}</span>
                                        </span>
                                      ))}
                                    </div>
                                  </td>
                                  <td className="px-4 py-3 text-right font-mono font-black text-[11px] text-brand-text-primary">
                                    {sku.totalEstimatedCost > 0 ? formatFullCurrency(sku.totalEstimatedCost) : '—'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ))
                  ) : (
                    (Object.entries(groupedPurchases) as [string, Record<string, any[]>][]).map(([vendor, branchMap]) => {
                      const allVendorItems = Object.values(branchMap).flat();
                      const totalVendorItems = allVendorItems.length;
                      const totalVendorUnits = allVendorItems.reduce((acc, it: any) => acc + Number(it.desiredQty || 1), 0);
                      const totalVendorCost = allVendorItems.reduce((acc, it: any) => acc + Number(it.desiredQty || 1) * getUnitCost(it), 0);
                      const branchCount = Object.keys(branchMap).length;

                      return (
                        <div key={vendor} className="bg-white dark:bg-brand-card border border-brand-border/40 dark:border-white/10 rounded-3xl overflow-hidden hover:border-brand-red/30 transition-all shadow-sm">
                          {/* Vendor Header */}
                          <div className="px-6 py-3.5 bg-brand-red/5 border-b border-brand-border/30 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 bg-brand-red/10 rounded-xl flex items-center justify-center border border-brand-red/20 shadow-sm">
                                <Factory className="w-4 h-4 text-brand-red" />
                              </div>
                              <div>
                                <h4 className="text-[11px] font-black text-brand-text-primary uppercase tracking-tight">Fornecedor: {vendor}</h4>
                                <p className="text-[9px] text-brand-text-secondary font-bold opacity-60 uppercase">
                                  {totalVendorItems} {totalVendorItems === 1 ? 'item' : 'itens'} • {totalVendorUnits.toLocaleString('pt-BR')} un. totais • {branchCount} {branchCount === 1 ? 'filial' : 'filiais'}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              {totalVendorCost > 0 && (
                                <span className="px-2.5 py-1 rounded-lg bg-brand-blue/10 border border-brand-blue/20 text-brand-blue text-[9px] font-black font-mono">
                                  {formatFullCurrency(totalVendorCost)}
                                </span>
                              )}
                              <div className="px-2.5 py-1 rounded-lg bg-brand-red/10 border border-brand-red/20 text-brand-red text-[8px] font-black uppercase tracking-widest">
                                Pendente
                              </div>
                            </div>
                          </div>
                          
                          {/* Branch Sub-sections */}
                          <div className="p-4 space-y-4">
                            {Object.entries(branchMap).map(([branch, branchItems]) => (
                              <div key={branch} className="rounded-2xl border border-brand-border/30 dark:border-white/5 bg-black/[0.01] dark:bg-white/[0.01] overflow-hidden">
                                {/* Filial Sub-Header */}
                                <div className="px-4 py-2.5 bg-brand-blue/5 border-b border-brand-border/20 flex items-center justify-between">
                                  <div className="flex items-center gap-2">
                                    <Building2 className="w-3.5 h-3.5 text-brand-blue" />
                                    <span className="text-[10px] font-black text-brand-text-primary uppercase tracking-wider">
                                      FILIAL: {branch}
                                    </span>
                                  </div>
                                  <span className="px-2 py-0.5 rounded-md bg-brand-blue/10 border border-brand-blue/20 text-brand-blue text-[8px] font-black uppercase tracking-widest">
                                    {branchItems.length} {branchItems.length === 1 ? 'item' : 'itens'}
                                  </span>
                                </div>

                                {/* Items Table for this Filial */}
                                <table className="w-full text-left border-collapse">
                                  <thead>
                                    <tr className="bg-black/[0.02] dark:bg-white/[0.02]">
                                      <th className="px-4 py-2 text-[8px] font-black uppercase tracking-widest text-brand-text-secondary border-b border-brand-border/10">Item</th>
                                      <th className="px-4 py-2 text-[8px] font-black uppercase tracking-widest text-brand-text-secondary border-b border-brand-border/10 text-center font-mono">Saldo</th>
                                      <th className="px-4 py-2 text-[8px] font-black uppercase tracking-widest text-brand-text-secondary border-b border-brand-border/10 text-center font-mono">Reposição</th>
                                      <th className="px-4 py-2 text-[8px] font-black uppercase tracking-widest text-brand-text-secondary border-b border-brand-border/10 text-center">Origem</th>
                                      <th className="px-4 py-2 text-[8px] font-black uppercase tracking-widest text-brand-text-secondary border-b border-brand-border/10 text-center">Ação</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-brand-border/20 dark:divide-white/5">
                                    {branchItems.map((r: any, idx: number) => (
                                      <tr key={`${r.cod}-${r.filial}-${idx}`} className="hover:bg-brand-hover/40 transition-colors group">
                                        <td className="px-4 py-2.5">
                                          <div className="text-[10px] font-black text-brand-text-primary uppercase group-hover:text-brand-blue transition-colors line-clamp-1 truncate max-w-[220px]">{r.desc}</div>
                                          <div className="text-[8px] font-mono text-brand-text-secondary opacity-60">#{r.cod}</div>
                                        </td>
                                        <td className="px-4 py-2.5 text-center">
                                          <div className="text-[11px] font-black text-brand-text-primary">{r.saldo.toLocaleString()}</div>
                                          <div className="text-[8px] font-mono text-brand-text-secondary opacity-40 uppercase">{r.un}</div>
                                        </td>
                                        <td className="px-4 py-2.5 text-center">
                                          <div className="flex items-center justify-center gap-1">
                                            <button
                                              type="button"
                                              onClick={() => updateCartQty(r.cartKey || `${r.cod}-${r.filial}`, Math.max(1, (r.desiredQty || 1) - 1))}
                                              className="w-5 h-5 rounded bg-brand-red/10 text-brand-red font-black text-xs hover:bg-brand-red hover:text-white transition-all flex items-center justify-center border border-brand-red/20 active:scale-95 cursor-pointer"
                                              title="Diminuir quantidade"
                                            >
                                              -
                                            </button>
                                            <input 
                                              type="number"
                                              min={1}
                                              value={r.desiredQty || 1}
                                              onChange={(e) => updateCartQty(r.cartKey || `${r.cod}-${r.filial}`, parseInt(e.target.value) || 1)}
                                              className="w-16 text-center text-[11px] font-black text-brand-red bg-brand-bg/60 dark:bg-black/50 border border-brand-red/30 rounded-lg py-0.5 px-1 focus:outline-none focus:ring-1 focus:ring-brand-red"
                                            />
                                            <button
                                              type="button"
                                              onClick={() => updateCartQty(r.cartKey || `${r.cod}-${r.filial}`, (r.desiredQty || 0) + 1)}
                                              className="w-5 h-5 rounded bg-brand-red/10 text-brand-red font-black text-xs hover:bg-brand-red hover:text-white transition-all flex items-center justify-center border border-brand-red/20 active:scale-95 cursor-pointer"
                                              title="Aumentar quantidade"
                                            >
                                              +
                                            </button>
                                          </div>
                                          <div className="text-[8px] font-mono text-brand-red/50 uppercase mt-0.5">Sug: {r.suggestedPurchase.toLocaleString()}</div>
                                        </td>
                                        <td className="px-4 py-2.5 text-center">
                                          <div className={`px-2 py-0.5 inline-block rounded text-[7px] font-black uppercase tracking-widest ${r.originReason?.includes('insuficiente') ? 'bg-orange-100 text-orange-600 border border-orange-200' : 'bg-brand-red/10 text-brand-red border border-brand-red/20'}`}>
                                            {r.originReason || r.statusSignal || 'Ruptura'}
                                          </div>
                                        </td>
                                        <td className="px-4 py-2.5 text-center">
                                          <button 
                                            onClick={() => removeFromCart(r.cartKey || `${r.cod}-${r.filial}`)}
                                            className="p-1.5 bg-brand-red/10 text-brand-red rounded border border-brand-red/20 hover:bg-brand-red hover:text-white transition-all shadow-sm"
                                            title="Remover item"
                                          >
                                            <X className="w-3 h-3" />
                                          </button>
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {viewMode === 'transfers' && (
          <div className="p-8 space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <div className="max-w-4xl mx-auto">
              {/* CARD: TRANSFERÊNCIA */}
              <div className="bg-brand-card status-saudavel border-2 border-brand-green/20 dark:border-brand-green/10 rounded-[2.5rem] p-8 shadow-soft flex flex-col min-h-[600px] hover:shadow-xl hover:border-brand-green/30 hover:shadow-brand-green/5 transition-all duration-300">
                <div className="flex justify-between items-start mb-8">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 bg-brand-green/10 rounded-2xl flex items-center justify-center border border-brand-green/20 shadow-lg glow-green">
                      <RefreshCcw className="w-6 h-6 text-brand-green" />
                    </div>
                    <div>
                      <h3 className="text-xl font-black text-brand-text-primary tracking-tight mb-1 uppercase">Solicitação de Transferência</h3>
                      <p className="text-[10px] text-brand-text-secondary font-black uppercase tracking-widest opacity-60">Equilíbrio de estoque entre unidades</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button 
                      onClick={() => {
                        if (transferItems.length === 0) {
                          toast.warning('Adicione transferências antes de exportar.');
                          return;
                        }
                        onExportExcel(transferItems, 'Transferencia');
                        recordOrderHistory('Transferencia', 'Excel', transferItems);
                        toast.success(`Transferências (${transferItems.length} itens) exportadas em Excel e salvas no histórico!`);
                      }}
                      className="flex items-center gap-2 px-3 py-2 bg-black/[0.03] dark:bg-white/[0.04] hover:bg-brand-blue/10 rounded-xl text-[9px] font-black text-brand-text-secondary hover:text-brand-blue uppercase tracking-widest transition-all border border-brand-border/30 dark:border-white/10 cursor-pointer"
                    >
                      <FileSpreadsheet className="w-4 h-4" /> EXCEL
                    </button>
                    <button 
                      onClick={() => {
                        if (transferItems.length === 0) {
                          toast.warning('Adicione transferências antes de exportar.');
                          return;
                        }
                        onExportPDF(transferItems, 'Transferencia');
                        recordOrderHistory('Transferencia', 'PDF', transferItems);
                        toast.success(`Transferências (${transferItems.length} itens) exportadas em PDF e salvas no histórico!`);
                      }}
                      className="flex items-center gap-2 px-3 py-2 bg-black/[0.03] dark:bg-white/[0.04] hover:bg-brand-red/10 rounded-xl text-[9px] font-black text-brand-text-secondary hover:text-brand-red uppercase tracking-widest transition-all border border-brand-border/30 dark:border-white/10 cursor-pointer"
                    >
                      <FileText className="w-4 h-4" /> PDF
                    </button>
                    <button 
                      onClick={onPrint}
                      className="flex items-center gap-2 px-3 py-2 bg-black/[0.03] dark:bg-white/[0.04] hover:bg-brand-purple/10 rounded-xl text-[9px] font-black text-brand-text-secondary hover:text-brand-purple uppercase tracking-widest transition-all border border-brand-border/30 dark:border-white/10 cursor-pointer"
                    >
                      <Printer className="w-4 h-4" /> IMPRIMIR
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowHistoryModal(true)}
                      className="flex items-center gap-2 px-3 py-2 bg-black/[0.03] dark:bg-white/[0.04] hover:bg-brand-green/10 rounded-xl text-[9px] font-black text-brand-text-secondary hover:text-brand-green uppercase tracking-widest transition-all border border-brand-border/30 dark:border-white/10 cursor-pointer"
                    >
                      <History className="w-4 h-4" /> HISTÓRICO
                    </button>
                    {transferItems.length > 0 && (
                      <button 
                        onClick={clearCartByMode}
                        className="flex items-center gap-2 px-3 py-2 bg-brand-red/5 hover:bg-brand-red/20 rounded-xl text-[9px] font-black text-brand-red uppercase tracking-widest transition-all border border-brand-red/20 ml-2 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" /> Limpar Todos
                      </button>
                    )}
                  </div>
                </div>

                {/* Indicador de Economia Gerada (Custo Evitado) no Topo das Transferências */}
                {transferItems.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6">
                    <div className="p-4 rounded-2xl bg-emerald-500/[0.08] border border-emerald-500/25">
                      <div className="text-[8px] font-black uppercase tracking-widest text-emerald-600 dark:text-emerald-400 font-mono">Economia de Caixa (Custo Evitado)</div>
                      <div className="text-lg font-black text-emerald-600 dark:text-emerald-400 font-mono mt-0.5 tabular-nums">
                        {cartEconomics.transferSavings > 0
                          ? formatFullCurrency(cartEconomics.transferSavings)
                          : `${cartEconomics.transferUnits.toLocaleString('pt-BR')} un.`}
                      </div>
                      <div className="text-[9px] text-brand-text-secondary font-bold">
                        {cartEconomics.transferUnits.toLocaleString('pt-BR')} un. supridas sem compra nova
                      </div>
                    </div>
                    <div className="p-4 rounded-2xl bg-amber-500/[0.08] border border-amber-500/25">
                      <div className="text-[8px] font-black uppercase tracking-widest text-amber-600 dark:text-amber-400 font-mono">Estoque Sem Giro Resgatado</div>
                      <div className="text-lg font-black text-amber-600 dark:text-amber-400 font-mono mt-0.5 tabular-nums">
                        {cartEconomics.semGiroUnits.toLocaleString('pt-BR')} un.
                      </div>
                      <div className="text-[9px] text-brand-text-secondary font-bold">
                        {cartEconomics.semGiroSavings > 0
                          ? `${formatFullCurrency(cartEconomics.semGiroSavings)} em itens parados`
                          : 'Reaproveitamento de estoque parado'}
                      </div>
                    </div>
                    <div className="p-4 rounded-2xl bg-brand-blue/[0.06] border border-brand-blue/20">
                      <div className="text-[8px] font-black uppercase tracking-widest text-brand-blue font-mono">Reserva Virtual Ativa</div>
                      <div className="text-lg font-black text-brand-blue font-mono mt-0.5 tabular-nums">
                        {Object.keys(reservedBySourceMap).length} {Object.keys(reservedBySourceMap).length === 1 ? 'origem' : 'origens'}
                      </div>
                      <div className="text-[9px] text-brand-text-secondary font-bold">
                        Saldos já abatidos nesta sessão
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex-1 overflow-auto max-h-[700px] space-y-6 pr-2 custom-scrollbar">
                  {Object.keys(groupedTransfers).length === 0 ? (
                    <div className="h-[400px] flex flex-col items-center justify-center p-10 text-center opacity-40">
                      <Package className="w-16 h-16 mb-4 text-brand-green animate-pulse" />
                      <p className="text-sm font-black uppercase tracking-widest">Nenhuma transferência vinculada</p>
                      <p className="text-[10px] mt-2 max-w-[250px]">Adicione itens na aba operacional ou use a automação inteligente.</p>
                    </div>
                  ) : (
                    (Object.entries(groupedTransfers) as [string, any[]][]).map(([destBranch, items]) => (
                      <div key={destBranch} className="bg-white dark:bg-brand-card border border-brand-border/40 dark:border-white/10 rounded-3xl overflow-hidden hover:border-brand-green/30 transition-all shadow-sm">
                        <div className="px-6 py-4 bg-brand-green/5 border-b border-brand-border/30 flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 bg-brand-green/10 rounded-xl flex items-center justify-center border border-brand-green/20">
                              <MapPin className="w-4 h-4 text-brand-green" />
                            </div>
                            <div>
                              <h4 className="text-[12px] font-black text-brand-text-primary uppercase tracking-tight flex items-center gap-2">
                                <span>Destino: {destBranch}</span>
                                <span className="px-1.5 py-0.5 rounded bg-brand-blue/10 text-brand-blue text-[8px] font-black uppercase">
                                  {getRegionLabel(getBranchRegion(destBranch))}
                                </span>
                              </h4>
                              <p className="text-[9px] text-brand-text-secondary font-bold opacity-60 uppercase">{items.length} itens prontos para separação</p>
                            </div>
                          </div>
                          <TransferStatusBadge label="Aguardando Separação" />
                        </div>
                        
                        <div className="p-4">
                          <table className="w-full text-left border-collapse">
                            <thead>
                              <tr>
                                <th className="px-4 py-2 text-[8px] font-black uppercase tracking-widest text-brand-text-secondary border-b border-brand-border/10">Item</th>
                                <th className="px-4 py-2 text-[8px] font-black uppercase tracking-widest text-brand-text-secondary border-b border-brand-border/10 text-center">Origem</th>
                                <th className="px-4 py-2 text-[8px] font-black uppercase tracking-widest text-brand-text-secondary border-b border-brand-border/10 text-center font-mono">Saldo Origem</th>
                                <th className="px-4 py-2 text-[8px] font-black uppercase tracking-widest text-brand-text-secondary border-b border-brand-border/10 text-center font-mono">Saldo Destino</th>
                                <th className="px-4 py-2 text-[8px] font-black uppercase tracking-widest text-brand-text-secondary border-b border-brand-border/10 text-center">Qtd</th>
                                <th className="px-4 py-2 text-[8px] font-black uppercase tracking-widest text-brand-text-secondary border-b border-brand-border/10 text-center">Ação</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-brand-border/30 dark:divide-white/5">
                              {items.map((r: any, idx: number) => (
                                <tr key={`${r.cod}-${r.filial}-${idx}`} className="hover:bg-brand-hover/40 transition-colors group">
                                  <td className="px-4 py-3">
                                    <div className="text-[10px] font-black text-brand-text-primary uppercase group-hover:text-brand-blue transition-colors line-clamp-1 truncate max-w-[200px]">{r.desc}</div>
                                    <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                      <span className="text-[8px] font-mono text-brand-text-secondary opacity-60">#{r.cod}</span>
                                      {r.isSourceSemGiro && (
                                        <span className="px-1.5 py-0.2 rounded bg-brand-green text-white text-[7px] font-black uppercase">
                                          SEM GIRO NA ORIGEM
                                        </span>
                                      )}
                                      {r.estimatedSavings > 0 && (
                                        <span className="text-[8px] font-mono font-bold text-emerald-600 dark:text-emerald-400">
                                          Econ. {formatFullCurrency(r.estimatedSavings)}
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  <td className="px-4 py-3 text-center">
                                    <button 
                                      onClick={() => {
                                        const originalItem = cartItems[r.cartKey || `${r.cod}-${r.filial}`]?.item || r;
                                        const baseKey = `${originalItem.cod}-${originalItem.filial}`;
                                        const otherCartEntries: typeof cartItems = {};
                                        Object.entries(cartItems).forEach(([k, v]) => {
                                          if (k !== baseKey && !k.startsWith(`${baseKey}-`)) {
                                            otherCartEntries[k] = v;
                                          }
                                        });
                                        const reservedOthers = computeReservedBySourceMap(otherCartEntries);
                                        const donorOptions = getDonorOptionsForItem(originalItem, data?.inventoryRecords || [], reservedOthers, filterAno, true);
                                        setTransferSelection({ item: originalItem, qty: r.desiredQty, donorOptions });
                                      }}
                                      className="px-2 py-0.5 bg-brand-green/10 text-brand-green text-[8px] font-black rounded border border-brand-green/20 uppercase hover:bg-brand-green hover:text-white transition-all flex items-center gap-1 mx-auto cursor-pointer"
                                    >
                                      {cleanFilialName(r.sourceFilial)} ({getRegionLabel(r.sourceRegion)}) <Search className="w-2.5 h-2.5" />
                                    </button>
                                  </td>
                                  <td className="px-4 py-3 text-center font-mono font-black text-[11px] text-brand-text-primary dark:text-white">
                                    {(r.sourceSaldo || 0).toLocaleString('pt-BR')}
                                  </td>
                                  <td className="px-4 py-3 text-center font-mono font-black text-[11px] text-brand-blue">
                                    {(r.saldo || 0).toLocaleString('pt-BR')}
                                  </td>
                                  <td className="px-4 py-3 text-center">
                                    <div className="flex items-center justify-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => updateCartQty(r.cartKey || `${r.cod}-${r.filial}`, Math.max(1, (r.desiredQty || 1) - 1))}
                                        className="w-5 h-5 rounded bg-brand-green/10 text-brand-green font-black text-xs hover:bg-brand-green hover:text-white transition-all flex items-center justify-center border border-brand-green/20 active:scale-95 cursor-pointer"
                                        title="Diminuir quantidade"
                                      >
                                        -
                                      </button>
                                      <input 
                                        type="number"
                                        min={1}
                                        value={r.desiredQty || 1}
                                        onChange={(e) => updateCartQty(r.cartKey || `${r.cod}-${r.filial}`, parseInt(e.target.value) || 1)}
                                        className="w-16 text-center text-[11px] font-black text-brand-green bg-brand-bg/60 dark:bg-black/50 border border-brand-green/30 rounded-lg py-0.5 px-1 focus:outline-none focus:ring-1 focus:ring-brand-green"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => updateCartQty(r.cartKey || `${r.cod}-${r.filial}`, (r.desiredQty || 0) + 1)}
                                        className="w-5 h-5 rounded bg-brand-green/10 text-brand-green font-black text-xs hover:bg-brand-green hover:text-white transition-all flex items-center justify-center border border-brand-green/20 active:scale-95 cursor-pointer"
                                        title="Aumentar quantidade"
                                      >
                                        +
                                      </button>
                                    </div>
                                  </td>
                                  <td className="px-4 py-3 text-center">
                                    <button 
                                      onClick={() => removeFromCart(r.cartKey || `${r.cod}-${r.filial}`)}
                                      className="p-1.5 bg-brand-red/10 text-brand-red rounded border border-brand-red/20 hover:bg-brand-red hover:text-white transition-all"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        
                        <div className="px-6 py-3 bg-black/[0.03] dark:bg-white/[0.02] border-t border-brand-border/30 dark:border-white/5 flex justify-end">
                            <button 
                              className="px-4 py-1.5 bg-brand-green text-white text-[9px] font-black rounded-xl uppercase tracking-widest hover:brightness-110 active:scale-95 transition-all shadow-lg shadow-brand-green/20 flex items-center gap-2"
                              onClick={() => {
                                setSeparationModal({ isOpen: true, destBranch, email: '', phone: '' });
                              }}
                            >
                              <ShieldCheck className="w-3.5 h-3.5" /> Confirmar Separação
                            </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

              {viewMode === 'standard' && (
                <>
                  {viewType === 'grid' ? (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4 p-6 bg-brand-bg">
                  {(pageSize === 'all' ? actionFilteredData.slice(0, 120) : actionFilteredData).map((r_raw: any, idx: number) => {
                    const r = r_raw;
                    const transferInfo = getTransferFiliais(r);
                    const isCritical = r.statusSignal === 'RUPTURA' || (r.curva === 'A' && r.coverage < 1);
                    const s = r.statusSignal;
                    const label = CRIT_LABELS[s] || s;
                    const color = CRIT_COLORS[s] || '#cbd5e1';
                    
                    // Determine logic-based action labels
                    const needsPurchase = r.saldo <= 0 && r.total_mov > 5;
                    const isTransferable = r.saldo <= 0 && transferableMap[r.cod]?.some(opt => opt.filial !== r.filial.split(' - ')[0] && opt.saldo > 0);
                    const isDeadStock = r.saldo > 0 && r.total_mov === 0;
                    const isExcess = r.statusSignal === 'ESTOQUE_ALTO';

                    return (
                      <div 
                        key={`${r.cod}-${r.filial}-${idx}`} 
                        onClick={() => setSelectedItem(r)}
                        className="group relative bg-brand-card dark:bg-brand-card border border-brand-border dark:border-white/5 rounded-[2rem] overflow-hidden hover:border-brand-blue/40 dark:hover:border-brand-blue/30 transition-colors duration-200 cursor-pointer shadow-md hover:shadow-xl flex flex-col h-full"
                      >
                        {/* Status Bar at the top */}
                        <div className="h-1.5 w-full flex">
                          <div className="h-full flex-1" style={{ backgroundColor: color }} />
                          <div className="h-full w-24 bg-brand-border/30 dark:bg-white/5" />
                        </div>

                        <div className="p-6 flex-1 flex flex-col">
                          <div className="flex justify-between items-start mb-4">
                            <div className="flex flex-col gap-1.5">
                              <div className="flex items-center gap-2">
                                <span className={`px-2 py-0.5 rounded-lg font-black text-[9px] tracking-widest transition-all ${
                                  r.curva === 'A' ? 'bg-brand-purple/10 text-brand-purple border border-brand-purple/20' :
                                  r.curva === 'B' ? 'bg-brand-blue/10 text-brand-blue border border-brand-blue/20' :
                                  'bg-brand-bg/40 dark:bg-white/5 text-brand-text-secondary border border-brand-border/50'
                                }`}>
                                  CURVA {r.curva}
                                </span>
                                <span className="font-mono text-[9px] text-brand-text-secondary font-medium opacity-40">
                                  #{r.cod}
                                </span>
                                {r.num_cat_fab && (
                                  <span className="font-mono text-[9px] font-semibold text-brand-blue bg-brand-blue/10 px-1.5 py-0.5 rounded border border-brand-blue/20" title="N° Catálogo Fabricante">
                                    Cat: {r.num_cat_fab}
                                  </span>
                                )}
                              </div>
                              <h4 className="text-[14px] font-bold text-brand-text-primary leading-snug break-words h-auto group-hover:text-brand-blue transition-colors select-all" title={r.desc}>
                                {r.desc}
                              </h4>
                            </div>
                            
                            <div 
                              className="shrink-0 flex flex-col items-end"
                            >
                              <StatusPill status={r.statusSignal} theme={theme} />
                              <span className="text-[8px] font-black text-brand-text-secondary uppercase tracking-tighter opacity-70 mt-1">
                                {filters.criterio === 'TRANSFERENCIA' 
                                  ? `${transferInfo.originName} → ${transferInfo.destName}`
                                  : cleanFilialName(r.filial)}
                              </span>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-3 mb-6">
                            {filters.criterio === 'TRANSFERENCIA' ? (
                              <>
                                <div className="p-3 rounded-2xl bg-brand-bg/50 dark:bg-black/40 border border-brand-border/30 dark:border-white/5 flex flex-col relative overflow-hidden group/item">
                                  <span className="text-[8px] font-bold text-brand-text-secondary uppercase tracking-widest mb-1.5 opacity-60">Origem: {transferInfo.originName}</span>
                                  <div className="flex items-baseline gap-1 relative z-10">
                                    <span className="text-[16px] font-black tracking-tighter text-brand-text-primary">
                                      {transferInfo.originSaldo.toLocaleString()}
                                    </span>
                                    <span className="text-[9px] font-medium text-brand-text-secondary uppercase font-mono opacity-40">{r.un}</span>
                                  </div>
                                </div>
                                <div className="p-3 rounded-2xl bg-brand-bg/50 dark:bg-black/40 border border-brand-border/30 dark:border-white/5 flex flex-col relative overflow-hidden group/item">
                                  <span className="text-[8px] font-bold text-brand-blue uppercase tracking-widest mb-1.5 opacity-60">Destino: {transferInfo.destName}</span>
                                  <div className="flex items-baseline gap-1 relative z-10">
                                    <span className="text-[16px] font-black tracking-tighter text-brand-blue">
                                      {r.recommendedTransferQty.toLocaleString()}
                                    </span>
                                    <span className="text-[9px] font-medium text-brand-text-secondary uppercase font-mono opacity-40">{r.un}</span>
                                  </div>
                                </div>
                              </>
                            ) : filters.criterio === 'COMPRA' ? (
                              <>
                                <div className="p-3 rounded-2xl bg-brand-bg/50 dark:bg-black/40 border border-brand-border/30 dark:border-white/5 flex flex-col relative overflow-hidden group/item">
                                  <span className="text-[8px] font-bold text-brand-text-secondary uppercase tracking-widest mb-1.5 opacity-60">Saldo ({cleanFilialName(r.filial)})</span>
                                  <div className="flex items-baseline gap-1 relative z-10">
                                    <span className={`text-[18px] font-black tracking-tighter ${r.saldo <= 0 ? 'text-brand-red' : 'text-brand-text-primary'}`}>
                                      {r.saldo.toLocaleString()}
                                    </span>
                                    <span className="text-[9px] font-medium text-brand-text-secondary uppercase font-mono opacity-40">{r.un}</span>
                                  </div>
                                </div>
                                <div className="p-3 rounded-2xl bg-brand-bg/50 dark:bg-black/40 border border-brand-border/30 dark:border-white/5 flex flex-col relative overflow-hidden group/item">
                                  <span className="text-[8px] font-bold text-brand-red uppercase tracking-widest mb-1.5 opacity-60">Sugestão Compra</span>
                                  <div className="flex items-baseline gap-1 relative z-10">
                                    <span className="text-[18px] font-black tracking-tighter text-brand-red">
                                      {r.suggestedPurchase.toLocaleString()}
                                    </span>
                                    <span className="text-[9px] font-medium text-brand-text-secondary uppercase font-mono opacity-40">{r.un}</span>
                                  </div>
                                </div>
                              </>
                            ) : (
                              <>
                                <div className="p-3 rounded-2xl bg-brand-bg/50 dark:bg-black/40 border border-brand-border/30 dark:border-white/5 flex flex-col relative overflow-hidden group/item">
                                  <div className="absolute top-0 right-0 w-8 h-8 bg-brand-text-secondary/5 -mr-4 -mt-4 rounded-full group-hover/item:scale-150 transition-transform" />
                                  <span className="text-[8px] font-bold text-brand-text-secondary uppercase tracking-widest mb-1.5 opacity-60">Saldo Atual</span>
                                  <div className="flex items-baseline gap-1 relative z-10">
                                    <span className={`text-[18px] font-black tracking-tighter ${r.saldo <= 0 ? 'text-brand-red' : 'text-brand-text-primary'}`}>
                                      {r.saldo.toLocaleString()}
                                    </span>
                                    <span className="text-[9px] font-medium text-brand-text-secondary uppercase font-mono opacity-40">{r.un}</span>
                                  </div>
                                </div>
                                <div className="p-3 rounded-2xl bg-brand-bg/50 dark:bg-black/40 border border-brand-border/30 dark:border-white/5 flex flex-col relative overflow-hidden group/item">
                                  <div className="absolute top-0 right-0 w-8 h-8 bg-brand-blue/5 -mr-4 -mt-4 rounded-full group-hover/item:scale-150 transition-transform" />
                                  <span className="text-[8px] font-bold text-brand-text-secondary uppercase tracking-widest mb-1.5 opacity-60">Movim. 12M</span>
                                  <div className="flex items-baseline gap-1 relative z-10">
                                    <span className="text-[18px] font-black tracking-tighter text-brand-blue">
                                      {Math.round(r.total_mov).toLocaleString()}
                                    </span>
                                  </div>
                                </div>
                              </>
                            )}
                          </div>

                          {/* Quick Badges */}
                          <div className="flex flex-wrap gap-2 mb-6">
                            {needsPurchase && (
                              <div className="flex items-center gap-1.5 bg-brand-orange/5 text-brand-orange text-[8px] font-black px-2.5 py-1 rounded-lg uppercase border border-brand-orange/10">
                                <div className="w-1 h-1 rounded-full bg-brand-orange animate-pulse" />
                                <ShoppingCart className="w-3 h-3" /> Compra
                              </div>
                            )}
                            {isTransferable && (
                              <div className="flex items-center gap-1.5 bg-brand-green/5 text-brand-green text-[8px] font-black px-2.5 py-1 rounded-lg uppercase border border-brand-green/10">
                                <div className="w-1 h-1 rounded-full bg-brand-green animate-pulse" />
                                <ArrowRightLeft className="w-3 h-3" /> Transferência
                              </div>
                            )}
                            {isDeadStock && (
                              <div className="flex items-center gap-1.5 bg-brand-bg/40 dark:bg-black/40 text-brand-text-secondary text-[8px] font-black px-2.5 py-1 rounded-lg uppercase border border-brand-border/30 dark:border-white/5">
                                <Ghost className="w-3 h-3" /> Estoque Parado
                              </div>
                            )}
                            {isExcess && (
                              <div className="flex items-center gap-1.5 bg-brand-purple/5 text-brand-purple text-[8px] font-black px-2.5 py-1 rounded-lg uppercase border border-brand-purple/10">
                                <TrendingDown className="w-3 h-3" /> Excesso
                              </div>
                            )}
                          </div>

                          {/* Transfer Section if available */}
                          {(transferableMap[r.cod] || []).filter(opt => opt.filial !== r.filial.split(' - ')[0] && opt.saldo > 0).length > 0 && (
                            <div className="mb-6">
                              <span className="text-[8px] font-bold text-brand-text-secondary uppercase tracking-[0.2em] mb-3 block opacity-50">Transferir de:</span>
                              <div className="flex flex-wrap gap-2">
                                {(transferableMap[r.cod] || [])
                                  .filter(opt => opt.filial !== r.filial.split(' - ')[0] && opt.saldo > 0)
                                  .slice(0, 4)
                                  .map((opt, i) => {
                                    const isSelected = cartItems[`${r.cod}-${r.filial}`]?.sourceFilial === opt.filial || cartItems[`${r.cod}-${r.filial}-${opt.filial.split(' - ')[0]}`]?.sourceFilial === opt.filial;
                                    return (
                                      <button 
                                        key={i} 
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          addToCart(r, desiredQtys[`${r.cod}-${r.filial}`] ?? r.suggestedPurchase, opt.filial);
                                        }}
                                        className={`px-2.5 py-1.5 text-[8px] font-bold rounded-xl border transition-all flex items-center gap-2 group/btn ${
                                          isSelected 
                                            ? 'bg-brand-green text-white border-brand-green shadow-md shadow-brand-green/20' 
                                            : opt.total_mov === 0 
                                              ? 'bg-brand-green/5 text-brand-green border border-brand-green/10 dark:border-brand-green/20 hover:bg-brand-green hover:text-white' 
                                              : 'bg-brand-bg/40 dark:bg-black/40 text-brand-text-primary border border-brand-border dark:border-white/5 hover:border-brand-blue hover:text-brand-blue'
                                        }`}
                                      >
                                        <span className="tracking-tight">{opt.filial}</span>
                                        <div className={`w-1 h-1 rounded-full ${isSelected ? 'bg-white' : opt.total_mov === 0 ? 'bg-brand-green' : 'bg-brand-blue'}`} />
                                      </button>
                                    );
                                  })}
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Action Footer */}
                        <div className="px-6 py-4 bg-brand-bg/30 dark:bg-black/20 border-t border-brand-border dark:border-white/5 flex items-center justify-between gap-4 mt-auto" onClick={e => e.stopPropagation()}>
                          <div className="flex flex-col gap-1">
                            <span className="text-[8px] font-bold text-brand-text-secondary uppercase tracking-widest opacity-60">Qtd.</span>
                            <div className="relative group/input">
                              <input 
                                type="number"
                                className="w-[84px] bg-brand-bg/50 dark:bg-black/40 border border-brand-border dark:border-white/5 rounded-xl px-3 py-1.5 text-[12px] font-black text-brand-text-primary dark:text-white focus:border-brand-blue outline-none transition-colors shadow-sm"
                                value={desiredQtys[`${r.cod}-${r.filial}`] ?? r.suggestedPurchase}
                                onChange={(e) => {
                                  const val = parseInt(e.target.value) || 0;
                                  const key = `${r.cod}-${r.filial}`;
                                  setDesiredQtys(prev => ({ ...prev, [key]: val }));
                                }}
                              />
                            </div>
                          </div>

                          {isItemInCart(r.cod, r.filial) ? (
                            <button 
                              className="flex-1 bg-brand-red text-white h-10 rounded-2xl text-[10px] font-black uppercase tracking-widest hover:brightness-110 active:scale-95 transition-all flex items-center justify-center gap-2 shadow-lg shadow-brand-red/20"
                              onClick={() => removeFromCart(`${r.cod}-${r.filial}`)}
                            >
                              <X className="w-4 h-4" /> Remover
                            </button>
                          ) : (
                            <button 
                              className="flex-1 bg-brand-blue text-white h-10 rounded-2xl text-[10px] font-black uppercase tracking-widest hover:brightness-110 active:scale-95 transition-all flex items-center justify-center gap-2 shadow-lg shadow-brand-blue/20"
                              onClick={() => {
                                  if (filters.criterio === 'TRANSFERENCIA') {
                                    addToCart(r, desiredQtys[`${r.cod}-${r.filial}`] ?? r.recommendedTransferQty, r.transferIdealFilial);
                                  } else {
                                    // Aciona alerta inteligente se houver sobra disponível na rede antes da compra
                                    addToCart(r, desiredQtys[`${r.cod}-${r.filial}`] ?? r.suggestedPurchase, undefined, false);
                                  }
                              }}
                            >
                              <ShoppingCart className="w-4 h-4" /> Adicionar
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="p-4 bg-black/[0.02]">
                  {/* Toolbar de Controle de Virtualização & Capacidade */}
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-3 px-2">
                    <div className="flex items-center gap-2">
                      <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-brand-blue/10 border border-brand-blue/20 text-brand-blue font-bold text-[10px]">
                        <Zap className="w-3.5 h-3.5 text-brand-blue animate-pulse" />
                        <span>DOM Virtualizado: <strong className="font-mono text-brand-text-primary">{virtualScroll.renderedCount}</strong> de <strong className="font-mono text-brand-text-primary">{actionFilteredData.length.toLocaleString()}</strong> linhas ativas no DOM</span>
                      </div>
                      <span className="text-[10px] text-brand-text-secondary opacity-60 hidden md:inline">
                        (Apenas linhas visíveis no visor são renderizadas para fluidez máxima)
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-[10px]">
                      <span className="text-brand-text-secondary font-black uppercase tracking-wider text-[9px]">Linhas:</span>
                      <div className="inline-flex p-0.5 rounded-xl bg-brand-bg/60 dark:bg-black/40 border border-brand-border shadow-xs">
                        {[50, 80, 200, 500].map(sz => (
                          <button
                            key={sz}
                            onClick={() => {
                              setPageSize(sz);
                              setPage(0);
                            }}
                            className={`px-2.5 py-1 rounded-lg font-black text-[9px] uppercase transition-all ${
                              pageSize === sz 
                                ? 'bg-brand-blue text-white shadow-xs' 
                                : 'text-brand-text-secondary hover:text-brand-text-primary'
                            }`}
                          >
                            {sz}
                          </button>
                        ))}
                        <button
                          onClick={() => {
                            setPageSize('all');
                            setPage(0);
                          }}
                          className={`px-2.5 py-1 rounded-lg font-black text-[9px] uppercase transition-all flex items-center gap-1 ${
                            pageSize === 'all' 
                              ? 'bg-brand-purple text-white shadow-xs' 
                              : 'text-brand-text-secondary hover:text-brand-purple'
                          }`}
                          title="Carregar todos os itens com rolagem virtualizada contínua"
                        >
                          <Sparkles className="w-3 h-3" /> Todas ({processedPredictions.length.toLocaleString()})
                        </button>
                      </div>

                      {virtualScroll.scrollTop > 200 && (
                        <button
                          onClick={() => virtualScroll.scrollToTop()}
                          className="px-2.5 py-1 rounded-xl bg-brand-bg hover:bg-brand-hover border border-brand-border text-brand-text-secondary hover:text-brand-blue font-bold text-[9px] transition-all flex items-center gap-1 shadow-xs"
                          title="Voltar ao início da tabela"
                        >
                          ↑ Topo
                        </button>
                      )}
                    </div>
                  </div>

                  <div 
                    ref={virtualScroll.containerRef}
                    className="overflow-auto max-h-[640px] rounded-2xl border border-brand-border/30 shadow-inner bg-brand-card/40 dark:bg-black/20 custom-scrollbar relative"
                  >
                    <table className="w-full text-left text-xs border-separate border-spacing-0">
                      <thead className="sticky top-0 z-20 bg-brand-container shadow-xs">
                        <tr className="bg-black/5 dark:bg-white/5">
                          <th onClick={() => toggleSort('cod')} className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary font-mono sticky top-0 bg-brand-container cursor-pointer hover:text-brand-blue select-none whitespace-nowrap">Cód{renderSortIcon('cod')}</th>
                          <th onClick={() => toggleSort('desc')} className="px-6 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary font-mono sticky top-0 bg-brand-container cursor-pointer hover:text-brand-blue select-none whitespace-nowrap">Item / Descrição{renderSortIcon('desc')}</th>
                          {filters.criterio === 'TRANSFERENCIA' ? (
                            <>
                              <th className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono sticky top-0 bg-brand-container">Filial Origem</th>
                              <th className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-right font-mono sticky top-0 bg-brand-container">Saldo Origem</th>
                              <th className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono sticky top-0 bg-brand-container">Filial Destino</th>
                              <th className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-right font-mono sticky top-0 bg-brand-container">Saldo Destino</th>
                              <th onClick={() => toggleSort('recommendedTransferQty')} className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono sticky top-0 bg-brand-container cursor-pointer hover:text-brand-blue select-none whitespace-nowrap">Qtd. Recomendada{renderSortIcon('recommendedTransferQty')}</th>
                              <th className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono sticky top-0 bg-brand-container">Qtd. Desejada</th>
                              <th className="px-6 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary font-mono sticky top-0 bg-brand-container">Status / Justificativa</th>
                            </>
                          ) : filters.criterio === 'COMPRA' ? (
                            <>
                              <th onClick={() => toggleSort('filial')} className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary font-mono sticky top-0 bg-brand-container cursor-pointer hover:text-brand-blue select-none whitespace-nowrap">Filial{renderSortIcon('filial')}</th>
                              <th onClick={() => toggleSort('saldo')} className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-right font-mono sticky top-0 bg-brand-container cursor-pointer hover:text-brand-blue select-none whitespace-nowrap">Saldo{renderSortIcon('saldo')}</th>
                              <th onClick={() => toggleSort('total_mov')} className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-right font-mono sticky top-0 bg-brand-container cursor-pointer hover:text-brand-blue select-none whitespace-nowrap">Mvto 12M{renderSortIcon('total_mov')}</th>
                              <th onClick={() => toggleSort('media')} className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-right font-mono sticky top-0 bg-brand-container cursor-pointer hover:text-brand-blue select-none whitespace-nowrap">Méd. Mes{renderSortIcon('media')}</th>
                              <th onClick={() => toggleSort('curva')} className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono sticky top-0 bg-brand-container cursor-pointer hover:text-brand-blue select-none whitespace-nowrap">Curva{renderSortIcon('curva')}</th>
                              <th className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono sticky top-0 bg-brand-container">Status</th>
                              <th onClick={() => toggleSort('suggestedPurchase')} className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono sticky top-0 bg-brand-container cursor-pointer hover:text-brand-blue select-none whitespace-nowrap">Qtd. Sugerida Compra{renderSortIcon('suggestedPurchase')}</th>
                              <th className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono sticky top-0 bg-brand-container">Qtd. Desejada</th>
                              <th className="px-6 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary font-mono sticky top-0 bg-brand-container">Status / Justificativa</th>
                            </>
                          ) : (
                            <>
                              <th onClick={() => toggleSort('filial')} className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary font-mono sticky top-0 bg-brand-container cursor-pointer hover:text-brand-blue select-none whitespace-nowrap">Filial{renderSortIcon('filial')}</th>
                              <th onClick={() => toggleSort('saldo')} className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-right font-mono sticky top-0 bg-brand-container cursor-pointer hover:text-brand-blue select-none whitespace-nowrap">Saldo{renderSortIcon('saldo')}</th>
                              <th onClick={() => toggleSort('total_mov')} className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-right font-mono sticky top-0 bg-brand-container cursor-pointer hover:text-brand-blue select-none whitespace-nowrap">Mvto 12M{renderSortIcon('total_mov')}</th>
                              <th onClick={() => toggleSort('media')} className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-right font-mono sticky top-0 bg-brand-container cursor-pointer hover:text-brand-blue select-none whitespace-nowrap">Méd. Mes{renderSortIcon('media')}</th>
                              <th onClick={() => toggleSort('curva')} className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono sticky top-0 bg-brand-container cursor-pointer hover:text-brand-blue select-none whitespace-nowrap">Curva{renderSortIcon('curva')}</th>
                              <th className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono sticky top-0 bg-brand-container">Status</th>
                              <th onClick={() => toggleSort('transferBalance')} className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-right font-mono sticky top-0 bg-brand-container cursor-pointer hover:text-brand-blue select-none whitespace-nowrap">Disponível Tranf.{renderSortIcon('transferBalance')}</th>
                              <th className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center font-mono sticky top-0 bg-brand-container">Qtd. Desejada</th>
                              <th className="px-6 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary font-mono sticky top-0 bg-brand-container">Onde Encontrar / Seleção</th>
                            </>
                          )}
                          <th className="px-4 py-4 border-b border-brand-border text-[9px] uppercase font-black tracking-widest text-brand-text-secondary text-center whitespace-nowrap font-mono sticky top-0 bg-brand-container">Ação</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-brand-border">
                        {virtualScroll.topSpacerHeight > 0 && (
                          <tr 
                            style={{ height: `${virtualScroll.topSpacerHeight}px` }} 
                            aria-hidden="true" 
                            className="pointer-events-none select-none border-0"
                          >
                            <td 
                              colSpan={filters.criterio === 'TRANSFERENCIA' ? 10 : 12} 
                              style={{ height: `${virtualScroll.topSpacerHeight}px`, padding: 0, border: 0 }} 
                            />
                          </tr>
                        )}
                        {actionFilteredData.length === 0 ? (
                          <tr>
                            <td colSpan={filters.criterio === 'TRANSFERENCIA' ? 10 : 12} className="px-6 py-12 text-center text-brand-text-secondary font-medium">
                              Nenhum item localizado com os filtros selecionados.
                            </td>
                          </tr>
                        ) : (
                          actionFilteredData.slice(virtualScroll.startIndex, virtualScroll.endIndex).map((r: any, relativeIdx: number) => {
                            const idx = virtualScroll.startIndex + relativeIdx;
                          const color = CRIT_COLORS[r.statusSignal] || '#cbd5e1';
                          
                          // Clean filial name
                          const cleanFilial = cleanFilialName(r.filial);
                          const transferInfo = getTransferFiliais(r);
                          const rowKey = `${r.cod}-${r.filial}`;
                          const recentBadge = recentOrderedSkuMap.get(rowKey);

                          // Get transfer options (excluding current filial)
                          const others = (transferableMap[r.cod] || [])
                            .filter(opt => opt.filial !== r.filial.split(' - ')[0] && opt.saldo > 0);
                          
                          const totalOthers = others.reduce((acc, curr) => acc + curr.saldo, 0);

                          return (
                            <tr 
                              key={`${r.cod}-${r.filial}-${idx}`} 
                              onClick={() => setSelectedItem(r)}
                              className="hover:bg-brand-blue/[0.03] transition-colors cursor-pointer group"
                            >
                                <td className="px-4 py-3">
                                  <div className="text-[10px] font-black text-brand-blue font-mono">#{r.cod}</div>
                                </td>
                                <td className="px-6 py-3">
                                  <div className="text-[11px] font-black text-brand-text-primary group-hover:text-brand-blue transition-colors break-words select-all" title={r.desc}>{r.desc}</div>
                                  {recentBadge && (
                                    <span
                                      className="inline-block mt-1 px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-[8px] font-black uppercase tracking-wider"
                                      title={`Já incluído em ${recentBadge.type === 'Compra' ? 'Compra' : 'Transferência'} (${recentBadge.qty} un.)`}
                                    >
                                      {recentBadge.daysAgo === 0 ? 'Pedido hoje' : `Pedido há ${recentBadge.daysAgo}d`}
                                    </span>
                                  )}
                                </td>
                                {filters.criterio === 'TRANSFERENCIA' ? (
                                  <>
                                    <td className="px-4 py-3 text-center">
                                      <div className="text-[9px] font-black text-brand-text-primary uppercase tracking-tight">
                                        {transferInfo.originName}
                                      </div>
                                    </td>
                                    <td className="px-4 py-3 text-right">
                                      <span className="font-black text-[11px] text-brand-text-primary">
                                        {transferInfo.originSaldo.toLocaleString()}
                                      </span>
                                    </td>
                                    <td className="px-4 py-3 text-center">
                                      <div className="text-[9px] font-black text-brand-blue uppercase tracking-tight">
                                        {transferInfo.destName}
                                      </div>
                                    </td>
                                    <td className="px-4 py-3 text-right">
                                      <span className="font-black text-[11px] text-brand-text-primary">
                                        {transferInfo.destSaldo.toLocaleString()}
                                      </span>
                                    </td>
                                    <td className="px-4 py-3 text-center">
                                      <div className="px-2 py-1 bg-brand-orange/10 text-brand-orange text-[11px] font-black rounded border border-brand-orange/20">
                                        {r.recommendedTransferQty}
                                      </div>
                                    </td>
                                    <td className="px-4 py-3 text-center" onClick={(e) => e.stopPropagation()}>
                                      <input 
                                        type="number"
                                        className="w-16 bg-brand-bg/50 dark:bg-black/40 border border-brand-border dark:border-white/5 rounded-xl px-2 py-1 text-[11px] font-black text-center text-brand-text-primary dark:text-white focus:border-brand-blue outline-none transition-colors shadow-inner"
                                        value={desiredQtys[`${r.cod}-${r.filial}`] ?? r.recommendedTransferQty}
                                        onChange={(e) => {
                                          const val = parseInt(e.target.value) || 0;
                                          const key = `${r.cod}-${r.filial}`;
                                          setDesiredQtys(prev => ({ ...prev, [key]: val }));
                                        }}
                                      />
                                    </td>
                                    <td className="px-6 py-3">
                                      <div className="space-y-1.5 leading-tight">
                                        <TransferStatusBadge label={r.transferStatusLabel} />
                                        <div className="text-[10px] font-semibold text-brand-text-secondary italic max-w-[200px]">
                                          {r.transferJustification}
                                        </div>
                                      </div>
                                    </td>
                                  </>
                                ) : filters.criterio === 'COMPRA' ? (
                                  <>
                                    <td className="px-4 py-3">
                                      <div className="text-[9px] font-black text-brand-text-primary uppercase tracking-tight group-hover:text-brand-blue transition-colors">
                                        {cleanFilial}
                                      </div>
                                    </td>
                                    <td className="px-4 py-3 text-right">
                                      <span className={`font-black text-[11px] ${r.saldo <= 0 ? 'text-brand-red' : 'text-brand-text-primary'}`}>{r.saldo.toLocaleString()}</span>
                                      <span className="ml-1 text-[7px] font-black text-brand-text-secondary opacity-50 uppercase font-mono">{r.un}</span>
                                    </td>
                                    <td className="px-4 py-3 text-right font-black text-brand-text-primary/80">{Math.round(r.total_mov).toLocaleString()}</td>
                                    <td className="px-4 py-3 text-right font-black text-brand-blue">{(r.total_mov / 12).toFixed(1)}</td>
                                    <td className="px-4 py-3 text-center">
                                      <span className={`px-2 py-0.5 rounded text-[8px] font-black ${
                                          r.curva === 'A' ? 'bg-brand-purple/10 text-brand-purple border border-brand-purple/20' :
                                          r.curva === 'B' ? 'bg-brand-blue/10 text-brand-blue border border-brand-blue/20' :
                                          'bg-brand-bg border border-brand-border text-brand-text-secondary'
                                      }`}>{r.curva}</span>
                                    </td>
                                    <td className="px-4 py-3 text-center">
                                      <StatusPill status={r.statusSignal} theme={theme} />
                                    </td>
                                    <td className="px-4 py-3 text-center font-black text-brand-red text-[11px]">
                                      <span className="px-2 py-1 bg-brand-red/10 text-brand-red rounded border border-brand-red/20 font-black">
                                        {r.suggestedPurchase.toLocaleString()}
                                      </span>
                                    </td>
                                    <td className="px-4 py-3 text-center" onClick={(e) => e.stopPropagation()}>
                                      <input 
                                        type="number"
                                        className="w-16 bg-brand-bg/50 dark:bg-black/40 border border-brand-border dark:border-white/5 rounded-xl px-2 py-1 text-[11px] font-black text-center text-brand-text-primary dark:text-white focus:border-brand-blue outline-none transition-colors shadow-inner"
                                        value={desiredQtys[`${r.cod}-${r.filial}`] ?? r.suggestedPurchase}
                                        onChange={(e) => {
                                          const val = parseInt(e.target.value) || 0;
                                          const key = `${r.cod}-${r.filial}`;
                                          setDesiredQtys(prev => ({ ...prev, [key]: val }));
                                        }}
                                      />
                                    </td>
                                    <td className="px-6 py-3">
                                      <div className="space-y-1.5 leading-tight">
                                        <span className="text-[10px] font-bold text-brand-red uppercase">Direcionado para Compra</span>
                                        <div className="text-[10px] font-semibold text-brand-text-secondary italic max-w-[200px]">
                                          Necessidade: {r.suggestedPurchase.toLocaleString()} un.
                                        </div>
                                      </div>
                                    </td>
                                  </>
                                ) : (
                                  <>
                                    <td className="px-4 py-3">
                                      <div className="text-[9px] font-black text-brand-text-primary uppercase tracking-tight group-hover:text-brand-blue transition-colors">
                                        {cleanFilial}
                                      </div>
                                    </td>
                                    <td className="px-4 py-3 text-right">
                                      <span className={`font-black text-[11px] ${r.saldo <= 0 ? 'text-brand-red' : 'text-brand-text-primary'}`}>{r.saldo.toLocaleString()}</span>
                                      <span className="ml-1 text-[7px] font-black text-brand-text-secondary opacity-50 uppercase font-mono">{r.un}</span>
                                    </td>
                                    <td className="px-4 py-3 text-right font-black text-brand-text-primary/80">{Math.round(r.total_mov).toLocaleString()}</td>
                                    <td className="px-4 py-3 text-right font-black text-brand-blue">{(r.total_mov / 12).toFixed(1)}</td>
                                    <td className="px-4 py-3 text-center">
                                      <span className={`px-2 py-0.5 rounded text-[8px] font-black ${
                                          r.curva === 'A' ? 'bg-brand-purple/10 text-brand-purple border border-brand-purple/20' :
                                          r.curva === 'B' ? 'bg-brand-blue/10 text-brand-blue border border-brand-blue/20' :
                                          'bg-brand-bg border border-brand-border text-brand-text-secondary'
                                      }`}>{r.curva}</span>
                                    </td>
                                    <td className="px-4 py-3 text-center">
                                      <StatusPill status={r.statusSignal} theme={theme} />
                                    </td>
                                    <td className="px-4 py-3 text-right">
                                      <span className={`font-black text-[11px] ${r.transferBalance > 0 ? 'text-brand-green' : 'text-brand-text-secondary opacity-20'}`}>
                                        {r.transferBalance > 0 ? r.transferBalance.toLocaleString() : '-'}
                                      </span>
                                    </td>
                                    <td className="px-4 py-3 text-center" onClick={(e) => e.stopPropagation()}>
                                      <input 
                                        type="number"
                                        className="w-16 bg-brand-bg/50 dark:bg-black/40 border border-brand-border dark:border-white/5 rounded-xl px-2 py-1 text-[11px] font-black text-center text-brand-text-primary dark:text-white focus:border-brand-blue outline-none transition-colors shadow-inner"
                                        value={desiredQtys[`${r.cod}-${r.filial}`] ?? r.suggestedPurchase}
                                        onChange={(e) => {
                                          const val = parseInt(e.target.value) || 0;
                                          const key = `${r.cod}-${r.filial}`;
                                          setDesiredQtys(prev => ({ ...prev, [key]: val }));
                                        }}
                                      />
                                    </td>
                                    <td className="px-6 py-3" onClick={(e) => e.stopPropagation()}>
                                      {others.length > 0 ? (
                                        <div className="flex flex-wrap gap-1 max-w-[250px]">
                                          {others.filter(o => o.saldo > 0).map((o, idx) => {
                                            const isSelected = cartItems[`${r.cod}-${r.filial}`]?.sourceFilial === o.filial || cartItems[`${r.cod}-${r.filial}-${o.filial.split(' - ')[0]}`]?.sourceFilial === o.filial;
                                            return (
                                              <button 
                                                key={idx} 
                                                onClick={() => {
                                                  addToCart(r, desiredQtys[`${r.cod}-${r.filial}`] ?? r.suggestedPurchase, o.filial);
                                                }}
                                                className={`px-1.5 py-0.5 rounded-[4px] text-[7px] font-black uppercase transition-all border ${
                                                  isSelected 
                                                  ? 'bg-brand-green text-white border-brand-green shadow-sm scale-110 z-10' 
                                                  : o.total_mov === 0
                                                    ? 'bg-brand-green/10 text-brand-green border-brand-green/20 hover:bg-brand-green/20'
                                                    : 'bg-brand-blue/5 text-brand-blue border-brand-blue/10 hover:bg-brand-blue/10'
                                                }`}
                                                title={`Saldo: ${o.saldo} • Mov 12M: ${o.total_mov}`}
                                              >
                                                {cleanFilialName(o.filial)} {o.total_mov === 0 && '• SM'}
                                              </button>
                                            );
                                          })}
                                        </div>
                                      ) : (
                                        <span className="text-[7px] font-black text-brand-text-secondary opacity-20 uppercase">Sem saldo na rede</span>
                                      )}
                                    </td>
                                  </>
                                )}
                                <td className="px-4 py-3 text-center" onClick={(e) => e.stopPropagation()}>
                                  {isItemInCart(r.cod, r.filial) ? (
                                    <button 
                                      onClick={() => removeFromCart(`${r.cod}-${r.filial}`)}
                                      className="p-1.5 bg-brand-red/10 text-brand-red rounded border border-brand-red/20 hover:bg-brand-red hover:text-white transition-all"
                                      title="Remover do carrinho"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  ) : (
                                    <button 
                                      onClick={() => {
                                        if (filters.criterio === 'TRANSFERENCIA') {
                                          addToCart(r, desiredQtys[`${r.cod}-${r.filial}`] ?? r.recommendedTransferQty, r.transferIdealFilial);
                                        } else {
                                          // Aciona alerta inteligente se houver sobra disponível na rede antes da compra
                                          addToCart(r, desiredQtys[`${r.cod}-${r.filial}`] ?? r.suggestedPurchase, undefined, false);
                                        }
                                      }}
                                      className="p-1.5 bg-brand-blue/10 text-brand-blue rounded border border-brand-blue/20 hover:bg-brand-blue hover:text-white transition-all"
                                      title="Adicionar ao carrinho"
                                    >
                                      <ShoppingCart className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </td>
                            </tr>
                          );
                        }))}
                        {virtualScroll.bottomSpacerHeight > 0 && (
                          <tr 
                            style={{ height: `${virtualScroll.bottomSpacerHeight}px` }} 
                            aria-hidden="true" 
                            className="pointer-events-none select-none border-0"
                          >
                            <td 
                              colSpan={filters.criterio === 'TRANSFERENCIA' ? 10 : 12} 
                              style={{ height: `${virtualScroll.bottomSpacerHeight}px`, padding: 0, border: 0 }} 
                            />
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="p-6 border-t border-brand-border bg-brand-container flex flex-wrap justify-between items-center gap-4">
                <div className="flex items-center gap-3">
                  <div className="text-[9px] text-brand-text-secondary font-black font-mono uppercase tracking-[0.1em]">
                    {pageSize === 'all' ? (
                      <span className="flex items-center gap-1.5 text-brand-purple">
                        <Sparkles className="w-3.5 h-3.5" />
                        TODOS OS {processedPredictions.length.toLocaleString()} SKUs EM ROLAGEM VIRTUALIZADA (SEM PAGINAÇÃO)
                      </span>
                    ) : (
                      <>
                        PÁGINA {page + 1} DE {Math.max(1, effectiveTotalPages)}
                        <span className="mx-3 opacity-20">|</span> {processedPredictions.length.toLocaleString()} SKUs EXIBIDOS ({actionFilteredData.length} NESTA PÁGINA)
                      </>
                    )}
                  </div>
                </div>

                {pageSize === 'all' ? (
                  <div className="flex gap-2">
                    <button
                      onClick={() => virtualScroll.scrollToTop()}
                      className="px-5 py-2.5 rounded-xl border border-brand-border/30 hover:border-brand-blue hover:text-brand-blue transition-all uppercase font-black text-[9px] tracking-widest bg-black/[0.03] dark:bg-white/[0.04]"
                    >
                      Voltar ao Topo ↑
                    </button>
                    <button
                      onClick={() => setPageSize(80)}
                      className="px-5 py-2.5 rounded-xl border border-brand-border/30 hover:border-brand-purple hover:text-brand-purple transition-all uppercase font-black text-[9px] tracking-widest bg-black/[0.03] dark:bg-white/[0.04]"
                    >
                      Restaurar Paginação (80/pág)
                    </button>
                  </div>
                ) : (
                  <div className="flex gap-3">
                    <button 
                      disabled={page === 0}
                      onClick={() => setPage(p => p - 1)}
                      className="px-6 py-2.5 rounded-xl border border-brand-border/30 dark:border-white/10 hover:border-brand-blue hover:text-brand-blue transition-all uppercase font-black text-[9px] tracking-widest bg-black/[0.03] dark:bg-white/[0.04] group shadow-sm disabled:opacity-30 overflow-hidden relative"
                    >
                      <div className="relative z-10 flex items-center gap-2">
                        <ChevronLeft className="w-3.5 h-3.5" /> ANTERIOR
                      </div>
                    </button>
                    <button 
                      disabled={page >= effectiveTotalPages - 1}
                      onClick={() => setPage(p => p + 1)}
                      className="px-6 py-2.5 rounded-xl border border-brand-border/30 dark:border-white/10 hover:border-brand-blue hover:text-brand-blue transition-all uppercase font-black text-[9px] tracking-widest bg-black/[0.03] dark:bg-white/[0.04] group shadow-sm disabled:opacity-30 overflow-hidden relative"
                    >
                      <div className="relative z-10 flex items-center gap-2">
                        PRÓXIMO <ChevronRight className="w-3.5 h-3.5" />
                      </div>
                    </button>
                  </div>
                )}
              </div>
          </>
        )}
      </div>

          <AnimatePresence>
        {transferModalItem && (
          <TransferModal
            item={transferModalItem.item}
            initialQty={transferModalItem.qty}
            data={data}
            allBranches={allBranches}
            onClose={() => setTransferModalItem(null)}
            setCartItems={setCartItems}
            cartItems={cartItems}
            onOpenTransfers={() => {
              setActiveModule('transfers');
              setViewModeInternal('transfers');
            }}
          />
        )}
        {selectedItem && (
          <ItemDetailModal
            item={selectedItem}
            data={data}
            onClose={() => setSelectedItem(null)}
            theme={theme}
            selectedFiliais={selectedFiliais}
            filterAno={filterAno}
            addToCart={addToCart}
            removeFromCart={removeFromCart}
            isItemInCart={isItemInCart}
            cartItems={cartItems}
            allBranches={allBranches}
            setCartItems={setCartItems}
            onOpenTransfers={() => {
              if (setActiveModule) setActiveModule('transfers');
              setViewModeInternal('transfers');
            }}
          />
        )}
        {separationModal?.isOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-300">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white dark:bg-brand-card w-full max-w-md rounded-[2.5rem] border border-brand-border/20 shadow-2xl overflow-hidden"
            >
              <div className="p-8">
                <div className="flex gap-4 mb-6">
                  <div className="w-12 h-12 bg-brand-green/10 rounded-2xl flex items-center justify-center border border-brand-green/20 shadow-inner">
                    <Mail className="w-6 h-6 text-brand-green" />
                  </div>
                  <div className="w-12 h-12 bg-green-500/10 rounded-2xl flex items-center justify-center border border-green-500/20 shadow-inner">
                    <MessageSquare className="w-6 h-6 text-green-500" />
                  </div>
                </div>
                
                <h3 className="text-xl font-black text-brand-text-primary uppercase tracking-tight mb-2">Enviar para Separação</h3>
                <p className="text-xs text-brand-text-secondary mb-6 leading-relaxed">
                  Deseja confirmar a separação de materiais para <span className="font-bold text-brand-green">{separationModal.destBranch}</span>? 
                  Escolha enviar por <span className="font-bold text-brand-green">E-mail</span> ou instantaneamente via <span className="font-bold text-green-500">WhatsApp</span>.
                </p>

                <div className="space-y-4">
                  {/* Campo de E-mail */}
                  <div>
                    <label className="text-[10px] font-black text-brand-text-secondary uppercase tracking-widest ml-1 mb-2 block">E-mail de Destino</label>
                    <div className="relative group">
                      <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-brand-text-secondary group-focus-within:text-brand-green transition-colors" />
                      <input 
                        type="email"
                        placeholder="exemplo@empresa.com.br"
                        className="w-full bg-black/5 dark:bg-white/5 border border-brand-border/10 h-14 rounded-2xl pl-12 pr-6 text-sm font-bold focus:border-brand-green/50 focus:ring-4 focus:ring-brand-green/5 outline-none transition-all placeholder:opacity-30"
                        value={separationModal.email}
                        onChange={(e) => setSeparationModal({ ...separationModal, email: e.target.value })}
                        autoFocus
                      />
                    </div>
                  </div>

                  {/* Campo de WhatsApp */}
                  <div>
                    <label className="text-[10px] font-black text-brand-text-secondary uppercase tracking-widest ml-1 mb-2 block">WhatsApp de Destino (Opcional)</label>
                    <div className="relative group">
                      <Phone className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-brand-text-secondary group-focus-within:text-green-500 transition-colors" />
                      <input 
                        type="tel"
                        placeholder="+55 (11) 99999-0000"
                        className="w-full bg-black/5 dark:bg-white/5 border border-brand-border/10 h-14 rounded-2xl pl-12 pr-6 text-sm font-bold focus:border-green-500/50 focus:ring-4 focus:ring-green-500/5 outline-none transition-all placeholder:opacity-30"
                        value={separationModal.phone}
                        onChange={(e) => setSeparationModal({ ...separationModal, phone: e.target.value })}
                      />
                    </div>
                    <p className="text-[9px] text-brand-text-secondary opacity-60 ml-1 mt-1 font-bold">
                      Se deixado em branco, o WhatsApp abrirá para você selecionar o contato na hora de enviar.
                    </p>
                  </div>

                  {/* Google Sheets Checkbox */}
                  <div className="flex items-center gap-3 p-4 bg-brand-green/5 dark:bg-brand-green/10 border border-brand-green/10 rounded-2xl mt-4">
                    <input 
                      type="checkbox"
                      id="update-sheets-checkbox"
                      className="w-5 h-5 rounded-md border-zinc-300 dark:border-zinc-700 text-brand-green focus:ring-brand-green focus:ring-opacity-20 cursor-pointer accent-brand-green"
                      checked={updateSheets}
                      onChange={(e) => setUpdateSheets(e.target.checked)}
                    />
                    <label htmlFor="update-sheets-checkbox" className="text-xs font-bold text-brand-text-secondary cursor-pointer select-none">
                      Atualizar planilha do Google Sheets automaticamente
                    </label>
                  </div>
                </div>

                <div className="space-y-3 mt-8">
                  <div className="flex gap-3">
                    <button 
                      type="button"
                      disabled={isSendingEmail}
                      onClick={() => handleConfirmAndSend('email')}
                      className="flex-1 h-12 bg-brand-green text-white rounded-2xl text-[10px] font-black uppercase tracking-widest hover:brightness-110 active:scale-95 transition-all shadow-lg shadow-brand-green/30 flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                    >
                      {isSendingEmail ? (
                        <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      ) : (
                        <Send className="w-4 h-4" />
                      )} 
                      Via E-mail
                    </button>

                    <button 
                      type="button"
                      disabled={isSendingEmail}
                      onClick={() => handleConfirmAndSend('whatsapp')}
                      className="flex-1 h-12 bg-green-600 hover:bg-green-500 text-white rounded-2xl text-[10px] font-black uppercase tracking-widest active:scale-95 transition-all shadow-lg shadow-green-600/30 flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                    >
                      <MessageSquare className="w-4 h-4" />
                      Via WhatsApp
                    </button>
                  </div>

                  {/* PDF or Excel Direct Option inside Separation Modal */}
                  <div className="flex gap-3">
                    <button 
                      type="button"
                      disabled={isSendingEmail}
                      onClick={() => handleConfirmAndSend('pdf')}
                      className="flex-1 h-12 bg-rose-600 hover:bg-rose-500 text-white rounded-2xl text-[10px] font-black uppercase tracking-widest active:scale-95 transition-all shadow-lg shadow-rose-600/20 flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                    >
                      <FileText className="w-4 h-4" />
                      Baixar PDF
                    </button>

                    <button 
                      type="button"
                      disabled={isSendingEmail}
                      onClick={() => handleConfirmAndSend('excel')}
                      className="flex-1 h-12 bg-emerald-600 hover:bg-emerald-500 text-white rounded-2xl text-[10px] font-black uppercase tracking-widest active:scale-95 transition-all shadow-lg shadow-emerald-600/20 flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                    >
                      <FileSpreadsheet className="w-4 h-4" />
                      Baixar Excel
                    </button>
                  </div>

                  <p className="text-[9px] text-brand-text-secondary opacity-60 text-center font-bold px-4 py-1">
                    Nota: O download conterá apenas os itens para separação desta filial ({separationModal.destBranch}).
                  </p>

                  <button 
                    type="button"
                    disabled={isSendingEmail}
                    onClick={() => setSeparationModal(null)}
                    className="w-full h-11 rounded-xl text-[10px] font-black uppercase tracking-widest text-brand-text-secondary bg-black/5 dark:bg-white/5 hover:bg-black/10 transition-all border border-brand-border/10 disabled:opacity-50 cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </React.Fragment>
  );
}

function Dashboard() {
  const { logout, user, profile, isAdmin } = useAuth();
  const [activeModule, setActiveModule] = useState<Module>(() => {
    const saved = localStorage.getItem('cortex-activeModule') as Module;
    return ['dashboard', 'predictive', 'transfers', 'purchases', 'settings', 'users', 'audit', 'logs', 'permissions', 'integrations'].includes(saved) ? saved : 'dashboard';
  });
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('cortex-theme');
    if (saved === 'light' || saved === 'dark') return saved;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  const toggleTheme = () => {
    const next = theme === 'light' ? 'dark' : 'light';
    if ((document as any).startViewTransition) {
      (document as any).startViewTransition(() => {
        setTheme(next);
        localStorage.setItem('cortex-theme', next);
      });
    } else {
      setTheme(next);
      localStorage.setItem('cortex-theme', next);
    }
  };

  useEffect(() => {
    // Adiciona classe de transição temporária para suavizar a troca de cores nas variáveis CSS
    document.documentElement.classList.add('theme-transitioning');
    
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    
    const timer = setTimeout(() => {
      document.documentElement.classList.remove('theme-transitioning');
    }, 500);
    
    return () => clearTimeout(timer);
  }, [theme]);

  const [appMode, setAppMode] = useState<AppMode>(() => {
    const saved = localStorage.getItem('cortex-appMode') as AppMode;
    return (saved === 'missing_items' || saved === 'purchases' || saved === 'sales') ? saved : 'missing_items';
  });
  const [screen, setScreen] = useState<Screen>(() => {
    const saved = localStorage.getItem('cortex-screen');
    if (!saved) return 'selection';
    const cached = localStorage.getItem('cortex_drive_cache_v1');
    if (saved === 'dashboard' && !cached && appMode === 'missing_items') return 'selection';
    return (saved === 'selection' || saved === 'upload' || saved === 'processing' || saved === 'error' || saved === 'dashboard') ? (saved as Screen) : 'selection';
  });
  const [loadingDrive, setLoadingDrive] = useState(false);

  const [viewType, setViewType] = useState<'grid' | 'table'>(() => {
    const saved = localStorage.getItem('cortex-viewType');
    return (saved === 'grid' || saved === 'table') ? saved : 'table';
  });

  const adminRedirected = useRef(false);

  useEffect(() => {
    if (profile?.role === 'Admin Master' && !adminRedirected.current) {
      adminRedirected.current = true;
      const cached = localStorage.getItem('cortex_drive_cache_v1');
      if (cached) {
        setScreen('dashboard');
      } else {
        setScreen('selection');
      }
      setActiveModule('dashboard');
    }
  }, [profile]);

  useEffect(() => {
    localStorage.setItem('cortex-viewType', viewType);
  }, [viewType]);

  useEffect(() => {
    localStorage.setItem('cortex-screen', screen);
  }, [screen]);

  useEffect(() => {
    localStorage.setItem('cortex-appMode', appMode);
  }, [appMode]);

  useEffect(() => {
    localStorage.setItem('cortex-activeModule', activeModule);
  }, [activeModule]);

  const fetchDriveData = useCallback(async (isInitial = false) => {
    const hasCache = !!localStorage.getItem('cortex_drive_cache_v1');
    if (isInitial && !hasCache) {
      setScreen('processing');
    } else if (isInitial && hasCache) {
      // If we have cached data, load silently and ensure screen is dashboard
      setScreen('dashboard');
    }
    setLoadingDrive(true);
    
    try {
      const newData = await carregarPlanilha();
      if (newData) {
        setData(newData);
        if (isInitial) setScreen('dashboard');
      } else if (isInitial && !hasCache) {
        setError('Falha crítica ao conectar com o Google Drive. Verifique a conexão e se o arquivo (CSV ou XLSX) está público.');
        setScreen('error');
      }
    } catch (err) {
      console.error('Refresh Error:', err);
      if (isInitial && !hasCache) {
        setError('Erro inesperado ao carregar dados remotos.');
        setScreen('error');
      }
    } finally {
      setLoadingDrive(false);
    }
  }, []);

  const [data, setData] = useState<DashboardData | null>(() => {
    try {
      const cached = localStorage.getItem('cortex_drive_cache_v1');
      if (cached) {
        console.log("Restores cached inventory data instantly on startup for super fast loading!");
        return JSON.parse(cached);
      }
    } catch (e) {
      console.warn("Could not parse cached data from localStorage:", e);
    }
    return null;
  });


  const [error, setError] = useState<string | null>(null);
  const [processingStep, setProcessingStep] = useState(0);
  
  // State for file upload
  const [file1, setFile1] = useState<File | null>(null); 
  
  const [selectedFiliais, setSelectedFiliais] = useState<string[]>([]);
  const [filterPartner, setFilterPartner] = useState<string>('');
  const [filterGroup, setFilterGroup] = useState<string>('');
  const [filterFab, setFilterFab] = useState<string>('');
  const [filterComprador, setFilterComprador] = useState<string>(() => {
    return localStorage.getItem('cortex-filterComprador') || '';
  });
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState('');

  useEffect(() => {
    localStorage.setItem('cortex-filterGroup', filterGroup);
  }, [filterGroup]);

  useEffect(() => {
    localStorage.setItem('cortex-filterFab', filterFab);
  }, [filterFab]);

  useEffect(() => {
    localStorage.setItem('cortex-filterComprador', filterComprador);
  }, [filterComprador]);

  useEffect(() => {
    localStorage.setItem('cortex-searchTerm', debouncedSearchTerm);
  }, [debouncedSearchTerm]);

  const [filterCriterio, setFilterCriterio] = useState<string>('');
  const [filterABC, setFilterABC] = useState<string>('');
  const [filterAno, setFilterAno] = useState<string>(() => {
    return localStorage.getItem('cortex-filterAno') || '';
  });

  useEffect(() => {
    localStorage.setItem('cortex-filterCriterio', filterCriterio);
  }, [filterCriterio]);

  useEffect(() => {
    localStorage.setItem('cortex-filterABC', filterABC);
  }, [filterABC]);

  useEffect(() => {
    localStorage.setItem('cortex-filterAno', filterAno);
  }, [filterAno]);

  // Clean all filters, searches, and branches when returning to the spreadsheet selection page
  useEffect(() => {
    if (screen === 'selection') {
      if (filterPartner !== '') setFilterPartner('');
      if (filterGroup !== '') setFilterGroup('');
      if (filterFab !== '') setFilterFab('');
      if (filterComprador !== '') setFilterComprador('');
      if (searchTerm !== '') setSearchTerm('');
      if (debouncedSearchTerm !== '') setDebouncedSearchTerm('');
      if (filterCriterio !== '') setFilterCriterio('');
      if (filterABC !== '') setFilterABC('');
      if (filterAno !== '') setFilterAno('');
      if (selectedFiliais.length > 0) setSelectedFiliais([]);
      
      localStorage.removeItem('cortex-filterGroup');
      localStorage.removeItem('cortex-filterFab');
      localStorage.removeItem('cortex-filterComprador');
      localStorage.removeItem('cortex-searchTerm');
      localStorage.removeItem('cortex-filterCriterio');
      localStorage.removeItem('cortex-filterABC');
      localStorage.removeItem('cortex-filterAno');
    }
  }, [screen]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchTerm(searchTerm);
    }, 400);
    return () => clearTimeout(timer);
  }, [searchTerm]);
  const [selectedPartnerDetails, setSelectedPartnerDetails] = useState<string | null>(null);
  const [selectedGroupDetails, setSelectedGroupDetails] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const toggleFullScreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(err => {
        console.warn(`Fullscreen error: ${err.message}`);
      });
    } else {
      document.exitFullscreen();
    }
  };

  useEffect(() => {
    const handleFsChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  // Limpeza de cache e dados das planilhas para total privacidade ao sair ou fechar a página
  useEffect(() => {
    const handleCleanUp = () => {
      localStorage.removeItem('cortex_drive_cache_v1');
      localStorage.removeItem('cortex-screen');
      localStorage.removeItem('cortex-filterGroup');
      localStorage.removeItem('cortex-filterFab');
      localStorage.removeItem('cortex-filterComprador');
      localStorage.removeItem('cortex-searchTerm');
      localStorage.removeItem('cortex-filterCriterio');
      localStorage.removeItem('cortex-filterABC');
    };

    window.addEventListener('beforeunload', handleCleanUp);
    window.addEventListener('unload', handleCleanUp);
    return () => {
      window.removeEventListener('beforeunload', handleCleanUp);
      window.removeEventListener('unload', handleCleanUp);
    };
  }, []);

  const resetToSelection = () => {
    setScreen('selection');
    setFile1(null);
    // Reset all filters
    setSelectedFiliais([]);
    setFilterPartner('');
    setFilterGroup('');
    setFilterFab('');
    setFilterComprador('');
    setSearchTerm('');
    setFilterCriterio('');
    setFilterABC('');
    setSelectedPartnerDetails(null);
    setSelectedGroupDetails(null);
  };

  const steps = useMemo(() => {
    if (appMode === 'sales') {
      return [
        'Lendo planilha Excel (.xlsx)',
        'Detectando códigos, filiais e saldos físicos',
        'Processando estoques mínimos e máximos',
        'Finalizando parametrização de estoque'
      ];
    }
    if (appMode === 'purchases') {
      return [
        'Detectando estrutura de ERP',
        'Filtrando transações NFE',
        'Agregando dados financeiros',
        'Finalizando visualizações'
      ];
    }
    return [
      'Lendo arquivo com SheetJS',
      'Processando níveis de estoque',
      'Analisando cobertura e rupturas',
      'Finalizando visualizações'
    ];
  }, [appMode]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement> | React.DragEvent) => {
    let file: File | undefined;
    
    if (e && 'dataTransfer' in e) {
      // DragEvent
      e.preventDefault();
      file = e.dataTransfer?.files?.[0];
    } else if (e) {
      // ChangeEvent
      file = (e.target as HTMLInputElement).files?.[0];
    }

    if (!file) return;

    await startProcessing([file]);
  };

  const startProcessing = async (files: File[]) => {
    setScreen('processing');
    setProcessingStep(0);

    try {
      // Process each file and merge results
      let mergedData: DashboardData | null = null;

      for (const file of files) {
        setProcessingStep(0);
        const result = await processFileInBackground(file, appMode, (step) => {
          setProcessingStep(Math.min(step, steps.length - 1));
        });
        setProcessingStep(steps.length - 1);
        
        if (!mergedData) {
          mergedData = result;
        } else {
          // Merge logic
          if (result.records) {
             mergedData.records = [...(mergedData.records || []), ...result.records];
          }
          if (result.inventoryRecords) {
             mergedData.inventoryRecords = [...(mergedData.inventoryRecords || []), ...result.inventoryRecords];
          }
          if (result.minMaxRecords) {
             mergedData.minMaxRecords = [...(mergedData.minMaxRecords || []), ...result.minMaxRecords];
          }
          if (result.groups) mergedData.groups = [...new Set([...(mergedData.groups || []), ...result.groups])];
          if (result.fabs) mergedData.fabs = [...new Set([...(mergedData.fabs || []), ...result.fabs])];
          if (result.filiais) mergedData.filiais = [...new Set([...(mergedData.filiais || []), ...result.filiais])];
          mergedData.rowCount += result.rowCount;
        }
      }

      if (!mergedData) throw new Error("No data processed");

      setData(mergedData);
      
      // Auto-switch mode between purchases and missing_items if the uploaded file contains only the opposite data type
      if (appMode === 'missing_items' && (!mergedData.inventoryRecords || mergedData.inventoryRecords.length === 0) && mergedData.records && mergedData.records.length > 0) {
        setAppMode('purchases');
      } else if (appMode === 'purchases' && (!mergedData.records || mergedData.records.length === 0) && mergedData.inventoryRecords && mergedData.inventoryRecords.length > 0) {
        setAppMode('missing_items');
      }

      setScreen('dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro desconhecido');
      setScreen('error');
    }
  };

  const onToggleFilial = (filial: string) => {
    setSelectedFiliais(prev => {
      const id = getBranchId(filial);
      const exists = prev.some(f => getBranchId(f) === id);
      if (exists) {
        return prev.filter(f => getBranchId(f) !== id);
      } else {
        return [...prev, filial];
      }
    });
  };

  const expandUnitAbbreviation = (un: string): string => {
    if (!un) return 'Unidade';
    const clean = un.trim().toUpperCase();
    const mapper: Record<string, string> = {
      'UN': 'Unidade',
      'UND': 'Unidade',
      'CX': 'Caixa',
      'CAIXA': 'Caixa',
      'FD': 'Fardo',
      'FARDO': 'Fardo',
      'PCT': 'Pacote',
      'PACOTE': 'Pacote',
      'PT': 'Pacote',
      'KG': 'Quilograma',
      'KILO': 'Quilograma',
      'QUILOGRAMA': 'Quilograma',
      'LT': 'Litro',
      'LITRO': 'Litro',
      'PAR': 'Par',
      'DZ': 'Dúzia',
      'DUZIA': 'Dúzia',
      'PC': 'Peça',
      'PEÇA': 'Peça',
      'M': 'Metro',
      'MT': 'Metro',
      'METRO': 'Metro',
      'RL': 'Rolo',
      'ROLO': 'Rolo',
      'SC': 'Saca',
      'SACA': 'Saca',
      'FR': 'Frasco',
      'FRASCO': 'Frasco',
      'BD': 'Balde',
      'BALDE': 'Balde',
      'GL': 'Galão',
      'GALAO': 'Galão',
      'BG': 'Bisnaga',
      'BISNAGA': 'Bisnaga',
      'CJ': 'Conjunto',
      'CONJUNTO': 'Conjunto',
      'MIL': 'Milheiro'
    };
    return mapper[clean] || un;
  };

  const getManufacturerCode = (r: any): string => {
    const direct = String(
      r?.num_cat_fab ||
      r?.num_cat_fabricante ||
      r?.cod_fabricante ||
      r?.cod_fab ||
      ''
    ).trim();
    if (direct && direct !== '-' && direct.toUpperCase() !== 'N/I') return direct;

    if (data?.inventoryRecords && r?.cod) {
      const match = data.inventoryRecords.find(
        (inv: any) => inv.cod === r.cod && inv.num_cat_fab && String(inv.num_cat_fab).trim() !== ''
      );
      if (match?.num_cat_fab) {
        const found = String(match.num_cat_fab).trim();
        if (found && found !== '-' && found.toUpperCase() !== 'N/I') return found;
      }
    }
    return '';
  };

  const handleExportExcel = (items: any[], type: string) => {
    const isTrans = type === 'Transferencia';
    let dataToExport: any[] = [];

    if (isTrans) {
      // Transferências: Agrupar por Núcleo Origem (Saída) e depois Núcleo Destino (Entrada)
      const tGroups: Record<string, Record<string, any[]>> = {};
      items.forEach(item => {
        const source = item.sourceFilial ? item.sourceFilial.split(' - ')[0] : 'REDE';
        const dest = item.filial ? item.filial.split(' - ')[0] : 'GERAL';
        if (!tGroups[source]) tGroups[source] = {};
        if (!tGroups[source][dest]) tGroups[source][dest] = [];
        tGroups[source][dest].push(item);
      });

      Object.entries(tGroups).forEach(([source, destMap]) => {
        Object.entries(destMap).forEach(([dest, groupItems]) => {
          groupItems.forEach(r => {
            dataToExport.push({
              'Núcleo Origem (Saída)': source,
              'Núcleo Destino (Entrada)': dest,
              'Agrupamento': `SAÍDA (ORIGEM): ${source} | DESTINO: ${dest}`,
              'Código': r.cod,
              'Produto': r.desc,
              'Grupo': r.grupo || '',
              'Unidade': expandUnitAbbreviation(r.un),
              'Saldo Origem': r.sourceSaldo || 0,
              'Saldo Destino': r.saldo || 0,
              'Quantidade Recomendada': r.recommendedTransferQty || 0,
              'Quantidade Aprovada': r.desiredQty || 0,
              'Observação': r.transferJustification || '',
              'Compra Complementar': r.transferStatusLabel?.includes('Compra') ? 'SIM' : 'NÃO'
            });
          });
        });
      });
    } else {
      // Compras: Agrupar somente por Fornecedor (e manter Código do Fabricante no agrupamento quando tiver)
      const pGroups: Record<string, any[]> = {};
      items.forEach(item => {
        const vendor = item.fab || 'NÃO INFORMADO';
        if (!pGroups[vendor]) pGroups[vendor] = [];
        pGroups[vendor].push(item);
      });

      Object.entries(pGroups).forEach(([vendor, groupItems]) => {
        const sortedItems = [...groupItems].sort((a, b) => {
          const branchA = a.filial ? a.filial.split(' - ')[0] : 'GERAL';
          const branchB = b.filial ? b.filial.split(' - ')[0] : 'GERAL';
          return branchA.localeCompare(branchB) || String(a.cod || '').localeCompare(String(b.cod || ''));
        });

        sortedItems.forEach(r => {
          const branch = r.filial ? r.filial.split(' - ')[0] : 'GERAL';
          const codFab = getManufacturerCode(r);
          const agrupamento = codFab
            ? `FORNECEDOR: ${vendor} | CÓD. FABRICANTE: ${codFab}`
            : `FORNECEDOR: ${vendor}`;

          dataToExport.push({
            'Fornecedor': vendor,
            'Filial / Núcleo': branch,
            'Agrupamento': agrupamento,
            'Código': r.cod,
            'Produto': r.desc,
            'Unidade': expandUnitAbbreviation(r.un),
            'Saldo Atual': r.saldo || 0,
            'Quantidade Sugerida': r.suggestedPurchase || 0,
            'Quantidade Aprovada': r.desiredQty || 0
          });
        });
      });
    }

    const ws = XLSX.utils.json_to_sheet(dataToExport);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, type);
    XLSX.writeFile(wb, `Cortex_${type}_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  const handleExportPDF = (items: any[], type: string) => {
    const doc = new jsPDF('l', 'mm', 'a4');
    const isTrans = type === 'Transferencia';
    
    const drawHeader = () => {
      doc.setFillColor(15, 23, 42); 
      doc.rect(0, 0, 297, 25, 'F');
      doc.setFontSize(18);
      doc.setTextColor(255, 255, 255);
      doc.text(`CORTEX - RELATÓRIO DE ${type.toUpperCase()}`, 14, 15);
      doc.setFontSize(8);
      doc.setTextColor(148, 163, 184);
      doc.text(`GERADO EM: ${new Date().toLocaleString('pt-BR')}`, 14, 21);
    };

    drawHeader();
    let currentY = 32;

    if (isTrans) {
      // Transferências: Agrupar por Núcleo Origem (Saída) e depois Núcleo Destino (Entrada)
      const tGroups: Record<string, Record<string, any[]>> = {};
      items.forEach(item => {
        const source = item.sourceFilial ? item.sourceFilial.split(' - ')[0] : 'REDE';
        const dest = item.filial ? item.filial.split(' - ')[0] : 'GERAL';
        if (!tGroups[source]) tGroups[source] = {};
        if (!tGroups[source][dest]) tGroups[source][dest] = [];
        tGroups[source][dest].push(item);
      });

      Object.entries(tGroups).forEach(([source, destMap]) => {
        Object.entries(destMap).forEach(([dest, groupItems]) => {
          if (currentY > 165) {
             doc.addPage();
             drawHeader();
             currentY = 32;
          }

          const totalQty = groupItems.reduce((acc, r) => acc + (r.desiredQty || 0), 0);

          // Sub-header for Source (Saída) + Destination
          doc.setFillColor(240, 253, 244); // light emerald
          doc.rect(14, currentY, 269, 8, 'F');
          doc.setFontSize(10);
          doc.setTextColor(4, 120, 87); // brand green
          doc.setFont('helvetica', 'bold');
          doc.text(`NÚCLEO ORIGEM (SAÍDA): ${source}   |   DESTINO: ${dest}   (${groupItems.length} ${groupItems.length === 1 ? 'item' : 'itens'})`, 18, currentY + 5.5);
          doc.setFont('helvetica', 'normal');
          currentY += 10;

          autoTable(doc, {
            startY: currentY,
            head: [['CÓDIGO', 'PRODUTO', 'UN', 'GRUPO', 'SALDO ORIGEM', 'SALDO DESTINO', 'QTD. APROVADA']],
            body: groupItems.map(r => [
              r.cod, 
              r.desc, 
              expandUnitAbbreviation(r.un),
              r.grupo || '-',
              (r.sourceSaldo || 0).toLocaleString('pt-BR'), 
              (r.saldo || 0).toLocaleString('pt-BR'), 
              (r.desiredQty || 0).toLocaleString('pt-BR')
            ]),
            foot: [['TOTAL DA ROTA', `${groupItems.length} itens`, '', '', '', '', totalQty.toLocaleString('pt-BR')]],
            theme: 'grid',
            headStyles: { fillColor: [4, 120, 87], textColor: [255, 255, 255], fontSize: 7, halign: 'center', fontStyle: 'bold' },
            footStyles: { fillColor: [236, 253, 245], textColor: [4, 120, 87], fontSize: 7, halign: 'center', fontStyle: 'bold' },
            styles: { fontSize: 7, cellPadding: 2, halign: 'center' },
            columnStyles: { 
              0: { cellWidth: 24 },
              1: { cellWidth: 105, halign: 'left' },
              2: { cellWidth: 18 },
              3: { cellWidth: 42, halign: 'left' },
              4: { cellWidth: 26 },
              5: { cellWidth: 26 },
              6: { cellWidth: 28 }
            }
          });
          currentY = (doc as any).lastAutoTable.finalY + 8;
        });
      });
    } else {
      // Compras: Agrupar somente por Fornecedor (e exibir Código do Fabricante quando tiver)
      const pGroups: Record<string, any[]> = {};
      items.forEach(item => {
        const vendor = item.fab || 'NÃO INFORMADO';
        if (!pGroups[vendor]) pGroups[vendor] = [];
        pGroups[vendor].push(item);
      });

      Object.entries(pGroups).forEach(([vendor, groupItems]) => {
        if (currentY > 165) {
           doc.addPage();
           drawHeader();
           currentY = 32;
        }

        const sortedItems = [...groupItems].sort((a, b) => {
          const branchA = a.filial ? a.filial.split(' - ')[0] : 'GERAL';
          const branchB = b.filial ? b.filial.split(' - ')[0] : 'GERAL';
          return branchA.localeCompare(branchB) || String(a.cod || '').localeCompare(String(b.cod || ''));
        });

        const totalQty = sortedItems.reduce((acc, r) => acc + (r.desiredQty || 0), 0);
        const codFabs = sortedItems.map(r => getManufacturerCode(r));
        const uniqueCodFabs = Array.from(new Set(codFabs.filter(Boolean)));
        const hasCodFab = uniqueCodFabs.length > 0;

        const groupHeaderText = uniqueCodFabs.length === 1
          ? `FORNECEDOR: ${vendor}   |   CÓD. FABRICANTE: ${uniqueCodFabs[0]}   (${sortedItems.length} ${sortedItems.length === 1 ? 'item' : 'itens'})`
          : `FORNECEDOR: ${vendor}   (${sortedItems.length} ${sortedItems.length === 1 ? 'item' : 'itens'})`;

        // Sub-header for Vendor (+ Código do Fabricante when single/present)
        doc.setFillColor(254, 242, 242); // light red
        doc.rect(14, currentY, 269, 8, 'F');
        doc.setFontSize(10);
        doc.setTextColor(185, 28, 28); // brand red
        doc.setFont('helvetica', 'bold');
        doc.text(groupHeaderText, 18, currentY + 5.5);
        doc.setFont('helvetica', 'normal');
        currentY += 10;

        if (hasCodFab) {
          autoTable(doc, {
            startY: currentY,
            head: [['FILIAL / NÚCLEO', 'CÓDIGO', 'CÓD. FABRICANTE', 'PRODUTO', 'UNIDADE', 'SALDO ATUAL', 'QTD. SUGERIDA', 'QTD. APROVADA']],
            body: sortedItems.map((r, idx) => [
              r.filial ? r.filial.split(' - ')[0] : 'GERAL',
              r.cod,
              codFabs[idx] || '-',
              r.desc,
              expandUnitAbbreviation(r.un),
              (r.saldo || 0).toLocaleString('pt-BR'),
              (r.suggestedPurchase || 0).toLocaleString('pt-BR'),
              (r.desiredQty || 0).toLocaleString('pt-BR')
            ]),
            foot: [['TOTAL DO FORNECEDOR', `${sortedItems.length} itens`, '', '', '', '', '', totalQty.toLocaleString('pt-BR')]],
            theme: 'grid',
            headStyles: { fillColor: [185, 28, 28], textColor: [255, 255, 255], fontSize: 7, halign: 'center', fontStyle: 'bold' },
            footStyles: { fillColor: [254, 242, 242], textColor: [185, 28, 28], fontSize: 7, halign: 'center', fontStyle: 'bold' },
            styles: { fontSize: 7, cellPadding: 2, halign: 'center' },
            columnStyles: {
              0: { cellWidth: 30 },
              1: { cellWidth: 22 },
              2: { cellWidth: 28 },
              3: { cellWidth: 97, halign: 'left' },
              4: { cellWidth: 20 },
              5: { cellWidth: 24 },
              6: { cellWidth: 24 },
              7: { cellWidth: 24 }
            }
          });
        } else {
          autoTable(doc, {
            startY: currentY,
            head: [['FILIAL / NÚCLEO', 'CÓDIGO', 'PRODUTO', 'UNIDADE', 'SALDO ATUAL', 'QTD. SUGERIDA', 'QTD. APROVADA']],
            body: sortedItems.map(r => [
              r.filial ? r.filial.split(' - ')[0] : 'GERAL',
              r.cod,
              r.desc,
              expandUnitAbbreviation(r.un),
              (r.saldo || 0).toLocaleString('pt-BR'),
              (r.suggestedPurchase || 0).toLocaleString('pt-BR'),
              (r.desiredQty || 0).toLocaleString('pt-BR')
            ]),
            foot: [['TOTAL DO FORNECEDOR', `${sortedItems.length} itens`, '', '', '', '', totalQty.toLocaleString('pt-BR')]],
            theme: 'grid',
            headStyles: { fillColor: [185, 28, 28], textColor: [255, 255, 255], fontSize: 7, halign: 'center', fontStyle: 'bold' },
            footStyles: { fillColor: [254, 242, 242], textColor: [185, 28, 28], fontSize: 7, halign: 'center', fontStyle: 'bold' },
            styles: { fontSize: 7, cellPadding: 2, halign: 'center' },
            columnStyles: {
              0: { cellWidth: 32 },
              1: { cellWidth: 24 },
              2: { cellWidth: 119, halign: 'left' },
              3: { cellWidth: 22 },
              4: { cellWidth: 24 },
              5: { cellWidth: 24 },
              6: { cellWidth: 24 }
            }
          });
        }
        currentY = (doc as any).lastAutoTable.finalY + 8;
      });
    }

    doc.save(`Cortex_${type}_${new Date().toISOString().split('T')[0]}.pdf`);
  };

  const handlePrint = () => {
    window.print();
  };

  const dashboardConfig = useMemo(() => {
    if (appMode === 'purchases') {
      return {
        title: 'Dashboard de Compras',
        partnerLabel: 'Fornecedor',
        partnersLabel: 'Fornecedores',
        actionLabel: 'Compras',
        icon: TrendingDown,
        color: 'text-brand-blue',
        barColor: 'bg-brand-blue'
      };
    }
    if (appMode === 'missing_items') {
      return {
        title: 'Dashboard de Itens em Falta',
        partnerLabel: 'Fornecedor',
        partnersLabel: 'Fornecedores',
        actionLabel: 'Reposição',
        icon: AlertCircle,
        color: 'text-brand-yellow',
        barColor: 'bg-brand-yellow'
      };
    }
    return {
      title: 'Dashboard de Estoque Mínimo & Máximo',
      partnerLabel: 'Filial / SKU',
      partnersLabel: 'Filiais e SKUs',
      actionLabel: 'Parametrização',
      icon: SlidersHorizontal,
      color: 'text-emerald-500',
      barColor: 'bg-emerald-500'
    };
  }, [appMode]);

  const transferableMap = useMemo(() => {
    if (!data?.inventoryRecords) return {};
    const map: Record<string, { filial: string, saldo: number, total_mov: number }[]> = {};
    const yearInt = filterAno ? parseInt(filterAno, 10) : 0;

    for (let idx = 0; idx < data.inventoryRecords.length; idx++) {
      const rOriginal = data.inventoryRecords[idx];
      let totalMov = rOriginal.total_mov || 0;
      let saldoTransferivel = rOriginal.saldoTransferivel || 0;

      if (yearInt && rOriginal.mesesByYear && rOriginal.mesesByYear[yearInt]) {
        const meses = rOriginal.mesesByYear[yearInt];
        totalMov = 0;
        for (let m = 0; m < meses.length; m++) totalMov += meses[m] || 0;
        saldoTransferivel = Math.max(0, rOriginal.saldo - totalMov);
      } else if (!filterAno && rOriginal.mesesByYear) {
        const yrValues = Object.values(rOriginal.mesesByYear) as number[][];
        if (yrValues.length > 0) {
          let sumTotal = 0;
          for (let y = 0; y < yrValues.length; y++) {
            const yrMeses = yrValues[y];
            if (yrMeses) {
              for (let m = 0; m < yrMeses.length; m++) sumTotal += yrMeses[m] || 0;
            }
          }
          totalMov = sumTotal;
          saldoTransferivel = Math.max(0, rOriginal.saldo - sumTotal);
        }
      }
      
      if (saldoTransferivel > 0) {
        let bucket = map[rOriginal.cod];
        if (!bucket) {
          bucket = [];
          map[rOriginal.cod] = bucket;
        }
        bucket.push({ 
          filial: rOriginal.filial.split(' - ')[0], 
          saldo: saldoTransferivel,
          total_mov: totalMov
        });
      }
    }
    
    // Sort each item's options: SM (total_mov === 0) first, then by highest saldo
    Object.values(map).forEach(options => {
      if (options.length > 1) {
        options.sort((a, b) => {
          if (a.total_mov === 0 && b.total_mov !== 0) return -1;
          if (b.total_mov === 0 && a.total_mov !== 0) return 1;
          return b.saldo - a.saldo;
        });
      }
    });

    return map;
  }, [data?.inventoryRecords, filterAno]);

  const staticInventoryFilters = useMemo(() => {
    if (!data?.inventoryRecords) return { groups: [], fabs: [], filiais: [] };
    const groups = new Set<string>();
    const fabs = new Set<string>();
    const filiais = new Set<string>();
    for (const r of data.inventoryRecords) {
      if (r.grupo) groups.add(r.grupo);
      if (r.fab) fabs.add(r.fab);
      if (r.filial) filiais.add(r.filial);
    }
    return {
      groups: Array.from(groups).sort(),
      fabs: Array.from(fabs).sort(),
      filiais: Array.from(filiais).sort()
    };
  }, [data?.inventoryRecords]);

  const currentMonthIdx = useMemo(() => {
    if (!data?.inventoryRecords) return 0;
    let lastMonthIdx = 0;
    for (let i = 11; i >= 0; i--) {
      const sum = data.inventoryRecords.slice(0, 500).reduce((acc: number, r: any) => acc + (r.meses[i] || 0), 0);
      if (sum > 0) { lastMonthIdx = i; break; }
    }
    return (lastMonthIdx + 1) % 12;
  }, [data?.inventoryRecords]);

  const enrichedInventoryRecords = useMemo(() => {
    if (!data?.inventoryRecords) return [];
    const yearInt = filterAno ? parseInt(filterAno, 10) : 0;
    
    return data.inventoryRecords.map((rOriginal: any) => {
      let r = { ...rOriginal };
      if (yearInt && r.mesesByYear && r.mesesByYear[yearInt]) {
        const meses = r.mesesByYear[yearInt];
        r.meses = meses;
        const m0 = meses[0] || 0, m1 = meses[1] || 0, m2 = meses[2] || 0;
        const m3 = meses[3] || 0, m4 = meses[4] || 0, m5 = meses[5] || 0;
        const m6 = meses[6] || 0, m7 = meses[7] || 0, m8 = meses[8] || 0;
        const m9 = meses[9] || 0, m10 = meses[10] || 0, m11 = meses[11] || 0;
        r.t1 = m0 + m1 + m2;
        r.t2 = m3 + m4 + m5;
        r.t3 = m6 + m7 + m8;
        r.t4 = m9 + m10 + m11;
        r.total_mov = r.t1 + r.t2 + r.t3 + r.t4;
        r.media = r.total_mov / 12;
        r.cobertura = r.media > 0 ? r.saldo / r.media : (r.saldo > 0 ? 99 : 0);
        r.sugestao = Math.max(0, (r.media * 2) - r.saldo);
        r.saldoTransferivel = Math.max(0, r.saldo - r.total_mov);
      } else if (!filterAno && r.mesesByYear) {
        const yrValues = Object.values(r.mesesByYear);
        if (yrValues.length > 0) {
          const sumMeses = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
          for (let y = 0; y < yrValues.length; y++) {
            const yrMeses = yrValues[y] as number[];
            if (yrMeses) {
              for (let m = 0; m < 12; m++) {
                sumMeses[m] += yrMeses[m] || 0;
              }
            }
          }
          r.meses = sumMeses;
          r.t1 = sumMeses[0] + sumMeses[1] + sumMeses[2];
          r.t2 = sumMeses[3] + sumMeses[4] + sumMeses[5];
          r.t3 = sumMeses[6] + sumMeses[7] + sumMeses[8];
          r.t4 = sumMeses[9] + sumMeses[10] + sumMeses[11];
          r.total_mov = r.t1 + r.t2 + r.t3 + r.t4;
          r.media = r.total_mov / 12;
          r.cobertura = r.media > 0 ? r.saldo / r.media : (r.saldo > 0 ? 99 : 0);
          r.sugestao = Math.max(0, (r.media * 2) - r.saldo);
          r.saldoTransferivel = Math.max(0, r.saldo - r.total_mov);
        }
      }

      const avg = r.total_mov / 12;
      let last3 = 0, prev3 = 0;
      for (let i = 1; i <= 3; i++) {
        last3 += r.meses[(currentMonthIdx - i + 12) % 12] || 0;
        prev3 += r.meses[(currentMonthIdx - i - 3 + 12) % 12] || 0;
      }

      const trend = prev3 > 0 ? (last3 / prev3) - 1 : 0;
      const trendFactor = 1 + Math.max(-0.5, Math.min(0.5, trend));
      
      let totalProjected = 0;
      const projectedDemand = [];
      for (let i = 0; i < 4; i++) {
        const val = r.meses[(currentMonthIdx + i) % 12] !== undefined ? r.meses[(currentMonthIdx + i) % 12] : avg;
        const demand = avg > 0 ? (val / avg) * avg * trendFactor : avg * trendFactor;
        projectedDemand.push(demand);
        totalProjected += demand;
      }

      const targetStock = totalProjected * 1.2; 
      const minStockOrigin = avg * 4;
      const availableSurplus = Math.max(0, Math.floor(r.saldo - minStockOrigin));
      
      const suggestedPurchase = Math.max(0, Math.ceil(targetStock - r.saldo));
      const coverage = avg > 0 ? r.saldo / (avg * trendFactor) : (r.saldo > 0 ? 99 : 0);

      let statusSignal = 'SAUDÁVEL';
      if (r.total_mov === 0 && r.saldo > 0) statusSignal = 'SEM_MOVIMENTO';
      else if (r.total_mov === 0 && r.saldo <= 0) statusSignal = 'SEM_DEMANDA';
      else if (coverage < 0.5 && r.total_mov > 0) statusSignal = 'RUPTURA';
      else if (coverage < 1.2 && r.total_mov > 0) statusSignal = 'REPOSIÇÃO';
      else if (r.saldo > r.total_mov) statusSignal = 'EXCESSO';

      const others = (transferableMap[r.cod] || []).filter(opt => opt.filial !== r.filial.split(' - ')[0]);
      const transferables = others
        .map(o => ({
          ...o,
          sameRegion: isSameRegion(r.filial, o.filial),
          surplus: o.total_mov === 0 ? o.saldo : Math.max(0, Math.floor(o.saldo - (o.total_mov / 12) * 4))
        }))
        .filter(o => o.surplus > 0)
        .sort((a, b) => {
          // Prioridade 1: Mesma região (SP x MG)
          if (a.sameRegion !== b.sameRegion) return a.sameRegion ? -1 : 1;
          // Prioridade 2: Sem giro primeiro
          if ((a.total_mov === 0) !== (b.total_mov === 0)) return a.total_mov === 0 ? -1 : 1;
          // Prioridade 3: Maior excedente
          return b.surplus - a.surplus;
        });
      
      const totalNetworkSurplus = transferables.reduce((acc, curr) => acc + curr.surplus, 0);
      const hasTransfer = totalNetworkSurplus > 0;
      const hasDemandElsewhere = others.some(o => o.total_mov > 0);

      let transferIdealFilial = '-';
      let recommendedTransferQty = 0;
      let transferJustification = '-';
      let transferDirection: 'ENTRADA' | 'SAIDA' | 'NENHUMA' = 'NENHUMA';
      let transferStatusLabel = '';
      let saldoDestino = 0;

      const isLocalNeed = (['RUPTURA', 'REPOSIÇÃO'].includes(statusSignal) || (suggestedPurchase > 0 && statusSignal === 'SAUDÁVEL')) && r.total_mov > 0;
      if (isLocalNeed && hasTransfer) {
        transferDirection = 'ENTRADA';
        const bestSource = transferables[0]; 
        transferIdealFilial = bestSource.filial;
        recommendedTransferQty = Math.min(suggestedPurchase, totalNetworkSurplus);
        
        if (recommendedTransferQty < suggestedPurchase) {
          transferStatusLabel = 'Transferência Parcial + Compra';
        } else {
          transferStatusLabel = 'Direcionado para Transferência';
        }
        
        const regTag = bestSource.sameRegion ? `(${getRegionLabel(getBranchRegion(bestSource.filial))})` : '(Outra região)';
        transferJustification = recommendedTransferQty < suggestedPurchase
          ? `Necessidade: ${suggestedPurchase}. Sobra ${regTag}: ${totalNetworkSurplus}. Compra complementar: ${suggestedPurchase - totalNetworkSurplus}.`
          : `Item em ${statusSignal.toLowerCase()}. Sobra disponível em ${bestSource.filial} ${regTag}.`;
        
        saldoDestino = r.saldo;
      }
      else if (hasDemandElsewhere && availableSurplus > 0) {
        const destinations = others
          .filter(o => o.total_mov > 0)
          .sort((a, b) => {
            const sameA = isSameRegion(r.filial, a.filial);
            const sameB = isSameRegion(r.filial, b.filial);
            if (sameA !== sameB) return sameA ? -1 : 1;
            return b.total_mov - a.total_mov;
          });
        if (destinations.length > 0) {
          transferDirection = 'SAIDA';
          const bestDest = destinations[0];
          transferIdealFilial = bestDest.filial;
          const destNeed = Math.ceil((bestDest.total_mov / 12) * 4);
          recommendedTransferQty = Math.min(availableSurplus, destNeed);
          
          transferJustification = statusSignal === 'SEM_MOVIMENTO' 
            ? `Item sem giro local (Saldo: ${r.saldo}). Demanda em ${bestDest.filial}.`
            : `Excesso de estoque local. Enviando excedente para ${bestDest.filial}.`;
          
          saldoDestino = bestDest.saldo;
          transferStatusLabel = 'Redistribuição de Excedente';
        }
      }

      const transferBalance = transferables.reduce((acc, curr) => acc + curr.surplus, 0);

      return { 
        ...r, 
        _normCod: normalizeString(r.cod),
        _normCatFab: normalizeString(r.num_cat_fab || ''),
        _normDesc: normalizeString(r.desc),
        _normFab: normalizeString(r.fab),
        _normGrupo: normalizeString(r.grupo),
        suggestedPurchase, 
        totalProjected, 
        coverage, 
        trend, 
        statusSignal, 
        projectedDemand, 
        hasTransfer, 
        transferBalance, 
        hasDemandElsewhere,
        transferIdealFilial,
        recommendedTransferQty,
        transferJustification,
        transferDirection,
        transferStatusLabel,
        availableSurplus,
        saldoDestino,
        totalNetworkSurplus
      };
    }).filter(Boolean);
  }, [data?.inventoryRecords, transferableMap, currentMonthIdx, filterAno]);

  const filteredData = useMemo(() => {
    if (!data) return null;

    if ((appMode === 'missing_items')) {
      const rawSearch = debouncedSearchTerm?.trim() || '';
      const isDoubleAsteriskSearch = rawSearch.includes('**');
      const isSingleAsteriskSearch = !isDoubleAsteriskSearch && rawSearch.includes('*');
      const isExactContainsSearch = isDoubleAsteriskSearch || isSingleAsteriskSearch;
      
      const cleanSearchTerm = isExactContainsSearch ? rawSearch.replace(/\*/g, '').trim() : rawSearch;

      const lowerSearch = cleanSearchTerm.toLowerCase();
      const normSearch = lowerSearch ? normalizeString(cleanSearchTerm) : '';
      
      const isItemCodeMatch = (r: any) => {
        if (!normSearch) return false;
        const normCod = r._normCod || normalizeString(r.cod);
        const normCatFab = r._normCatFab || normalizeString(r.num_cat_fab || '');
        if (normCod.includes(normSearch) || normCatFab.includes(normSearch)) return true;

        const rawCod = String(r.cod || '').toLowerCase().trim();
        const rawCatFab = String(r.num_cat_fab || '').toLowerCase().trim();
        if (rawCod.includes(lowerSearch) || rawCatFab.includes(lowerSearch)) return true;

        const codTokens = rawCod.split(/[^a-z0-9]+/);
        const catTokens = rawCatFab.split(/[^a-z0-9]+/);
        if (codTokens.some(t => t.includes(lowerSearch)) || catTokens.some(t => t.includes(lowerSearch))) return true;
        if (normSearch && (codTokens.map(normalizeString).some(t => t.includes(normSearch)) || catTokens.map(normalizeString).some(t => t.includes(normSearch)))) return true;

        return false;
      };

      let hasExactCodeMatch = false;
      let hasExactDescMatch = false;
      if (!isExactContainsSearch && normSearch) {
        for (let i = 0; i < enrichedInventoryRecords.length; i++) {
          const r = enrichedInventoryRecords[i];
          const normCod = r._normCod || normalizeString(r.cod);
          const normCatFab = r._normCatFab || normalizeString(r.num_cat_fab || '');
          if (normCod === normSearch || normCatFab === normSearch) {
            hasExactCodeMatch = true;
            break;
          }
          if (!hasExactDescMatch) {
            const normDesc = r._normDesc || normalizeString(r.desc);
            if (normDesc === normSearch) hasExactDescMatch = true;
          }
        }
      }

      const selectedFilialIds = selectedFiliais.length > 0
        ? new Set(selectedFiliais.map(getBranchId))
        : null;
      
      const processedBase = [];
      const criteriaCounts = { ALL: 0, COMPRA: 0, TRANSFERENCIA: 0, URGENTE: 0, COMPRAR_JA: 0, COMPRAR_BREVE: 0, OK: 0, ESTOQUE_ALTO: 0, SEM_MOVIMENTO: 0 };
      const abcMetrics = { A: { items: 0, mov: 0 }, B: { items: 0, mov: 0 }, C: { items: 0, mov: 0 } };
      
      const metricsSummary = {
        totalSaldo: 0,
        totalMov: 0,
        totalValorRuptura: 0,
        totalCapitalExcesso: 0,
        totalSemGiroValue: 0,
        totalTransferableVolume: 0,
        stockoutHighABC: 0,
        uniqueItems: new Set<string>(),
        uniqueGroups: new Set<string>(),
        itemsInStockoutCount: new Set<string>(),
        excessCount: 0,
        semGiroCount: 0,
        filialAgg: {} as Record<string, number>,
        totalSugestaoSemestre: 0,
        totalCoverageValue: 0,
        coverageCount: 0,
        transferableCount: 0,
        lowMovCount: new Set<string>()
      };

      const filialStats: Record<string, { skus: number, stock: number, skusWithStock: number, totalMatching: number }> = {};
      data.filiais.forEach(f => filialStats[f] = { totalMatching: 0, skus: 0, stock: 0, skusWithStock: 0 });

      for (const r of enrichedInventoryRecords) {
        if (filterGroup && r.grupo !== filterGroup) continue;
        if (filterFab && r.fab !== filterFab) continue;
        if (filterABC && r.curva !== filterABC) continue;

        let searchScore = 0;
        if (normSearch) {
          const normCod = (r as any)._normCod || normalizeString(r.cod);
          const normCatFab = (r as any)._normCatFab || normalizeString(r.num_cat_fab || '');
          const normDesc = (r as any)._normDesc || normalizeString(r.desc);
          const normFab = (r as any)._normFab || normalizeString(r.fab);
          const normGrupo = (r as any)._normGrupo || normalizeString(r.grupo);
          
          const rawCod = String(r.cod || '').toLowerCase();
          const rawCatFab = String(r.num_cat_fab || '').toLowerCase();
          const rawDesc = String(r.desc || '').toLowerCase();

          if (isExactContainsSearch) {
            // Quando utilizado *termo* ou **termo**, realizar a busca SOMENTE pelo N° do item (Código do item ou N° Catálogo do Fabricante)
            if (isItemCodeMatch(r)) {
              searchScore = 1000;
            } else {
              continue; // Excluir estritamente itens cujo N° do item não contenha o termo pesquisado
            }
          } else if (hasExactCodeMatch) {
            if (normCod === normSearch || normCatFab === normSearch) {
              searchScore = 1000;
            } else {
              continue;
            }
          } else if (hasExactDescMatch) {
            if (normDesc === normSearch) {
              searchScore = 1000;
            } else {
              continue;
            }
          } else {
            // 1º → Correspondência exata do “N° do item” ou “N° Catálogo Fabricante”
            if (normCod === normSearch || normCatFab === normSearch) searchScore = 1000;
            // 2º → Correspondência parcial do “N° do item” ou “N° Catálogo Fabricante”
            else if (normCod.startsWith(normSearch) || normCatFab.startsWith(normSearch)) searchScore = 800;
            else if (normCod.includes(normSearch) || normCatFab.includes(normSearch)) searchScore = 600;
            // 3º → Correspondência exata da “Descrição do item”
            else if (normDesc === normSearch) searchScore = 400;
            // 4º → Correspondência parcial da “Descrição do item”
            else if (normDesc.startsWith(normSearch)) searchScore = 300;
            else if (normDesc.includes(normSearch)) searchScore = 200;
            // 5º → Correspondência aproximada / outros campos
            else if (normFab.includes(normSearch) || normGrupo.includes(normSearch)) searchScore = 50;
            
            if (searchScore === 0) continue;
          }
        }

        if (filialStats[r.filial]) {
          filialStats[r.filial].totalMatching++;
          filialStats[r.filial].skus++;
          filialStats[r.filial].stock += (r.saldo || 0);
          if (r.saldo > 0) filialStats[r.filial].skusWithStock++;
        }

        const isBranchMatch = !selectedFilialIds || selectedFilialIds.has(getBranchId(r.filial));
        if (isBranchMatch) {
          const { statusSignal, suggestedPurchase, hasTransfer, transferDirection, coverage } = r;
          let pass = true;
          if (filterCriterio) {
            const act = (['RUPTURA', 'REPOSIÇÃO'].includes(statusSignal) || (suggestedPurchase > 0 && statusSignal === 'SAUDÁVEL')) && r.total_mov > 0;
            if (filterCriterio === 'COMPRA') pass = act;
            else if (filterCriterio === 'TRANSFERENCIA') pass = transferDirection === 'SAIDA';
            else if (filterCriterio === 'URGENTE') pass = statusSignal === 'RUPTURA';
            else if (filterCriterio === 'COMPRAR_JA') pass = statusSignal === 'REPOSIÇÃO';
            else if (filterCriterio === 'COMPRAR_BREVE') pass = suggestedPurchase > 0 && statusSignal === 'SAUDÁVEL';
            else if (filterCriterio === 'OK') pass = statusSignal === 'SAUDÁVEL' && suggestedPurchase === 0;
            else if (filterCriterio === 'ESTOQUE_ALTO') pass = statusSignal === 'EXCESSO';
            else if (filterCriterio === 'SEM_MOVIMENTO') pass = statusSignal === 'SEM_MOVIMENTO';
          }
          
          if (pass) {
            processedBase.push(normSearch ? { ...r, _searchScore: searchScore } : r);
          }

          criteriaCounts.ALL++;
          const act = (['RUPTURA', 'REPOSIÇÃO'].includes(statusSignal) || (suggestedPurchase > 0 && statusSignal === 'SAUDÁVEL')) && r.total_mov > 0;
          if (act) criteriaCounts.COMPRA++;
          if (transferDirection === 'SAIDA') criteriaCounts.TRANSFERENCIA++;
          if (statusSignal === 'RUPTURA') criteriaCounts.URGENTE++;
          if (statusSignal === 'REPOSIÇÃO') criteriaCounts.COMPRAR_JA++;
          if (suggestedPurchase > 0 && statusSignal === 'SAUDÁVEL') criteriaCounts.COMPRAR_BREVE++;
          if (statusSignal === 'SAUDÁVEL' && suggestedPurchase === 0) criteriaCounts.OK++;
          if (statusSignal === 'EXCESSO') criteriaCounts.ESTOQUE_ALTO++;
          if (statusSignal === 'SEM_MOVIMENTO') criteriaCounts.SEM_MOVIMENTO++;

          if (abcMetrics[r.curva as keyof typeof abcMetrics]) {
            abcMetrics[r.curva as keyof typeof abcMetrics].items++;
            abcMetrics[r.curva as keyof typeof abcMetrics].mov += r.total_mov;
          }

          metricsSummary.totalSaldo += r.saldo;
          metricsSummary.totalMov += r.total_mov;
          metricsSummary.totalValorRuptura += (r.valor_ruptura || 0);
          if (statusSignal === 'EXCESSO') { metricsSummary.totalCapitalExcesso += (r.capital_parado || 0); metricsSummary.excessCount++; }
          if (statusSignal === 'SEM_MOVIMENTO') { metricsSummary.totalSemGiroValue += (r.capital_parado || 0); metricsSummary.semGiroCount++; }
          metricsSummary.totalTransferableVolume += (r.saldoTransferivel || 0);
          metricsSummary.uniqueItems.add(r.cod);
          if (r.grupo) metricsSummary.uniqueGroups.add(r.grupo);
          metricsSummary.totalSugestaoSemestre += suggestedPurchase;
          if (coverage !== undefined) { metricsSummary.totalCoverageValue += coverage; metricsSummary.coverageCount++; }
          metricsSummary.filialAgg[r.filial] = (metricsSummary.filialAgg[r.filial] || 0) + r.saldo;
          if (r.curva === 'A' && r.saldo <= 0) metricsSummary.stockoutHighABC++;
          if (r.saldo <= 0 && r.total_mov > 0) metricsSummary.itemsInStockoutCount.add(r.cod);
          if (r.total_mov > 0 && r.total_mov < 5) metricsSummary.lowMovCount.add(r.cod);
          if (r.saldo <= 0 && hasTransfer) metricsSummary.transferableCount++;
        }
      }

      return {
        inventory: {
          filtered: normSearch 
            ? processedBase.sort((a, b) => b._searchScore - a._searchScore || PT_COLLATOR.compare(a.desc || '', b.desc || ''))
            : processedBase.sort((a, b) => PT_COLLATOR.compare(a.desc || '', b.desc || '')),
          counts: criteriaCounts,
          critDistribution: Object.entries(criteriaCounts).filter(([n]) => !['ALL', 'COMPRA', 'TRANSFERENCIA'].includes(n)).map(([name, value]) => ({ name, value })),
          abcData: Object.entries(abcMetrics).map(([name, data]) => ({ name, items: data.items, mov: data.mov })),
          currentMonthIdx,
          transferableMap,
          filialStats,
          metrics: {
            ...metricsSummary,
            uniqueItems: metricsSummary.uniqueItems.size,
            uniqueGroups: metricsSummary.uniqueGroups.size,
            itemsInStockoutCount: metricsSummary.itemsInStockoutCount.size,
            lowMovCount: metricsSummary.lowMovCount.size,
            avgCoverage: metricsSummary.coverageCount > 0 ? metricsSummary.totalCoverageValue / metricsSummary.coverageCount : 0,
            criticalFiliaisCount: Object.keys(metricsSummary.filialAgg).length,
            totalItemsCount: metricsSummary.uniqueItems.size
          },
          availableGroups: staticInventoryFilters.groups,
          availableFabs: staticInventoryFilters.fabs,
          availableFiliais: staticInventoryFilters.filiais
        }
      };
    }

    const availableYears = [...new Set((data.records || []).map(r => r.ano).filter(Boolean))].sort((a, b) => Number(b) - Number(a));

    const selectedFilialIdsFinance = selectedFiliais.length > 0 ? new Set(selectedFiliais.map(getBranchId)) : null;
    const res = { total: 0, nfs: new Set(), partners: new Set(), totalVolume: 0, items: new Set(), partnerAgg: {} as any, groupAgg: {} as any, filialAgg: {} as any, monthly: Array.from({ length: 12 }, (_, i) => ({ name: MONTH_NAMES[i], value: 0 })) };
    (data.records || []).forEach(r => {
      const isBranchMatch = !selectedFilialIdsFinance || selectedFilialIdsFinance.has(getBranchId(r.filial));
      const match = isBranchMatch && 
                    (!filterPartner || r.parceiro === filterPartner) && 
                    (!filterGroup || r.grupo === filterGroup) &&
                    (!filterFab || r.fab === filterFab) &&
                    (!filterComprador || r.comprador === filterComprador) &&
                    (!filterAno || String(r.ano) === filterAno);
      if (match) {
        res.total += r.total;
        res.nfs.add(`${r.nf}|${r.parceiro}`);
        res.partners.add(r.parceiro);
        res.totalVolume += r.qtde;
        res.items.add(r.codItem);
        res.monthly[r.mes - 1].value += r.total;
        res.partnerAgg[r.parceiro] = (res.partnerAgg[r.parceiro] || 0) + r.total;
        const g = r.grupo || 'OUTROS';
        res.groupAgg[g] = (res.groupAgg[g] || 0) + r.total;
        res.filialAgg[r.filial] = (res.filialAgg[r.filial] || 0) + r.total;
      }
    });

    const topPartners = Object.entries(res.partnerAgg).sort((a: any, b: any) => b[1] - a[1]).slice(0, 15).map(([name, value]: any) => ({ name, value }));
    const top15Groups = Object.entries(res.groupAgg).sort((a: any, b: any) => b[1] - a[1]).slice(0, 15).map(([name, value]: any) => ({ name: name.length > 25 ? name.slice(0, 23) + '...' : name, fullName: name, value }));
    const availablePartners = [...new Set((data.records || []).map(r => r.parceiro))].sort();
    const availableGroups = [...new Set((data.records || []).map(r => r.grupo || 'OUTROS'))].sort();
    const availableFabs = [...new Set((data.records || []).filter(r => r.fab && r.fab !== 'N/I').map(r => r.fab!))].sort();
    const availableCompradores = [...new Set((data.records || []).map(r => r.comprador || 'Outros'))].sort();

    const latestMonth = data.latestMonth || 1;
    let deltas: any = {};
    if (appMode === 'sales' || appMode === 'purchases') {
      const cRecs = (data.records || []).filter(r => r.mes === latestMonth);
      const pRecs = (data.records || []).filter(r => r.mes === latestMonth - 1);
      const cTotal = cRecs.reduce((a, r) => a + r.total, 0);
      const pTotal = pRecs.reduce((a, r) => a + r.total, 0);
      deltas.deltaTotal = pTotal > 0 ? ((cTotal - pTotal) / pTotal) * 100 : 0;
      deltas.deltaPartners = new Set(cRecs.map(r => r.parceiro)).size - new Set(pRecs.map(r => r.parceiro)).size;
      deltas.deltaNFs = new Set(cRecs.map(r => `${r.nf}|${r.parceiro}`)).size - new Set(pRecs.map(r => `${r.nf}|${r.parceiro}`)).size;
    }

    return {
      kpis: { total: res.total, nfs: res.nfs.size, partners: res.partners.size, items: res.items.size, totalVolume: res.totalVolume, ...deltas },
      latestMonthLabel: MONTH_NAMES[latestMonth - 1],
      monthly: res.monthly,
      topPartners,
      top15Groups,
      filialAgg: res.filialAgg,
      availablePartners,
      availableGroups,
      availableFabs,
      availableCompradores,
      availableYears
    };
  }, [data, appMode, enrichedInventoryRecords, filterPartner, filterGroup, filterFab, filterComprador, filterCriterio, filterABC, filterAno, debouncedSearchTerm, selectedFiliais, staticInventoryFilters, transferableMap, currentMonthIdx]);

  const shouldHideSidebar = true;

  return (
    <div className={`min-h-screen bg-brand-bg relative flex overflow-hidden ${theme === 'dark' ? 'dark' : ''}`}>
      {/* Main Content Area */}
      <div className="flex-1 flex flex-col relative overflow-hidden bg-brand-bg transition-all duration-300">
        <AnimatePresence mode="wait">
          {activeModule === 'sem_giro' ? (
            <motion.div key="sem_giro" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }} className="flex-1 overflow-auto">
               <SemGiroDashboardView />
            </motion.div>
          ) : activeModule === 'users' && isAdmin ? (
            <motion.div key="users" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }} className="flex-1 overflow-auto p-8">
               <UsersManagement />
            </motion.div>
          ) : activeModule === 'audit' && isAdmin ? (
            <motion.div key="audit" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }} className="flex-1 overflow-auto p-8">
               <AuditLogs />
            </motion.div>
          ) : isAdmin && !['dashboard', 'predictive', 'transfers', 'purchases'].includes(activeModule) ? (
            <motion.div key="generic" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }} className="flex-1 flex flex-col items-center justify-center p-8 text-center uppercase">
               <Cpu className="w-16 h-16 text-brand-blue mb-4 opacity-20" />
               <h2 className="text-2xl font-black mb-2 tracking-tight text-brand-text-primary dark:text-white">{activeModule}</h2>
               <p className="text-brand-text-secondary max-w-md font-mono text-[10px] tracking-widest leading-loose">
                 ESTE MÓDULO ESTÁ SENDO CONFIGURADO E ESTARÁ DISPONÍVEL EM BREVE.
               </p>
            </motion.div>
          ) : ['dashboard', 'predictive', 'transfers', 'purchases'].includes(activeModule) ? (
            <AnimatePresence mode="wait">
              {screen === 'selection' ? (
            <motion.div 
              key="selection"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.05 }}
              className="h-screen flex flex-col items-center justify-center p-6 text-center relative"
            >
              <div className="absolute top-8 right-8 flex items-center gap-3">
                <div className="flex flex-col items-end hidden xs:flex">
                  <span className="text-[10px] font-black text-brand-text-primary dark:text-gray-200 uppercase leading-none">{profile?.displayName}</span>
                  <span className="text-[8px] text-brand-text-secondary opacity-50 font-mono italic uppercase tracking-tighter">{profile?.role}</span>
                </div>
                <button 
                  onClick={toggleTheme}
                  className="p-3 bg-brand-container border border-brand-border rounded-2xl text-brand-text-secondary hover:text-brand-blue hover:bg-brand-blue/5 transition-all shadow-xl premium-glass backdrop-blur-xl"
                >
                  {theme === 'light' ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
                </button>
              </div>
              <div className="w-16 h-16 bg-brand-blue rounded-2xl flex items-center justify-center mb-6 shadow-xl shadow-brand-blue/20 animate-float">
                <LayoutDashboard className="text-white w-8 h-8" />
              </div>
              <h1 className="text-4xl font-black tracking-tight mb-12 uppercase italic text-black dark:text-white font-sans">SELECIONE A DASHBOARD</h1>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 w-full max-w-7xl px-4">
                <DashboardOption 
                  onClick={() => { setAppMode('purchases'); setScreen('upload'); }}
                  icon={<TrendingDown className="text-brand-blue w-12 h-12" />}
                  label="FINANCEIRO"
                  title="DASHBOARD COMPRAS"
                  description="Análise profunda de fornecedores, redução de custos e otimização do mix."
                  accent="blue"
                  subIcon={<ShoppingCart className="w-32 h-32" />}
                />
                <DashboardOption 
                  onClick={() => { 
                    setAppMode('missing_items'); 
                    setScreen('upload');
                  }}
                  icon={<AlertCircle className="text-brand-yellow w-12 h-12" />}
                  label="LOGÍSTICA"
                  title="PRODUTOS EM FALTA"
                  description="Monitoramento inteligente de ruptura, excesso e sugestão de compras automático."
                  accent="yellow"
                  subIcon={<PackageSearch className="w-32 h-32" />}
                />
                <DashboardOption 
                  onClick={() => { setAppMode('sales'); setScreen('upload'); }}
                  icon={<SlidersHorizontal className="text-emerald-500 w-12 h-12" />}
                  label="PARAMETRIZAÇÃO"
                  title="ESTOQUE MÍN / MÁX"
                  description="Definição de estoque mínimo e máximo por SKU/filial via planilha Excel com edição e cálculo de reposição."
                  accent="green"
                  subIcon={<Layers className="w-32 h-32" />}
                />
                <DashboardOption 
                  onClick={() => setActiveModule('sem_giro')}
                  icon={<Package className="text-emerald-500 w-12 h-12" />}
                  label="ESTOQUE PARADO"
                  title="ITENS SEM GIRO"
                  description="Análise de itens sem giro em 2026 e sugestão inteligente de transferências entre filiais."
                  accent="green"
                  subIcon={<ArrowRightLeft className="w-32 h-32" />}
                />
              </div>
            </motion.div>
          ) : screen === 'upload' ? (
            <motion.div 
              key="upload"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.05 }}
              className="h-screen flex flex-col items-center justify-center p-6 text-center relative"
            >
              {/* Back to selection */}
              <button 
                onClick={resetToSelection}
                className="absolute top-8 left-8 p-3 bg-brand-container border border-brand-border rounded-2xl text-brand-text-secondary hover:text-brand-blue hover:bg-brand-blue/5 transition-all shadow-xl"
              >
                <ArrowRight className="w-5 h-5 rotate-180" />
              </button>

              <div className="absolute top-8 right-8 flex items-center gap-3">
                <button 
                  onClick={toggleTheme}
                  className="p-3 bg-brand-container border border-brand-border rounded-2xl text-brand-text-secondary hover:text-brand-blue hover:bg-brand-blue/5 transition-all shadow-xl premium-glass backdrop-blur-xl"
                >
                  {theme === 'light' ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
                </button>
              </div>

              <div className={`w-16 h-16 ${dashboardConfig.barColor} rounded-2xl flex items-center justify-center mb-6 shadow-xl animate-bounce-slow`}>
                <dashboardConfig.icon className="text-white w-8 h-8" />
              </div>
              <h1 className="text-3xl font-black tracking-tight mb-2 text-brand-text-primary dark:text-white uppercase">{dashboardConfig.title}</h1>
              <p className="text-brand-text-secondary max-w-md mb-8 font-mono text-[10px] uppercase tracking-widest leading-loose">
                TRANSFORME PLANILHAS BRUTAS DE ERP EM INSIGHTS ESTRATÉGICOS. 
                RECONCILIAÇÃO AUTOMÁTICA DE FILIAIS E {dashboardConfig.partnersLabel.toUpperCase()}.
              </p>
              
              <div 
                  className="w-full max-w-lg border-2 border-dashed border-brand-border rounded-[2.5rem] bg-brand-container/50 p-12 cursor-pointer hover:border-brand-blue/50 hover:bg-brand-blue/5 transition-all group relative premium-glass overflow-hidden"
                  onDragOver={e => e.preventDefault()}
                  onDrop={handleFileUpload}
                >
                  {/* Subtle Background Animation */}
                  <div className="absolute inset-0 bg-gradient-to-br from-brand-blue/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                  
                  <input 
                    type="file" 
                    className="absolute inset-0 opacity-0 cursor-pointer z-10" 
                    onChange={handleFileUpload}
                    accept=".xlsx,.xls,.csv"
                  />
                  <div className="relative z-0">
                    <div className="w-16 h-16 bg-brand-blue/10 rounded-2xl flex items-center justify-center mx-auto mb-6 group-hover:scale-110 transition-transform duration-500 border border-brand-blue/20">
                      <Upload className="w-8 h-8 text-brand-blue" />
                    </div>
                    <h3 className="text-xl font-black mb-1 text-brand-text-primary dark:text-white uppercase tracking-tight">Arraste sua planilha aqui</h3>
                    <p className="text-[10px] text-brand-text-secondary font-mono uppercase tracking-[0.2em] opacity-60">Suporte para .xlsx, .xls ou .csv</p>
                  </div>
                </div>

                {appMode === 'sales' && (
                  <div className="mt-4 flex items-center gap-2">
                    <span className="text-[10px] text-brand-text-secondary font-mono">Deseja um modelo pronto?</span>
                    <button
                      onClick={(e) => { e.stopPropagation(); downloadMinMaxTemplateExcel(); }}
                      className="text-[10px] text-emerald-500 hover:text-emerald-400 font-bold underline font-mono flex items-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3 h-3" /> Baixar Planilha Modelo de Estoque Mín/Máx (.xlsx)
                    </button>
                  </div>
                )}

              <button 
                onClick={resetToSelection}
                className="mt-8 px-6 py-2 rounded-xl bg-brand-container border border-brand-border text-[9px] font-black text-brand-text-secondary hover:text-brand-blue hover:border-brand-blue/30 transition-all uppercase tracking-[0.3em] flex items-center gap-3"
              >
                <RefreshCcw className="w-3.5 h-3.5" /> ALTERAR MÓDULO DASHBOARD
              </button>
            </motion.div>
          ) : screen === 'processing' ? (
          <motion.div 
            key="processing"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="h-screen flex flex-col items-center justify-center p-6 relative"
          >
            <div className="absolute top-8 right-8 flex items-center gap-3">
              <div className="flex flex-col items-end hidden xs:flex">
                <span className="text-[10px] font-black text-brand-text-primary dark:text-gray-200 uppercase leading-none">{user?.displayName}</span>
                <span className="text-[8px] text-brand-text-secondary opacity-50 font-mono">{user?.email}</span>
              </div>
              <button 
                onClick={toggleTheme}
                className="p-3 bg-brand-container border border-brand-border rounded-2xl text-brand-text-secondary hover:text-brand-blue hover:bg-brand-blue/5 transition-all shadow-xl premium-glass backdrop-blur-xl"
                title={theme === 'light' ? "Modo Escuro" : "Modo Claro"}
              >
                {theme === 'light' ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
              </button>
            </div>
            <div className="w-12 h-12 border-4 border-brand-card border-t-brand-blue rounded-full animate-spin mb-8" />
            <h2 className="text-xl font-semibold mb-6">
              {appMode === 'purchases' ? "Processando dados de compras..." : appMode === 'sales' ? "Processando dados de estoque mínimo e máximo..." : "Processando dados de estoque..."}
            </h2>
            <div className="w-full max-w-sm space-y-2">
              {steps.map((step, idx) => (
                <div 
                  key={step} 
                  className={`flex items-center gap-3 p-3 rounded-lg border transition-all ${
                      idx === processingStep 
                        ? 'border-brand-blue bg-brand-blue/5 text-brand-blue' 
                        : idx < processingStep 
                          ? 'border-brand-green/20 text-brand-green' 
                          : 'border-brand-border text-brand-text-secondary'
                  }`}
                >
                  <div className={`w-2 h-2 rounded-full ${
                    idx === processingStep ? 'bg-brand-blue animate-pulse shadow-[0_0_8px_#4f7cff]' : idx < processingStep ? 'bg-brand-green' : 'bg-gray-700'
                  }`} />
                  <span className="text-sm">{step}</span>
                </div>
              ))}
            </div>
          </motion.div>
        ) : screen === 'error' ? (
          <motion.div 
            key="error"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="h-screen flex flex-col items-center justify-center p-6 text-center"
          >
            <AlertCircle className="w-16 h-16 text-brand-red mb-4" />
            <h2 className="text-2xl font-bold mb-2">Erro ao processar planilha</h2>
            <p className="text-gray-400 mb-8 max-w-md">{error}</p>
            <button 
              onClick={() => setScreen('upload')}
              className="px-6 py-2 bg-brand-blue text-white rounded-lg hover:bg-brand-blue/80 transition-colors flex items-center gap-2"
            >
              <RefreshCcw className="w-4 h-4" />
              Tentar Novamente
            </button>
          </motion.div>
        ) : screen === 'dashboard' && data && (filteredData || appMode === 'sales') ? (
          <motion.div 
            key="dashboard"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex flex-col h-screen overflow-y-auto"
          >
            {loadingDrive && (
              <div className="fixed bottom-8 right-8 z-[200] bg-brand-blue text-white px-4 py-2 rounded-full text-[10px] font-black uppercase tracking-widest shadow-2xl flex items-center gap-2 animate-pulse border border-white/20">
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                Atualizando Dados (Drive)
              </div>
            )}
            <header className="sticky top-0 z-50 bg-brand-bg/80 backdrop-blur-xl border-b border-brand-border/50">
              <div className={`mx-auto px-6 py-4 flex flex-col md:flex-row items-center justify-between gap-6 ${shouldHideSidebar ? 'max-w-full' : 'max-w-[1600px]'}`}>
                <div className="flex items-center gap-6">
                  <div className="flex items-center gap-4 group cursor-pointer" onClick={() => setScreen('selection')}>
                    <div className="flex items-center gap-3">
                      <div className={`w-10 h-10 ${dashboardConfig.barColor} rounded-xl flex items-center justify-center shadow-lg transition-transform group-hover:scale-110`}>
                        <dashboardConfig.icon className="w-6 h-6 text-white" />
                      </div>
                      <h1 className="text-lg font-black tracking-tight text-brand-text-primary dark:text-white leading-tight hidden xs:block">CORTEX<span className="text-brand-blue">.AI</span></h1>
                    </div>
                    
                    <div className="h-6 w-px bg-brand-border hidden md:block" />
                    
                    <div className="flex flex-col">
                      <h2 className="text-[15px] font-black text-brand-text-primary dark:text-white uppercase tracking-tighter leading-none mb-1">
                        {appMode === 'missing_items' ? 'Movimentação de Estoque' : 
                         appMode === 'purchases' ? 'Inteligência de Compras' : 'Estoque Mínimo & Máximo'}
                      </h2>
                      <div className="flex items-center gap-1.5">
                        <div className="w-1.5 h-1.5 bg-brand-green rounded-full shadow-[0_0_8px_#10b981]" />
                        <p className="text-[9px] font-bold text-brand-text-secondary uppercase tracking-[0.2em] font-mono opacity-50">Enterprise Engine</p>
                      </div>
                    </div>
                  </div>

                  <div className="h-8 w-px bg-brand-border mx-2 hidden lg:block" />

                  {/* Mode Switcher */}
                  {appMode === 'missing_items' && (
                    <div className="flex items-center gap-2.5 px-4 py-2 bg-brand-yellow/10 border border-brand-yellow/20 rounded-xl">
                      <AlertCircle className="w-4 h-4 text-brand-yellow" />
                      <span className="text-[10px] font-black uppercase tracking-widest text-brand-yellow">Estoque</span>
                    </div>
                  )}
                  {appMode === 'sales' && (
                    <div className="flex items-center gap-2.5 px-4 py-2 bg-emerald-500/10 border border-emerald-500/20 rounded-xl">
                      <SlidersHorizontal className="w-4 h-4 text-emerald-500" />
                      <span className="text-[10px] font-black uppercase tracking-widest text-emerald-500">Mín / Máx</span>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {/* Fixed Filters */}
                  <div className="flex items-center gap-2">
                    <div className="relative group">
                      <select 
                        className="bg-brand-card dark:bg-[#182338] border border-brand-border dark:border-slate-600/60 rounded-xl pl-8 pr-4 py-2.5 text-[10px] font-black uppercase tracking-wider outline-none transition-all appearance-none cursor-pointer focus:ring-4 focus:ring-brand-blue/15 focus:border-brand-blue w-[160px] text-brand-text-primary dark:text-slate-100 shadow-soft hover:border-brand-blue/60"
                        value={filterGroup}
                        onChange={e => setFilterGroup(e.target.value)}
                      >
                        <option value="" className="bg-white dark:bg-[#182338] text-slate-900 dark:text-slate-100">Grupo: Todos</option>
                        {(appMode === 'missing_items' ? (filteredData.inventory?.availableGroups || []) : (filteredData.availableGroups || [])).map((g: string) => (
                          <option key={g} value={g} className="bg-white dark:bg-[#182338] text-slate-900 dark:text-slate-100">{g}</option>
                        ))}
                      </select>
                      <Layers className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-brand-text-secondary opacity-75 group-focus-within:text-brand-blue transition-colors" />
                    </div>

                    {appMode === 'purchases' && (
                    <div className="relative group">
                      <select 
                        className="bg-brand-card dark:bg-[#182338] border border-brand-border dark:border-slate-600/60 rounded-xl pl-8 pr-4 py-2.5 text-[10px] font-black uppercase tracking-wider outline-none transition-all appearance-none cursor-pointer focus:ring-4 focus:ring-brand-blue/15 focus:border-brand-blue w-[180px] text-brand-text-primary dark:text-slate-100 shadow-soft hover:border-brand-blue/60"
                        value={filterComprador}
                        onChange={e => setFilterComprador(e.target.value)}
                      >
                        <option value="" className="bg-white dark:bg-[#182338] text-slate-900 dark:text-slate-100">Comprador: Todos</option>
                        {(filteredData.availableCompradores || []).map((c: string) => (
                          <option key={c} value={c} className="bg-white dark:bg-[#182338] text-slate-900 dark:text-slate-100">{c}</option>
                        ))}
                      </select>
                      <Users className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-brand-text-secondary opacity-75 group-focus-within:text-brand-blue transition-colors" />
                    </div>
                    )}

                    {appMode === 'missing_items' && (
                    <div className="relative group">
                      <select 
                        className="bg-brand-card dark:bg-[#182338] border border-brand-border dark:border-slate-600/60 rounded-xl pl-8 pr-4 py-2.5 text-[10px] font-black uppercase tracking-wider outline-none transition-all appearance-none cursor-pointer focus:ring-4 focus:ring-brand-blue/15 focus:border-brand-blue w-[160px] text-brand-text-primary dark:text-slate-100 shadow-soft hover:border-brand-blue/60"
                        value={filterFab}
                        onChange={e => setFilterFab(e.target.value)}
                      >
                        <option value="" className="bg-white dark:bg-[#182338] text-slate-900 dark:text-slate-100">Marca: Todos</option>
                        {(appMode === 'missing_items' ? (filteredData.inventory?.availableFabs || []) : (filteredData.availableFabs || [])).map((f: string) => (
                          <option key={f} value={f} className="bg-white dark:bg-[#182338] text-slate-900 dark:text-slate-100">{f}</option>
                        ))}
                      </select>
                      <Tag className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-brand-text-secondary opacity-75 group-focus-within:text-brand-blue transition-colors" />
                    </div>
                    )}

                    {appMode === 'missing_items' && (
                    <div className="relative group">
                      <select 
                        className="bg-brand-card dark:bg-[#182338] border border-brand-border dark:border-slate-600/60 rounded-xl pl-8 pr-4 py-2.5 text-[10px] font-black uppercase tracking-wider outline-none transition-all appearance-none cursor-pointer focus:ring-4 focus:ring-brand-blue/15 focus:border-brand-blue w-[120px] text-brand-text-primary dark:text-slate-100 shadow-soft hover:border-brand-blue/60"
                        value={filterABC}
                        onChange={e => setFilterABC(e.target.value)}
                      >
                        <option value="" className="bg-white dark:bg-[#182338] text-slate-900 dark:text-slate-100">Curva: Todas</option>
                        {['A', 'B', 'C'].map((abc) => (
                          <option key={abc} value={abc} className="bg-white dark:bg-[#182338] text-slate-900 dark:text-slate-100">Curva {abc}</option>
                        ))}
                      </select>
                      <PieChart className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-brand-text-secondary opacity-75 group-focus-within:text-brand-blue transition-colors" />
                    </div>
                    )}

                    {(appMode === 'sales' || appMode === 'purchases' || appMode === 'missing_items') && (
                    <div className="relative group">
                      <select 
                        className="bg-brand-card dark:bg-[#182338] border border-brand-border dark:border-slate-600/60 rounded-xl pl-8 pr-4 py-2.5 text-[10px] font-black uppercase tracking-wider outline-none transition-all appearance-none cursor-pointer focus:ring-4 focus:ring-brand-blue/15 focus:border-brand-blue w-[120px] text-brand-text-primary dark:text-slate-100 shadow-soft hover:border-brand-blue/60"
                        value={filterAno}
                        onChange={e => setFilterAno(e.target.value)}
                      >
                        <option value="" className="bg-white dark:bg-[#182338] text-slate-900 dark:text-slate-100">Ano: Todos</option>
                        {(appMode === 'missing_items' ? (data?.availableYears || []) : (filteredData?.availableYears || [])).map((yr: string | number) => (
                          <option key={yr} value={yr} className="bg-white dark:bg-[#182338] text-slate-900 dark:text-slate-100">{yr}</option>
                        ))}
                      </select>
                      <Calendar className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-brand-text-secondary opacity-75 group-focus-within:text-brand-blue transition-colors" />
                    </div>
                    )}
                  </div>

                  <div className="h-8 w-px bg-brand-border mx-1 hidden xl:block" />

                  <div className="relative group">
                    <input 
                      type="text"
                      placeholder="Pesquisar (*termo* busca somente por N° do Item)..."
                      className="bg-brand-card dark:bg-[#0f172a] border border-brand-border dark:border-slate-600/60 rounded-xl pl-10 pr-10 py-2.5 text-[11px] font-black w-[310px] focus:w-[420px] focus:ring-4 focus:ring-brand-blue/15 focus:border-brand-blue outline-none transition-all placeholder:text-brand-text-secondary/70 text-brand-text-primary dark:text-slate-100 shadow-soft hover:border-brand-blue/50"
                      value={searchTerm}
                      onChange={e => setSearchTerm(e.target.value)}
                      title="Pesquise por N° Catálogo, Código ou Descrição. Use *termo* ou **termo** para buscar EXCLUSIVAMENTE pelo N° do item."
                    />
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-brand-text-secondary opacity-75 group-focus-within:text-brand-blue group-focus-within:opacity-100 transition-all" />
                    {searchTerm && (
                      <button 
                        onClick={() => setSearchTerm('')}
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1 hover:bg-black/10 dark:hover:bg-white/10 rounded-full transition-colors"
                        title="Limpar busca"
                      >
                        <X className="w-3 h-3 text-brand-text-secondary" />
                      </button>
                    )}
                  </div>

                  <div className="h-8 w-px bg-brand-border mx-1 hidden lg:block" />

                  <div className="flex bg-brand-card dark:bg-[#0f172a] border border-brand-border dark:border-slate-600/60 rounded-xl p-0.5 gap-0.5 shadow-inner">
                    <button
                      onClick={() => setTheme('light')}
                      className={`p-2 rounded-lg transition-all flex items-center gap-2 text-[9px] font-black uppercase tracking-widest shrink-0 ${
                        theme === 'light' 
                          ? 'bg-brand-blue text-white shadow-lg shadow-brand-blue/30 scale-[1.02] z-10' 
                          : 'text-brand-text-secondary hover:text-brand-text-primary hover:bg-brand-hover dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-800'
                      }`}
                    >
                      <Sun className="w-3.5 h-3.5" />
                      Claro
                    </button>
                    <button
                      onClick={() => setTheme('dark')}
                      className={`p-2 rounded-lg transition-all flex items-center gap-2 text-[9px] font-black uppercase tracking-widest shrink-0 ${
                        theme === 'dark' 
                          ? 'bg-brand-blue text-white shadow-lg shadow-brand-blue/30 scale-[1.02] z-10' 
                          : 'text-brand-text-secondary hover:text-brand-text-primary hover:bg-brand-hover dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-800'
                      }`}
                    >
                      <Moon className="w-3.5 h-3.5" />
                      Escuro
                    </button>
                  </div>

                  <div className="h-8 w-px bg-brand-border mx-1 hidden lg:block" />

                  <div className="flex items-center gap-3">
                    <div className="flex flex-col items-end hidden xs:flex">
                      <span className="text-[9px] font-black text-brand-text-primary dark:text-white uppercase leading-none">{user?.displayName || 'Usuário'}</span>
                      <span className="text-[8px] text-brand-text-secondary opacity-50 font-mono">{user?.email}</span>
                    </div>
                  </div>

                  <div className="h-8 w-px bg-brand-border mx-1 hidden lg:block" />

                  {/* Seletor Rápido de Dashboard: Análise Mín/Máx 4 Etapas vs Produtos em Falta */}
                  <div className="flex bg-brand-card dark:bg-black/60 border border-brand-border dark:border-white/5 rounded-xl p-0.5 gap-0.5 shadow-inner" title="Mudar Dashboard">
                    <button
                      onClick={() => { setActiveModule('dashboard'); setAppMode('missing_items'); }}
                      className={`p-2 rounded-lg transition-all flex items-center gap-1.5 text-[9px] font-black uppercase tracking-widest shrink-0 cursor-pointer ${
                        activeModule === 'dashboard' && appMode === 'missing_items' 
                          ? 'bg-brand-blue text-white shadow-lg shadow-brand-blue/30 scale-[1.02] z-10' 
                          : 'text-brand-text-secondary hover:text-brand-text-primary hover:bg-brand-hover dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/5'
                      }`}
                      title="Produtos em Falta"
                    >
                      <PackageSearch className="w-3.5 h-3.5" />
                      Produtos em Falta
                    </button>
                  </div>

                  <div className="h-8 w-px bg-brand-border mx-1 hidden lg:block" />

                  {/* Controle de Layout: Grid vs Table view */}
                  {appMode === 'missing_items' && (
                    <div className="flex bg-brand-card dark:bg-black/60 border border-brand-border dark:border-white/5 rounded-xl p-0.5 gap-0.5 shadow-inner" title="Controle de Layout">
                      <button
                        onClick={() => setViewType('table')}
                        className={`p-2 rounded-lg transition-all flex items-center gap-1.5 text-[9px] font-black uppercase tracking-widest shrink-0 ${
                          viewType === 'table' 
                            ? 'bg-brand-blue text-white shadow-lg shadow-brand-blue/30 scale-[1.02] z-10' 
                            : 'text-brand-text-secondary hover:text-brand-text-primary hover:bg-brand-hover dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/5'
                        }`}
                        title="Visualização em Lista/Tabela"
                      >
                        <TableProperties className="w-3.5 h-3.5" />
                        Tabela
                      </button>
                      <button
                        onClick={() => setViewType('grid')}
                        className={`p-2 rounded-lg transition-all flex items-center gap-1.5 text-[9px] font-black uppercase tracking-widest shrink-0 ${
                          viewType === 'grid' 
                            ? 'bg-brand-blue text-white shadow-lg shadow-brand-blue/30 scale-[1.02] z-10' 
                            : 'text-brand-text-secondary hover:text-brand-text-primary hover:bg-brand-hover dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/5'
                        }`}
                        title="Visualização em Grade/Card"
                      >
                        <LayoutGrid className="w-3.5 h-3.5" />
                        Grade
                      </button>
                    </div>
                  )}

                  <div className="h-8 w-px bg-brand-border mx-1 hidden lg:block" />

                  <button 
                    onClick={resetToSelection}
                    className="ml-2 px-4 py-2.5 bg-brand-blue/10 border border-brand-blue/20 hover:border-brand-blue/30 rounded-xl text-[10px] font-black text-brand-blue dark:text-blue-400 hover:bg-brand-blue/20 transition-all uppercase tracking-wider flex items-center gap-2"
                    title="Voltar ao menu inicial"
                  >
                    <RefreshCcw className="w-3.5 h-3.5 animate-pulse" />
                    Início
                  </button>
                </div>
              </div>
            </header>

            <main className={`p-6 mx-auto w-full flex-1 space-y-6 ${shouldHideSidebar ? 'max-w-full' : 'max-w-[1600px]'}`}>
              {appMode === 'missing_items' ? (
                <InventoryDashboardView 
                  data={data} 
                  setData={setData}
                  filteredData={filteredData.inventory!} 
                  selectedFiliais={selectedFiliais}
                  onToggleFilial={(f) => setSelectedFiliais(prev => prev.includes(f) ? prev.filter(x => x !== f) : [...prev, f])}
                  onClearFilials={() => setSelectedFiliais([])}
                  theme={theme}
                  onExportExcel={handleExportExcel}
                  onExportPDF={handleExportPDF}
                  onPrint={handlePrint}
                  filterAno={filterAno}
                  filters={{
                    filial: selectedFiliais.length === 1 ? selectedFiliais[0] : '',
                    group: filterGroup,
                    fab: filterFab,
                    criterio: filterCriterio,
                    search: searchTerm,
                    abc: filterABC
                  }}
                  setFilters={{
                    setFilial: (f) => f ? setSelectedFiliais([f]) : setSelectedFiliais([]),
                    setGroup: setFilterGroup,
                    setFab: setFilterFab,
                    setCriterio: setFilterCriterio,
                    setSearch: setSearchTerm,
                    setAbc: setFilterABC
                  }}
                  activeModule={activeModule}
                  setActiveModule={setActiveModule}
                  viewType={viewType}
                  setViewType={setViewType}
                />
              ) : appMode === 'sales' ? (
                <MinMaxDashboardView 
                  data={data}
                  setData={setData}
                  theme={theme}
                  selectedFiliais={selectedFiliais}
                  onToggleFilial={onToggleFilial}
                  onClearFilials={() => setSelectedFiliais([])}
                  searchTerm={searchTerm}
                  setSearchTerm={setSearchTerm}
                />
              ) : (
                <FinanceDashboardView 
                  data={data} 
                  filteredData={filteredData} 
                  dashboardConfig={dashboardConfig}
                  onOpenPartner={(p) => setSelectedPartnerDetails(p)}
                  onOpenGroup={(g) => setSelectedGroupDetails(g)}
                  selectedFiliais={selectedFiliais}
                  onToggleFilial={(f) => setSelectedFiliais(prev => prev.includes(f) ? prev.filter(x => x !== f) : [...prev, f])}
                  onClearFilials={() => setSelectedFiliais([])}
                  filters={{ group: filterGroup }}
                  setFilters={{ setGroup: setFilterGroup }}
                  theme={theme}
                />
              )}
            </main>

            <footer className="bg-brand-card border-t border-brand-border p-4 text-[10px] text-brand-text-secondary opacity-70 font-mono">
              <div className={`mx-auto flex items-center gap-4 ${shouldHideSidebar ? 'max-w-full' : 'max-w-[1600px]'}`}>
                <div className="flex items-center gap-2">
                  <div className="w-1.5 h-1.5 bg-brand-green rounded-full shadow-[0_0_4px_#38e2a0]" />
                  <span>SISTEMA ATIVO</span>
                </div>
                <span>•</span>
                <span className="uppercase">Stack: React + Tailwind + Recharts + SheetJS</span>
                <span className="ml-auto">© 2024 AI STUDIO ANALYTICS</span>
              </div>
            </footer>

            {/* PartnerDetailsModal Call */}
            <AnimatePresence>
              {selectedPartnerDetails && (
                <PartnerDetailsModal 
                  partnerName={selectedPartnerDetails} 
                  filialName={selectedFiliais.length === 1 ? cleanFilialName(selectedFiliais[0]) : selectedFiliais.length > 1 ? `${selectedFiliais.length} Filiais` : 'Todas as Filiais'}
                  mode={appMode}
                  records={(data.records || []).filter(r => 
                    r.parceiro === selectedPartnerDetails && 
                    (selectedFiliais.length > 0 ? selectedFiliais.includes(r.filial) : true)
                  )}
                  onClose={() => setSelectedPartnerDetails(null)}
                />
              )}
              {selectedGroupDetails && (
                <GroupDetailsModal 
                  groupName={selectedGroupDetails} 
                  filialName={selectedFiliais.length === 1 ? cleanFilialName(selectedFiliais[0]) : selectedFiliais.length > 1 ? `${selectedFiliais.length} Filiais` : 'Todas as Filiais'}
                  mode={appMode}
                  records={(data.records || []).filter(r => 
                    (r.grupo || 'OUTROS') === selectedGroupDetails && 
                    (selectedFiliais.length > 0 ? selectedFiliais.includes(r.filial) : true)
                  )}
                  onClose={() => setSelectedGroupDetails(null)}
                  theme={theme}
                />
              )}
                </AnimatePresence>
              </motion.div>
            ) : null}
          </AnimatePresence>
        ) : (
          <motion.div key="unauthorized" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex-1 flex flex-col items-center justify-center p-8 text-center">
             <AlertTriangle className="w-16 h-16 text-brand-red mb-4" />
             <h2 className="text-2xl font-black mb-2 uppercase tracking-tight text-brand-text-primary dark:text-white">Acesso Restrito</h2>
             <p className="text-brand-text-secondary max-w-md font-mono text-[10px] uppercase tracking-widest leading-loose">
               ESTE MÓDULO É LIMITADO A ADMINISTRADORES MASTER. 
               SE VOCÊ ACREDITA QUE ISSO É UM ERRO, CONTATE O SUPORTE.
             </p>
             <button onClick={() => setActiveModule('dashboard')} className="mt-8 px-6 py-2 bg-brand-blue text-white rounded-xl font-black text-[10px] uppercase tracking-widest">
                VOLTAR AO DASHBOARD
             </button>
          </motion.div>
        )}
      </AnimatePresence>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}

function AppContent() {
  return <Dashboard />;
}

function DashboardOption({ onClick, icon, label, title, description, accent, subIcon }: { onClick: () => void, icon: React.ReactNode, label: string, title: string, description: string, accent: 'blue' | 'yellow' | 'green', subIcon: React.ReactNode }) {
  const cardBorderAndShadow = {
    blue: 'border-slate-200 dark:border-slate-700/80 hover:border-brand-blue dark:hover:border-blue-400 hover:shadow-2xl hover:shadow-brand-blue/20',
    yellow: 'border-slate-200 dark:border-slate-700/80 hover:border-brand-yellow dark:hover:border-amber-400 hover:shadow-2xl hover:shadow-brand-yellow/20',
    green: 'border-slate-200 dark:border-slate-700/80 hover:border-brand-green dark:hover:border-emerald-400 hover:shadow-2xl hover:shadow-brand-green/20'
  };

  const labelColors = {
    blue: 'text-brand-blue/80 dark:text-blue-400',
    yellow: 'text-brand-yellow/80 dark:text-amber-400',
    green: 'text-brand-green/80 dark:text-emerald-400'
  };

  return (
    <button 
      onClick={onClick}
      className={`group relative p-10 bg-white dark:bg-[#182338] border-2 rounded-[2rem] transition-all text-left overflow-hidden shadow-lg dark:shadow-slate-950/60 hover:-translate-y-1 duration-300 cursor-pointer ${cardBorderAndShadow[accent]}`}
    >
      <div className={`absolute top-0 left-0 right-0 h-1.5 transition-all duration-300 ${
        accent === 'blue' ? 'bg-brand-blue' :
        accent === 'yellow' ? 'bg-brand-yellow' :
        'bg-brand-green'
      }`} />
      <div className={`absolute -right-4 -bottom-4 p-4 opacity-[0.04] dark:opacity-[0.07] transition-all transform group-hover:scale-125 group-hover:-translate-x-2 group-hover:-translate-y-2 duration-700 pointer-events-none ${
        accent === 'blue' ? 'text-brand-blue' :
        accent === 'yellow' ? 'text-brand-yellow' :
        'text-brand-green'
      }`}>
        {subIcon}
      </div>
      <div className={`w-20 h-20 rounded-[1.5rem] flex items-center justify-center mb-8 border transition-all duration-500 group-hover:scale-110 shadow-sm ${
        accent === 'blue' ? 'bg-brand-blue/10 dark:bg-blue-500/15 border-brand-blue/25 text-brand-blue' :
        accent === 'yellow' ? 'bg-brand-yellow/10 dark:bg-amber-500/15 border-brand-yellow/25 text-brand-yellow' :
        'bg-brand-green/10 dark:bg-emerald-500/15 border-brand-green/25 text-brand-green'
      }`}>
        {icon}
      </div>
      <div className={`text-[10px] font-black uppercase tracking-[0.4em] mb-4 font-mono ${labelColors[accent]}`}>{label}</div>
      <h3 className="text-2xl font-black mb-3 text-slate-900 dark:text-slate-100 tracking-tight leading-tight group-hover:translate-x-1 transition-transform">
        {title}
      </h3>
      <p className="text-[12px] text-brand-text-secondary dark:text-slate-300 leading-relaxed font-medium group-hover:opacity-100 transition-opacity">
        {description}
      </p>
      <div className={`mt-10 flex items-center text-[10px] font-black uppercase tracking-[0.3em] gap-3 group-hover:gap-5 transition-all ${labelColors[accent]}`}>
        INICIAR SESSÃO <ArrowRight className="w-4 h-4" />
      </div>
    </button>
  );
}

function SidebarItem({ icon, label, active, onClick }: { icon: React.ReactNode, label: string, active?: boolean, onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-200 group ${
        active 
          ? 'bg-brand-blue text-white shadow-lg shadow-brand-blue/20' 
          : 'text-brand-text-secondary hover:bg-brand-blue/5 hover:text-brand-blue'
      }`}
    >
      <div className={`transition-transform duration-200 ${active ? 'scale-110' : 'group-hover:scale-110'}`}>
        {icon}
      </div>
      <span className="text-[11px] font-black uppercase tracking-widest">{label}</span>
      {active && (
        <motion.div 
          layoutId="sidebar-active"
          className="ml-auto w-1 h-4 bg-white/40 rounded-full"
        />
      )}
    </button>
  );
}
