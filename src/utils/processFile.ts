/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as XLSX from 'xlsx';
import { PurchaseRecord, DashboardData, AppMode, MinMaxRecord } from '../types';

const MONTH_NAMES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

export function normalizeString(val: any): string {
  return String(val || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

/**
 * Normaliza o nome da filial preservando nomes compostos em letra MAIÚSCULA
 * (ex: CAPETINGA, CLARAVAL, MATRIZ, SÃO PAULO, BELO HORIZONTE, POÇOS DE CALDAS)
 */
export function cleanFilialName(val: any): string {
  if (!val) return 'MATRIZ';
  let s = String(val).trim();
  if (!s) return 'MATRIZ';

  const upper = s.toUpperCase();
  if (upper.includes('CAPETINGA')) return 'CAPETINGA';
  if (upper.includes('CLARAVAL')) return 'CLARAVAL';
  if (upper.includes('MATRIZ')) return 'MATRIZ';

  // Remove prefixos corporativos ou códigos
  s = s
    .replace(/COOPERATIVA DE CAFEICULTORES E AGROPECUARISTAS/gi, '')
    .replace(/REDE COOXUP[EÉ]\s*[-/]?\s*/gi, '')
    .replace(/COOXUP[EÉ]\s*[-/]?\s*/gi, '')
    .replace(/^(?:filial|unidade|loja|dep[oó]sito|n[uú]cleo)?\s*[\d]+[\s\-_.:/]+/i, '')
    .trim();

  if (/^(?:filial|unidade|loja)\s+[a-záéíóúãõç]/i.test(s)) {
    s = s.replace(/^(?:filial|unidade|loja)\s+/i, '').trim();
  }

  // Divide por separadores comuns ('-', '/', '(', '|', ',') e pega o primeiro segmento
  const parts = s.split(/[\s]*[-/–—|,(][\s]*/);
  if (parts.length > 0 && parts[0].trim()) {
    s = parts[0].trim();
  }

  // Preserva nomes compostos sem truncar na primeira palavra
  s = s.replace(/[^\p{L}\p{N}\s]/gu, '').replace(/\s+/g, ' ').trim();
  if (!s) s = String(val).trim();

  // Retorna em letra maiúscula
  return s.toUpperCase();
}

/**
 * Calcula o desvio padrão amostral mensal de vendas (sigmaD)
 */
export function calculateSampleStdDev(values: number[]): number {
  if (!values || values.length < 2) return 0;
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  if (mean === 0) return 0;
  const sumSquares = values.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0);
  return Math.sqrt(sumSquares / (values.length - 1));
}

function parseMonthAndYear(key: string): { monthIndex: number; year: number } | null {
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
}

const parseBrazilianNumber = (val: any) => {
  if (typeof val === 'number') return val;
  if (!val) return 0;
  let s = String(val).trim();
  // Remove currency symbols
  s = s.replace(/R\$\s?/, '');
  
  if (s.includes(',') && s.includes('.')) {
    // Thousands as dot, decimals as comma
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (s.includes(',')) {
    // Only comma as decimal
    s = s.replace(',', '.');
  }
  // Remove any non-numeric characters except the dot and minus sign
  const cleaned = s.replace(/[^\d.\-]/g, '');
  return parseFloat(cleaned) || 0;
};

async function processInventoryFile(file: File, sheetData: any[][]): Promise<DashboardData> {
  const inventoryRecords: any[] = [];
  
  let colIdx: any = {
    abc: -1,
    cod: -1,
    desc: -1,
    filial: -1,
    grupo: -1,
    saldo: -1,
    media: -1,
    cobertura: -1,
    criterio: -1,
    sugestao: -1,
    total_mov: -1,
    saldo_inicial: -1,
    un: -1,
    fab: -1,
    custo: -1,
    preco: -1,
    lead_time: -1,
    num_cat_fab: -1,
    months: [] as { name: string, idx: number, monthIdx: number, year: number | null }[],
    annualSales: [] as { name: string, idx: number, year: number }[]
  };

  // Header detection
  let headerRowIdx = -1;
  const monthNames = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

  for (let r = 0; r < Math.min(sheetData.length, 50); r++) {
    const rawRow = sheetData[r];
    if (!rawRow || !Array.isArray(rawRow)) continue;

    const rowStr = rawRow.map(v => v === null ? '' : String(v).trim().toLowerCase());
    
    // Check for mandatory columns: Code and Description
    const hasCod = rowStr.some(c => 
      (c === 'cod' || c === 'cód' || c === 'código' || c === 'codigo' || 
      c.includes('material') || c.includes('sku') || c === 'id' || c.includes('item') || c.includes('nº do item') || c === 'part number') && !c.includes('desc')
    );
    const hasDesc = rowStr.some(c => 
      (c === 'desc' || c === 'descr' || c.includes('descrição') || 
      c.includes('descricao') || c === 'item' || c === 'produto' || c === 'nome' || c.includes('descrição do item')) && !c.match(/^cod|^cód/)
    );
    
    if (hasCod && hasDesc) {
      headerRowIdx = r;
      rowStr.forEach((cell, idx) => {
        const c = cell.toLowerCase().trim();
        if (c === 'abc' || c.includes('curva') || c.includes('classe')) colIdx.abc = idx;
        if ((c === 'cod' || c === 'cód' || c.includes('código') || c.includes('codigo') || c.includes('material') || c.includes('item') || c.includes('nº do item') || c.includes('n/ do item') || c.includes('n/ item') || c === 'part number' || c.includes('número do item')) && !c.includes('desc')) colIdx.cod = idx;
        if (c === 'desc' || c.includes('descrição') || c.includes('descricao') || c.includes('descr') || c === 'item' || c.includes('descrição do item') || c === 'produto' || c === 'nome') {
           if (colIdx.desc === -1 || c.includes('descrição do item') || c.includes('desc') || c.includes('item')) colIdx.desc = idx;
        }
        if (c.includes('filial') || c.includes('unidade') || c.includes('depósito') || c.includes('deposito') || c === 'loja') {
          if (colIdx.filial === -1 || c.includes('nome')) colIdx.filial = idx;
        }
        if (c === 'grupo de itens' || c === 'grupo de item' || c.includes('grupo') || c.includes('família') || c.includes('familia') || c.includes('setor') || c.includes('categoria')) {
          if (colIdx.grupo === -1 || c === 'grupo de itens' || c === 'grupo de item') colIdx.grupo = idx;
        }
        if (c.includes('saldo') || c.includes('estoque') || c.includes('est.') || c.includes('quantidade') || c === 'qtd') {
          // Prioritize specific "físico" stock over general saldo/estoque
          if (colIdx.saldo === -1 || c.includes('fisico') || c.includes('físico')) colIdx.saldo = idx;
        }
        if (c.includes('média') || c.includes('media') || c.includes('méd') || c.includes('venda media')) colIdx.media = idx;
        if (c.includes('cobertura') || c.includes('cob.')) colIdx.cobertura = idx;
        if (c.includes('critério') || c.includes('criterio') || c.includes('crit.') || c === 'situação' || c === 'situacao' || c === 'status') colIdx.criterio = idx;
        if (c.includes('sugestão') || c.includes('sugestao') || c.includes('sug.') || c.includes('reposição')) colIdx.sugestao = idx;
        if (c.includes('total mov') || c.includes('movimento') || c.includes('total vendas') || c.includes('movimento anual')) colIdx.total_mov = idx;
        if (c.includes('saldo anterior') || c.includes('estoque inicial') || c.includes('est. inicial') || c.includes('ant.')) colIdx.saldo_inicial = idx;
        if (c.includes('unidade de medida') || c === 'un' || c === 'um' || c.includes('unid')) colIdx.un = idx;
        if (c === 'nome do fabricante' || c === 'fabricante' || c === 'marca' || (colIdx.fab === -1 && (c.includes('fabricante') || c.includes('fornecedor') || c.includes('marca') || c === 'fab'))) colIdx.fab = idx;
        if (c.includes('custo') || c === 'vlr custo' || c === 'unit cost') colIdx.custo = idx;
        if (c.includes('preço') || c.includes('preco') || c === 'vlr unit' || c === 'unit price' || c === 'vlr venda') colIdx.preco = idx;
        if (c.includes('lead time') || c.includes('leadtime') || c.includes('prazo') || c.includes('entrega')) colIdx.lead_time = idx;
        if (c.includes('catálog') || c.includes('catalog') || c.includes('cat_fab') || c.includes('num_cat') || c.includes('cat. fab') || c.includes('cat.fab') || c.includes('part number') || c.includes('partnumber') || c.includes('p/n') || c.includes('p_n') || c.includes('cód. fab') || c.includes('cod. fab') || c.includes('código do fabricante') || c.includes('codigo do fabricante') || c.includes('ref. fab') || c.includes('referência do fabricante') || c.includes('referencia do fabricante')) colIdx.num_cat_fab = idx;

        // Monthly detection using robust parseMonthAndYear
        const parsed = parseMonthAndYear(c);
        if (parsed) {
          colIdx.months.push({ 
            name: c, 
            idx, 
            monthIdx: parsed.monthIndex, 
            year: parsed.year 
          });
        } else {
          const normKey = c.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
          const monthMatch = monthNames.findIndex(m => normKey === m || normKey.startsWith(m + '_') || normKey.startsWith(m + '/'));
          if (monthMatch !== -1) {
            colIdx.months.push({ name: c, idx, monthIdx: monthMatch, year: null });
          } else {
            // Check for Annual Sales column or Year column:
            // 1. Explicit previous year / ano anterior
            if (normKey.includes('ano anterior') || normKey.includes('venda anterior') || normKey.includes('vendas anterior')) {
              colIdx.annualSales.push({ name: c, idx, year: 2024 });
            }
            // 2. Explicit current year / ano atual / 2025
            else if (normKey.includes('ano atual') || normKey.includes('venda atual') || normKey.includes('vendas atual')) {
              colIdx.annualSales.push({ name: c, idx, year: 2025 });
            }
            else {
              // 3. Match 4-digit years: e.g. 2024, 2025, vendas 2024, vendas 2025, mov 2024, etc.
              const match4 = normKey.match(/(?:^|[^0-9])(201[8-9]|202[0-9]|203[0-5])(?:$|[^0-9])/);
              if (match4) {
                const yr = parseInt(match4[1], 10);
                colIdx.annualSales.push({ name: c, idx, year: yr });
              } else {
                // 4. Match 2-digit years with sales indicator: e.g. vendas 24, vendas 25, mov 24
                const match2 = normKey.match(/(?:vendas?|venda|movimento|mov|sa[ií]das?|total|ano)\s*[-_./\s]?\s*(1[8-9]|2[0-9]|3[0-5])(?:\s*\(?un\)?|\s|$)/i);
                if (match2) {
                  const yr = 2000 + parseInt(match2[1], 10);
                  colIdx.annualSales.push({ name: c, idx, year: yr });
                }
              }
            }
          }
        }
      });
      // Sort months by calendar order if found out of order
      colIdx.months.sort((a: any, b: any) => a.monthIdx - b.monthIdx);
      break;
    }
  }

  if (headerRowIdx === -1) {
    throw new Error('Não foi possível identificar as colunas obrigatórias (Código e Descrição). Certifique-se de que a planilha possui os cabeçalhos corretos.');
  }

  // Fallback for monthly columns if not explicitly found by name
  if (colIdx.months.length === 0 && colIdx.annualSales.length === 0 && colIdx.saldo >= 0) {
    const hRow = sheetData[headerRowIdx];
    for (let c = colIdx.saldo + 1; c < hRow.length && colIdx.months.length < 12; c++) {
      colIdx.months.push({ name: `M${colIdx.months.length + 1}`, idx: c, monthIdx: colIdx.months.length, year: null });
    }
  }

  const globalDetectedYearsSet = new Set<number>();
  colIdx.months.forEach((m: any) => {
    if (m.year) {
      globalDetectedYearsSet.add(m.year);
    }
  });
  colIdx.annualSales.forEach((a: any) => {
    if (a.year) {
      globalDetectedYearsSet.add(a.year);
    }
  });

  // Always ensure at least 2024 (Ano Anterior) and 2025 (Ano de 2025) if multi-year context
  if (globalDetectedYearsSet.size === 0) {
    globalDetectedYearsSet.add(2024);
    globalDetectedYearsSet.add(2025);
  } else if (globalDetectedYearsSet.size === 1) {
    const single = Array.from(globalDetectedYearsSet)[0];
    if (single === 2025) globalDetectedYearsSet.add(2024);
    else if (single === 2024) globalDetectedYearsSet.add(2025);
  }

  const availableYears = Array.from(globalDetectedYearsSet).sort();
  const currentYear = availableYears.includes(2025) ? 2025 : availableYears[availableYears.length - 1];
  const previousYears = availableYears.filter(y => y < currentYear);

  // Build yearColumnsInfo for user transparency
  const yearColumnsInfo: { year: number; type: 'annual' | 'monthly'; columns: string[] }[] = [];
  availableYears.forEach(yr => {
    const cols: string[] = [];
    colIdx.annualSales.filter((a: any) => a.year === yr).forEach((a: any) => cols.push(a.name));
    const mCols = colIdx.months.filter((m: any) => m.year === yr).map((m: any) => m.name);
    if (mCols.length > 0) cols.push(...mCols);
    yearColumnsInfo.push({
      year: yr,
      type: mCols.length > 0 ? 'monthly' : 'annual',
      columns: cols.length > 0 ? cols : [`Colunas de ${yr}`]
    });
  });

  // Data parsing
  const normalizeCrit = (s: string, saldo: number, totalMov: number, coverage: number) => {
    const norm = s.normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toUpperCase()
      .replace(/\s+/g, '_');
    
    // User requested hierarchy: Ruptura, Excesso, Sem Giro
    if (totalMov === 0) return 'SEM_MOVIMENTO'; // Sem Movimento (12 meses)
    if (saldo <= 0 && totalMov > 0) return 'URGENTE'; // Ruptura
    if (saldo > totalMov) return 'ESTOQUE_ALTO'; // Excesso (Transferível)
    
    // Secondary statuses
    if (totalMov > 0 && coverage <= 1.0) return 'COMPRAR_JA'; // Crítico/Reposição
    if (totalMov > 0 && coverage <= 2.0) return 'COMPRAR_BREVE'; // Preventivo
    if (norm.includes('OK') || norm.includes('NORMAL') || (totalMov > 0 && coverage > 2.0)) return 'OK'; // Saudável
    
    return norm || 'OK';
  };

  for (let r = headerRowIdx + 1; r < sheetData.length; r++) {
    const rawRow = sheetData[r];
    if (!rawRow || rawRow.length === 0) continue;

    const cod = String(rawRow[colIdx.cod] || '').trim();
    if (!cod || cod.toLowerCase() === 'total' || cod.toLowerCase().includes('subtotal')) continue;

    // Parse meses and mesesByYear
    const meses = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    const mesesByYear: Record<number, number[]> = {};
    availableYears.forEach(yr => {
      mesesByYear[yr] = Array(12).fill(0);
    });

    colIdx.months.forEach((m: any) => {
      const val = parseBrazilianNumber(rawRow[m.idx]);
      if (m.year) {
        if (!mesesByYear[m.year]) {
          mesesByYear[m.year] = Array(12).fill(0);
        }
        mesesByYear[m.year][m.monthIdx] = val;
      } else {
        const defaultYear = availableYears[0] || 2025;
        if (!mesesByYear[defaultYear]) {
          mesesByYear[defaultYear] = Array(12).fill(0);
        }
        mesesByYear[defaultYear][m.monthIdx] = val;
      }
    });

    // Handle annual sales columns if months were empty
    colIdx.annualSales.forEach((a: any) => {
      const annualVal = parseBrazilianNumber(rawRow[a.idx]);
      if (a.year && !mesesByYear[a.year]) {
        mesesByYear[a.year] = Array(12).fill(0);
      }
      if (a.year && annualVal > 0) {
        const sumM = mesesByYear[a.year].reduce((x, y) => x + y, 0);
        if (sumM === 0) {
          const perMonth = annualVal / 12;
          for (let m = 0; m < 12; m++) mesesByYear[a.year][m] = perMonth;
        }
      }
    });

    for (let i = 0; i < 12; i++) {
      let sum = 0;
      Object.keys(mesesByYear).forEach(yrStr => {
        const yr = parseInt(yrStr, 10);
        sum += mesesByYear[yr][i] || 0;
      });
      meses[i] = sum;
    }

    // Sales by year breakdown
    const vendasPorAno: Record<number, number> = {};
    availableYears.forEach(yr => {
      vendasPorAno[yr] = (mesesByYear[yr] || []).reduce((a, b) => a + b, 0);
    });

    const vendas2025 = vendasPorAno[2025] !== undefined ? vendasPorAno[2025] : (vendasPorAno[currentYear] || 0);
    const vendasAnoAnterior = vendasPorAno[2024] !== undefined 
      ? vendasPorAno[2024] 
      : previousYears.reduce((sum, yr) => sum + (vendasPorAno[yr] || 0), 0);

    const vendasAnoAtual = vendas2025;
    const vendasAnosAnteriores = vendasAnoAnterior;
    const mediaAnoAtual = vendasAnoAtual / 12;
    const mediaAnosAnteriores = previousYears.length > 0 ? (vendasAnosAnteriores / (previousYears.length * 12)) : mediaAnoAtual;

    const total_mov = colIdx.total_mov >= 0 ? parseBrazilianNumber(rawRow[colIdx.total_mov]) : meses.reduce((a: number, v: number) => a + v, 0);
    const media = colIdx.media >= 0 ? parseBrazilianNumber(rawRow[colIdx.media]) : total_mov / 12;

    // Demanda Mensal Ponderada (60% Ano 2025 + 40% Ano Anterior quando ambos existirem)
    let mediaMensalPonderada = media;
    if (vendasAnoAtual > 0 && vendasAnosAnteriores > 0) {
      mediaMensalPonderada = (mediaAnoAtual * 0.6) + (mediaAnosAnteriores * 0.4);
    } else if (vendasAnoAtual > 0) {
      mediaMensalPonderada = mediaAnoAtual;
    } else if (vendasAnosAnteriores > 0) {
      mediaMensalPonderada = mediaAnosAnteriores;
    }

    const variacaoVendasPct = (mediaAnosAnteriores > 0 && mediaAnoAtual > 0)
      ? ((mediaAnoAtual - mediaAnosAnteriores) / mediaAnosAnteriores) * 100
      : 0;

    const saldo = parseBrazilianNumber(rawRow[colIdx.saldo]);
    const coverage = mediaMensalPonderada > 0 ? saldo / mediaMensalPonderada : (saldo > 0 ? 99 : 0);
    
    // Quarterly trends
    const t1 = meses.slice(0, 3).reduce((a, b) => a + b, 0);
    const t2 = meses.slice(3, 6).reduce((a, b) => a + b, 0);
    const t3 = meses.slice(6, 9).reduce((a, b) => a + b, 0);
    const t4 = meses.slice(9, 12).reduce((a, b) => a + b, 0);

    const custo = colIdx.custo >= 0 ? parseBrazilianNumber(rawRow[colIdx.custo]) : 0;
    const preco = colIdx.preco >= 0 ? parseBrazilianNumber(rawRow[colIdx.preco]) : 0;
    
    // Financial metrics
    const valor_ruptura = (saldo <= 0 && (vendasAnoAtual > 0 || vendasAnosAnteriores > 0 || total_mov > 0)) 
      ? (mediaMensalPonderada || total_mov / 12) * (preco || custo || 0) 
      : 0;
    const isExcesso = saldo > (mediaMensalPonderada * 6) && saldo > 0;
    const isSemGiro = (total_mov === 0 && vendasAnoAtual === 0 && vendasAnosAnteriores === 0) && saldo > 0;
    const capital_parado = (isExcesso || isSemGiro) ? saldo * (custo || preco || 0) : 0;
    const saldoTransferivel = Math.max(0, saldo - Math.ceil(mediaMensalPonderada * 3));

    const num_cat_fab = colIdx.num_cat_fab >= 0 ? String(rawRow[colIdx.num_cat_fab] || '').trim() : '';
    const curva = String(rawRow[colIdx.abc] || '').trim().toUpperCase().slice(0, 1);

    // Calculo de Dispersao Estatistica (sigmaD), Estoque de Seguranca (Z) e Min/Max
    const leadTimeDias = colIdx.lead_time >= 0 ? Math.max(1, parseBrazilianNumber(rawRow[colIdx.lead_time])) : 30;
    const leadTimeMeses = leadTimeDias / 30;
    const dailyDemand = mediaMensalPonderada / 30;
    const sigmaD = calculateSampleStdDev(meses);

    // Nível de serviço Z por Curva ABC: A (95% -> Z=1.65), B (90% -> Z=1.28), C (85% -> Z=1.04)
    let nivelServicoZ = 1.28;
    let cycleDays = 45;
    if (curva === 'A') {
      nivelServicoZ = 1.65;
      cycleDays = 30;
    } else if (curva === 'C') {
      nivelServicoZ = 1.04;
      cycleDays = 60;
    }

    let estoqueSeguranca = 0;
    let estoqueMinCalculado = 0;
    let estoqueMaxCalculado = 0;

    if (mediaMensalPonderada > 0) {
      // Formula Estatistica: EstoqueMin = (DemandaMedia * LeadTime) + (Z * sigmaD * sqrt(LeadTime))
      estoqueSeguranca = Math.round(nivelServicoZ * sigmaD * Math.sqrt(leadTimeMeses));
      estoqueMinCalculado = Math.max(1, Math.round((mediaMensalPonderada * leadTimeMeses) + estoqueSeguranca));
      estoqueMaxCalculado = Math.max(estoqueMinCalculado + 1, Math.round(estoqueMinCalculado + (dailyDemand * cycleDays)));
    } else {
      // Protecao contra Ordens de Compra Fantasmas (Dead Stock):
      // Itens com demanda zerada (sem giro) obrigatoriamente tem Min = 0 e Max = 0
      estoqueMinCalculado = 0;
      estoqueMaxCalculado = 0;
      estoqueSeguranca = 0;
    }

    const record = {
      cod,
      num_cat_fab,
      desc: String(rawRow[colIdx.desc] || '').trim(),
      curva: curva || 'C',
      filial: cleanFilialName(rawRow[colIdx.filial] || 'MATRIZ'),
      grupo: String(rawRow[colIdx.grupo] || 'OUTROS').trim().toUpperCase(),
      saldo,
      media,
      mediaMensalPonderada,
      vendasAnosAnteriores,
      vendasAnoAtual,
      vendas2025,
      vendasAnoAnterior,
      vendasPorAno,
      mediaAnosAnteriores,
      mediaAnoAtual,
      variacaoVendasPct,
      estoqueMin: estoqueMinCalculado,
      estoqueMax: estoqueMaxCalculado,
      sigmaD,
      estoqueSeguranca,
      nivelServicoZ,
      custo,
      preco,
      valor_ruptura: Math.max(0, valor_ruptura),
      capital_parado: Math.max(0, capital_parado),
      saldoTransferivel,
      lead_time: leadTimeDias,
      cobertura: colIdx.cobertura >= 0 ? parseBrazilianNumber(rawRow[colIdx.cobertura]) : coverage,
      criterio: normalizeCrit(String(rawRow[colIdx.criterio] || ''), saldo, total_mov, coverage),
      sugestao: colIdx.sugestao >= 0 ? parseBrazilianNumber(rawRow[colIdx.sugestao]) : Math.max(0, estoqueMaxCalculado - saldo),
      saldo_inicial: colIdx.saldo_inicial >= 0 ? parseBrazilianNumber(rawRow[colIdx.saldo_inicial]) : null,
      total_mov,
      un: colIdx.un >= 0 ? String(rawRow[colIdx.un] || 'UN').trim() : 'UN',
      fab: colIdx.fab >= 0 ? String(rawRow[colIdx.fab] || 'N/I').trim() : 'N/I',
      meses,
      t1, t2, t3, t4,
      mesesByYear,
      _normCod: normalizeString(cod),
      _normCatFab: normalizeString(num_cat_fab),
      _normDesc: normalizeString(String(rawRow[colIdx.desc] || '')),
      _normGrupo: normalizeString(String(rawRow[colIdx.grupo] || 'OUTROS')),
      _normFab: normalizeString(colIdx.fab >= 0 ? String(rawRow[colIdx.fab] || 'N/I') : 'N/I')
    };

    inventoryRecords.push(record);
  }

  // ABC calculation based on total_mov
  const sortedByMov = [...inventoryRecords].sort((a, b) => b.total_mov - a.total_mov);
  const globalTotalMov = sortedByMov.reduce((acc, r) => acc + r.total_mov, 0);
  let cumulativeMov = 0;

  sortedByMov.forEach(r => {
    if (r.curva) return; // Keep existing if present
    cumulativeMov += r.total_mov;
    const pct = (cumulativeMov / globalTotalMov) * 100;
    if (pct <= 80) r.curva = 'A';
    else if (pct <= 95) r.curva = 'B';
    else r.curva = 'C';
  });

  // Final fallback for items with 0 movement
  inventoryRecords.forEach(r => {
    if (!r.curva) r.curva = 'C';
  });

  const filiais = [...new Set(inventoryRecords.map(r => r.filial))].sort();
  const groups = [...new Set(inventoryRecords.map(r => r.grupo))].sort();
  const fabs = [...new Set(inventoryRecords.map(r => r.fab))].sort();
  
  return {
    mode: 'missing_items',
    filename: file.name,
    rowCount: inventoryRecords.length,
    filiais,
    groups,
    fabs,
    availableYears,
    yearColumnsInfo,
    inventoryRecords
  };
}

export async function processFile(file: File, mode: AppMode): Promise<DashboardData> {
  const ab = await file.arrayBuffer();
  const wb = XLSX.read(ab, { type: 'array', cellDates: true, raw: false });
  
  let inventorySheet: any[][] | null = null;
  let transactionSheet: any[][] | null = null;
  let activeSheetName = '';

  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    const raw = XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, defval: null });
    const textContent = raw.slice(0, 20).flat().map(v => String(v || '').toLowerCase());
    
    const hasInventoryKeywords = textContent.some(t => 
      t.includes('código') || t.includes('codigo') || t === 'cod' || t === 'cód' || 
      t.includes('descrição') || t.includes('descricao') || t.includes('cobertura') || t.includes('sugestão') ||
      t.includes('nº do item') || t.includes('descrição do item')
    );

    const hasTransactionKeywords = textContent.some(t => 
      t.includes('tp doc') || t.includes('parceiro') || t.includes('nº doc') || 
      t.includes('valor liq') || t.includes('vlr liq') || t.includes('nota fiscal')
    );

    if (hasInventoryKeywords && !inventorySheet) {
      inventorySheet = raw;
      if (mode === 'missing_items') activeSheetName = name;
    }
    if (hasTransactionKeywords && !transactionSheet) {
      transactionSheet = raw;
      if (mode !== 'missing_items') activeSheetName = name;
    }
  }

  // Fallback
  if (!inventorySheet && !transactionSheet) {
    const firstSheet = XLSX.utils.sheet_to_json<any[]>(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: null });
    transactionSheet = firstSheet; // Default to transaction if unknown
  }

  const result: DashboardData = {
    filename: file.name,
    rowCount: 0,
    filiais: [],
    groups: [],
    mode: mode
  };

  if (mode === 'sales') {
    // Intelligently find the sheet with the best min/max or inventory structure
    let bestSheet = inventorySheet;
    let bestScore = -1;
    for (const name of wb.SheetNames) {
      const sheet = XLSX.utils.sheet_to_json<any[]>(wb.Sheets[name], { header: 1, defval: null });
      if (!sheet || sheet.length === 0) continue;
      const sample = sheet.slice(0, 30).flat().map(v => String(v || '').toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
      let score = 0;
      if (sample.some(t => t.includes('cod') || t.includes('sku') || t.includes('item'))) score += 3;
      if (sample.some(t => t.includes('desc') || t.includes('produto'))) score += 3;
      if (sample.some(t => t.includes('saldo') || t.includes('estoque') || t.includes('qtd'))) score += 3;
      if (sample.some(t => t.includes('min') || t.includes('seguranca') || t.includes('ponto de pedido'))) score += 5;
      if (sample.some(t => t.includes('max') || t.includes('capacidade') || t.includes('teto'))) score += 5;
      if (sample.some(t => t.includes('filial') || t.includes('unidade') || t.includes('deposito'))) score += 2;
      if (sample.some(t => t.includes('consumo') || t.includes('media') || t.includes('demanda'))) score += 2;
      if (score > bestScore) {
        bestScore = score;
        bestSheet = sheet;
      }
    }
    const targetSheet = bestSheet || inventorySheet || transactionSheet || (wb.SheetNames.length > 0 ? XLSX.utils.sheet_to_json<any[]>(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: null }) : []);
    const minMaxRecords = processMinMaxData(file, targetSheet);
    
    result.minMaxRecords = minMaxRecords;
    result.rowCount = minMaxRecords.length;
    result.filiais = [...new Set(minMaxRecords.map(r => cleanFilialName(r.filial).toUpperCase()))].sort();
    result.groups = [...new Set(minMaxRecords.map(r => r.grupo))].sort();
    result.fabs = [...new Set(minMaxRecords.map(r => r.fab))].sort();

    // Enrich minMaxRecords with multi-year sales from processInventoryFile if sheet has sales/inventory
    const sheetToTry = inventorySheet || targetSheet;
    if (sheetToTry) {
      try {
        const inventoryData = await processInventoryFile(file, sheetToTry);
        result.inventoryRecords = inventoryData.inventoryRecords;
        result.availableYears = inventoryData.availableYears;
        result.yearColumnsInfo = inventoryData.yearColumnsInfo;

        if (inventoryData.inventoryRecords && inventoryData.inventoryRecords.length > 0) {
          const invMap = new Map<string, any>();
          inventoryData.inventoryRecords.forEach(inv => {
            invMap.set(`${inv.cod}_${cleanFilialName(inv.filial).toUpperCase()}`, inv);
          });

          result.minMaxRecords.forEach(mm => {
            const key = `${mm.cod}_${cleanFilialName(mm.filial).toUpperCase()}`;
            const match = invMap.get(key);
            if (match) {
              mm.vendasAnosAnteriores = match.vendasAnosAnteriores;
              mm.vendasAnoAtual = match.vendasAnoAtual;
              mm.vendas2025 = match.vendas2025;
              mm.vendasAnoAnterior = match.vendasAnoAnterior;
              mm.vendasPorAno = match.vendasPorAno;
              mm.mesesByYear = match.mesesByYear;
              mm.mediaAnosAnteriores = match.mediaAnosAnteriores;
              mm.mediaAnoAtual = match.mediaAnoAtual;
              mm.mediaMensalPonderada = match.mediaMensalPonderada;
              mm.variacaoVendasPct = match.variacaoVendasPct;
              if (match.curva && (!mm.curva || mm.curva === 'C')) mm.curva = match.curva;
              if (mm.estoqueMin === 0 && match.estoqueMin > 0) mm.estoqueMin = match.estoqueMin;
              if (mm.estoqueMax === 0 && match.estoqueMax > 0) mm.estoqueMax = match.estoqueMax;
            }
          });
        }
      } catch {
        // Ignored
      }
    }

    return result;
  }

  if (transactionSheet) {
    const transactionData = await processTransactionData(file, transactionSheet, mode);
    Object.assign(result, transactionData);
  }

  if (inventorySheet) {
    const inventoryData = await processInventoryFile(file, inventorySheet);
    result.inventoryRecords = inventoryData.inventoryRecords;
    result.availableYears = inventoryData.availableYears;
    result.yearColumnsInfo = inventoryData.yearColumnsInfo;
    result.fabs = [...new Set([...(result.fabs || []), ...(inventoryData.fabs || [])])].sort();
    result.groups = [...new Set([...(result.groups || []), ...(inventoryData.groups || [])])].sort();
    result.filiais = [...new Set([...(result.filiais || []), ...(inventoryData.filiais || [])])].sort();
  }

  // Generate fallback minMaxRecords from inventoryRecords if available
  if (result.inventoryRecords && result.inventoryRecords.length > 0 && (!result.minMaxRecords || result.minMaxRecords.length === 0)) {
    result.minMaxRecords = result.inventoryRecords.map(r => {
      const mediaMensal = r.mediaMensalPonderada || r.media || (r.total_mov / 12) || 0;
      const leadTimeDias = (r as any).lead_time || 30;
      const estoqueMin = r.estoqueMin || 0;
      const estoqueMax = r.estoqueMax || 0;
      const saldo = r.saldo;
      
      let status: 'ABAIXO_MINIMO' | 'PROXIMO_MINIMO' | 'FAIXA_IDEAL' | 'ACIMA_MAXIMO' | 'SEM_PARAMETRO' | 'RUPTURA' | 'SEM_MOVIMENTO' = 'FAIXA_IDEAL';
      if (saldo <= 0 && ((r.vendasAnoAtual || 0) > 0 || (r.vendasAnosAnteriores || 0) > 0 || (r.total_mov || 0) > 0)) {
        status = 'RUPTURA';
      } else if (estoqueMin === 0 && estoqueMax === 0) {
        status = 'SEM_PARAMETRO';
      } else if (saldo < estoqueMin) {
        status = 'ABAIXO_MINIMO';
      } else if (saldo <= Math.round(estoqueMin * 1.15) && estoqueMin > 0) {
        status = 'PROXIMO_MINIMO';
      } else if (saldo > estoqueMax && estoqueMax > 0) {
        status = 'ACIMA_MAXIMO';
      } else if (saldo > 0 && (r.vendasAnoAtual || 0) === 0 && (r.vendasAnosAnteriores || 0) === 0 && (r.total_mov || 0) === 0) {
        status = 'SEM_MOVIMENTO';
      } else {
        status = 'FAIXA_IDEAL';
      }

      const sugestaoCompra = (status === 'ABAIXO_MINIMO' || status === 'PROXIMO_MINIMO' || status === 'RUPTURA') 
        ? Math.max(0, estoqueMax - saldo) 
        : 0;
      const excessoQtd = status === 'ACIMA_MAXIMO' ? Math.max(0, saldo - estoqueMax) : 0;
      const unitVal = r.custo || r.preco || 1;
      const coberturaMeses = mediaMensal > 0 ? saldo / mediaMensal : (saldo > 0 ? 99 : 0);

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
        mediaMensal,
        leadTimeDias,
        custo: r.custo,
        preco: r.preco,
        status,
        sugestaoCompra,
        excessoQtd,
        capitalEmRisco: sugestaoCompra > 0 ? (sugestaoCompra * unitVal) : (excessoQtd * unitVal),
        vendasAnosAnteriores: r.vendasAnosAnteriores,
        vendasAnoAtual: r.vendasAnoAtual,
        vendas2025: r.vendas2025,
        vendasAnoAnterior: r.vendasAnoAnterior,
        vendasPorAno: r.vendasPorAno,
        mesesByYear: r.mesesByYear,
        mediaAnosAnteriores: r.mediaAnosAnteriores,
        mediaAnoAtual: r.mediaAnoAtual,
        mediaMensalPonderada: r.mediaMensalPonderada,
        coberturaMeses,
        variacaoVendasPct: r.variacaoVendasPct
      };
    });
  }

  result.rowCount = (result.records?.length || 0) + (result.inventoryRecords?.length || 0) + (result.minMaxRecords?.length || 0);
  return result;
}

async function processTransactionData(file: File, sheetData: any[][], mode: AppMode): Promise<Partial<DashboardData>> {
  const records: PurchaseRecord[] = [];
  let curFilial = 'GERAL';
  let curParceiro = 'NÃO INFORMADO';
  let curGrupo = 'OUTROS';

  let colIdx = {
    date: 0,
    type: 3,
    nf: 4,
    code: 8,
    desc: 11,
    un: 16,
    qty: 18,
    total: 19,
    grupo: -1,
    parceiro: -1,
    filial: -1,
    fab: -1
  };

  for (const rawRow of sheetData) {
    const rowStr = rawRow.map(v => v === null ? '' : String(v).trim().toLowerCase());
    if ((rowStr.includes('data') || rowStr.some(s => s.includes('vencimento') || s.includes('lançamento'))) && 
        (rowStr.includes('tp doc') || rowStr.includes('tipo') || rowStr.some(s => s.includes('parceiro') || s.includes('cliente') || s.includes('fornecedor') || s.includes('nº doc/nf')))) {
      rowStr.forEach((cell, idx) => {
        const c = cell.toLowerCase().trim();
        if (c.includes('data') || c.includes('lançamento')) colIdx.date = idx;
        if (c.includes('tp doc') || c.includes('tipo')) colIdx.type = idx;
        if (c === 'nº doc/nf' || c === 'n° doc/nf' || c === 'nº doc' || c === 'n° doc' || c.includes('nº doc') || c.includes('n° doc') || c.includes('doc/nf') || c.includes('nota fiscal') || c === 'nf') colIdx.nf = idx;
        if (c === 'grupo de itens' || c === 'grupo de item' || c.includes('grupo de item') || c.includes('família') || c.includes('familia') || c.includes('setor') || c.includes('categoria')) {
          if (colIdx.grupo === -1 || c.includes('grupo de item')) colIdx.grupo = idx;
        }
        if (c.includes('parceiro') || c.includes('fornecedor') || c.includes('cliente') || c === 'nome' || c.includes('razão social')) colIdx.parceiro = idx;
        if (c.includes('filial') || c.includes('unidade') || c.includes('u.n') || c.includes('depósito')) {
          if (colIdx.filial === -1 || c.includes('nome')) colIdx.filial = idx;
        }
        if (c.includes('fabricante') || c.includes('fornecedor') || c.includes('marca') || c === 'fab') colIdx.fab = idx;
        if (c === 'cod item' || c === 'código item' || c === 'codigo item' || c === 'cód. item' || c === 'cod. item' || c === 'cod_item' || c.match(/^c[oó]d\.?\s*item$/i) || c.includes('n/ do item') || c.includes('n/ item')) {
          colIdx.code = idx;
        } else if (colIdx.code === 8 && (c.includes('cod') || c.includes('cód') || c === 'código' || c === 'codigo' || c === 'material' || c === 'sku')) {
          colIdx.code = idx;
        } else if (c === 'item' && colIdx.code === 8) {
          colIdx.code = idx;
        }

        if (c.includes('descrição do item') || c.includes('descrição') || c.includes('descricao') || c === 'descr' || c === 'desc' || c.includes('item desc')) colIdx.desc = idx;
        else if (c === 'item' && colIdx.desc === 11) colIdx.desc = idx;
        if (c.includes('un')) colIdx.un = idx;
        if (c.includes('quantidade') || c.includes('qtde') || c === 'qtd') colIdx.qty = idx;
        if (c.includes('total') || c.includes('valor liq') || c.includes('vlr liq') || c.includes('líquido') || c.includes('liquido')) colIdx.total = idx;
      });
      break; 
    }
  }

  for (const rawRow of sheetData) {
    if (!rawRow || rawRow.length === 0) continue;
    const rowStr = rawRow.map(v => v === null ? '' : String(v).trim());
    const line = rowStr.join(' ');
    
    // Header detection for Filial/Parceiro/Grupo (for spreadsheets that group data)
    if (/filial\s*:/i.test(line)) {
      for (const v of rowStr) {
        if (/filial\s*:/i.test(v)) {
          const nome = v.replace(/filial\s*:\s*/i, '').trim().toUpperCase();
          if (nome) curFilial = nome;
          break;
        }
      }
      continue;
    }
    if (/parceiro\s+de\s+neg/i.test(line)) {
      for (const v of rowStr) {
        if (/parceiro\s+de\s+neg/i.test(v)) {
          const nome = v.replace(/parceiro\s+de\s+negocios\s*:\s*/i, '').replace(/parceiro\s+de\s+negócios\s*:\s*/i, '').trim().toUpperCase();
          if (nome) curParceiro = nome;
          break;
        }
      }
      continue;
    }
    if (/grupo\s+de\s+item\s*:/i.test(line) || /familia\s*:/i.test(line) || /família\s*:/i.test(line)) {
      for (const v of rowStr) {
        if (/grupo\s+de\s+item\s*:/i.test(v) || /familia\s*:/i.test(v) || /família\s*:/i.test(v)) {
          const nome = v.replace(/.*[:]/, '').trim().toUpperCase();
          if (nome) curGrupo = nome;
          break;
        }
      }
      continue;
    }

    const rawDate = rawRow[colIdx.date];
    let mes: number | null = null;
    let ano: number = new Date().getFullYear();
    if (rawDate instanceof Date && !isNaN(rawDate.getTime())) {
      mes = rawDate.getUTCMonth() + 1;
      ano = rawDate.getUTCFullYear();
    } else if (typeof rawDate === 'string' && rawDate.trim() !== '') {
      const s = rawDate.trim();
      const matchBr = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/);
      if (matchBr) {
        mes = parseInt(matchBr[2], 10);
        let a = parseInt(matchBr[3], 10);
        if (a < 100) a += 2000;
        ano = a;
      }
    } else if (typeof rawDate === 'number' && rawDate > 1000) {
      const d = new Date(Math.round((rawDate - 25569) * 86400 * 1000));
      mes = d.getUTCMonth() + 1;
      ano = d.getUTCFullYear();
    }

    if (!mes || mes < 1 || mes > 12) continue;
    const nfVal = String(rawRow[colIdx.nf] ?? '').trim();
    const tipo = String(rawRow[colIdx.type] || '').toUpperCase();
    if (nfVal.length === 0 && !tipo.includes('NF')) continue;

    const total = parseBrazilianNumber(rawRow[colIdx.total]);
    if (total === 0) continue;

    // Use column-based Filial/Parceiro if detected
    const itemFilial = colIdx.filial >= 0 ? cleanFilialName(rawRow[colIdx.filial]) : cleanFilialName(curFilial);
    const itemParceiro = colIdx.parceiro >= 0 ? String(rawRow[colIdx.parceiro] || '').trim().toUpperCase() : curParceiro;

    const codItemVal = String(rawRow[colIdx.code] ?? '').trim();
    const itemDescVal = String(rawRow[colIdx.desc] ?? '').trim();

    // Rule: item starting with or containing ACE, MED, ALI belongs to Jhonatas Cadorin
    const codUpper = codItemVal.toUpperCase();
    const descUpper = itemDescVal.toUpperCase();
    const isJhonatas = ['ACE', 'MED', 'ALI'].some(prefix => 
      codUpper.startsWith(prefix) || 
      codUpper.includes('-' + prefix) || 
      codUpper.includes(' ' + prefix) || 
      descUpper.startsWith(prefix) || 
      descUpper.includes(' ' + prefix)
    );
    const comprador = isJhonatas ? 'Jhonatas Cadorin' : 'Outros';

    records.push({
      mes, ano,
      filial: itemFilial || curFilial,
      parceiro: itemParceiro || curParceiro,
      grupo: colIdx.grupo >= 0 ? (String(rawRow[colIdx.grupo] || '').trim().toUpperCase() || curGrupo) : curGrupo,
      fab: colIdx.fab >= 0 ? String(rawRow[colIdx.fab] || '').trim().toUpperCase() : 'N/I',
      nf: nfVal,
      codItem: codItemVal,
      itemDesc: itemDescVal,
      un: String(rawRow[colIdx.un] ?? '').trim(),
      qtde: Math.round(parseBrazilianNumber(rawRow[colIdx.qty])),
      total: Math.round(total * 100) / 100,
      comprador
    });
  }

  if (records.length === 0) return {};

  const totalGeral = records.reduce((acc, r) => acc + r.total, 0);
  const filiais = [...new Set(records.map(r => r.filial))].sort();
  const partners = [...new Set(records.map(r => r.parceiro))].sort();
  const groups = [...new Set(records.map(r => r.grupo || 'OUTROS'))].sort();
  const numNFs = [...new Set(records.map(r => `${r.nf}|${r.parceiro}`))].length;
  const numItens = [...new Set(records.map(r => r.codItem))].length;
  const globalMonthly = MONTH_NAMES.map((name, i) => ({
    name,
    value: Math.round(records.filter(r => r.mes === i + 1).reduce((acc, r) => acc + r.total, 0) * 100) / 100
  }));

  const filialTotals: Record<string, number> = {};
  filiais.forEach(f => {
    filialTotals[f] = Math.round(records.filter(r => r.filial === f).reduce((acc, r) => acc + r.total, 0) * 100) / 100;
  });

  const partnerAgg: Record<string, number> = {};
  records.forEach(r => { partnerAgg[r.parceiro] = (partnerAgg[r.parceiro] || 0) + r.total; });
  const topPartners = Object.entries(partnerAgg).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([name, value]) => ({ name: name.trim(), value: Math.round(value * 100) / 100 }));
  const latestMonth = Math.max(...records.map(r => r.mes));
  const compradores = [...new Set(records.map(r => r.comprador || 'Outros'))].sort();

  return {
    records,
    kpis: { totalGeral, numParceiros: partners.length, numNFs, numItens },
    latestMonth,
    filiais,
    partners,
    groups,
    compradores,
    globalMonthly,
    filialTotals,
    topPartners
  };
}

export function formatCurrency(value: number): string {
  if (value >= 1000000) return `R$ ${(value / 1000000).toFixed(1).replace('.', ',')}M`;
  if (value >= 1000) return `R$ ${(value / 1000).toFixed(0)}k`;
  return value.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
}

export function formatFullCurrency(value: number): string {
  return value.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

export function processMinMaxData(file: File, sheetData: any[][]): MinMaxRecord[] {
  let headerRowIdx = -1;
  const colIdx = {
    cod: -1,
    num_cat_fab: -1,
    desc: -1,
    filial: -1,
    grupo: -1,
    fab: -1,
    curva: -1,
    saldo: -1,
    estoqueMin: -1,
    estoqueMax: -1,
    pontoPedido: -1,
    media: -1,
    leadTime: -1,
    custo: -1,
    preco: -1,
    un: -1
  };

  for (let r = 0; r < Math.min(sheetData.length, 80); r++) {
    const rawRow = sheetData[r];
    if (!rawRow || !Array.isArray(rawRow)) continue;
    const rowStr = rawRow.map(v => v === null || v === undefined ? '' : String(v).trim().toLowerCase());
    const rowNorm = rowStr.map(c => c.normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
    
    const hasCod = rowNorm.some(norm => 
      (norm === 'cod' || norm === 'codigo' || norm === 'sku' || norm === 'id' ||
       norm.startsWith('cod.') || norm.startsWith('cod ') || norm.includes('codigo') ||
       norm.includes('material') || norm.includes('sku') || norm.includes('item') ||
       norm.includes('part number') || norm.includes('referencia') || norm.includes('produto')) && !norm.includes('desc')
    );
    const hasDescOrStock = rowNorm.some(norm => 
      norm.includes('desc') || norm.includes('produto') || norm.includes('saldo') ||
      norm.includes('estoque') || norm.includes('min') || norm.includes('max') ||
      norm.includes('qtd') || norm.includes('unidade') || norm.includes('filial')
    );

    if (hasCod && hasDescOrStock) {
      headerRowIdx = r;
      rowStr.forEach((cell, idx) => {
        const c = cell;
        const norm = rowNorm[idx];

        // Codigo / SKU
        if ((norm === 'cod' || norm === 'codigo' || norm === 'sku' || norm.includes('codigo do') || norm.includes('cod. item') || norm.includes('cod item') || norm.includes('cod. prod') || norm.includes('cod prod') || norm.includes('n/ item') || norm.includes('nº do item') || norm.includes('numero do item') || norm.includes('material') || (norm === 'item' && !norm.includes('desc'))) && !norm.includes('desc') && !norm.includes('fab') && !norm.includes('cat')) {
          if (colIdx.cod === -1 || norm === 'cod' || norm === 'codigo' || norm === 'sku' || norm.includes('codigo')) colIdx.cod = idx;
        }

        // Catalogo / Part Number / Cod Fab / Ref
        if (norm.includes('catalog') || norm.includes('cat_fab') || norm.includes('num_cat') || norm.includes('part number') || norm.includes('partnumber') || norm.includes('p/n') || norm.includes('p_n') || norm.includes('cod. fab') || norm.includes('ref. fab') || norm.includes('referencia') || norm.includes('ref.')) {
          colIdx.num_cat_fab = idx;
        }

        // Descricao
        if (norm.includes('desc') || (norm.includes('produto') && !norm.includes('cod')) || norm.includes('denominacao') || norm.includes('especificacao') || (colIdx.desc === -1 && norm.includes('nome'))) {
          if (colIdx.desc === -1 || norm.includes('descricao') || norm.includes('desc')) colIdx.desc = idx;
        }

        // Filial / Unidade
        if (norm.includes('filial') || norm.includes('unidade') || norm.includes('deposito') || norm.includes('loja') || norm.includes('armazem') || norm.includes('cd') || norm.includes('estabelecimento') || norm.includes('empresa')) {
          colIdx.filial = idx;
        }

        // Grupo / Categoria / Familia
        if (norm.includes('grupo') || norm.includes('familia') || norm.includes('categoria') || norm.includes('setor') || norm.includes('subgrupo') || norm.includes('linha')) {
          colIdx.grupo = idx;
        }

        // Fabricante / Marca / Fornecedor
        if (norm.includes('fabricante') || norm.includes('marca') || norm.includes('fornecedor') || norm === 'fab' || norm === 'forn') {
          colIdx.fab = idx;
        }

        // Curva ABC
        if (norm === 'abc' || norm.includes('curva') || norm.includes('classe') || norm.includes('classificacao')) {
          colIdx.curva = idx;
        }

        // Saldo Atual
        if ((norm.includes('saldo') || norm.includes('estoque atual') || norm.includes('est. fisico') || norm.includes('saldo fisico') || norm.includes('est atual') || norm.includes('qtd atual') || norm.includes('disponivel') || (colIdx.saldo === -1 && (norm === 'estoque' || norm === 'est.' || norm.includes('quantidade') || norm === 'qtd' || norm === 'qtde'))) && !norm.includes('min') && !norm.includes('max') && !norm.includes('seguranca')) {
          colIdx.saldo = idx;
        }

        // Estoque Minimo
        if (norm.includes('est_min') || norm.includes('estoque min') || norm.includes('est min') || norm.includes('est. min') || norm.includes('minimo') || norm === 'min' || norm.includes('ponto de pedido') || norm.includes('pto pedido') || norm.includes('pto. pedido') || norm.includes('seguranca') || norm.includes('qtd min')) {
          colIdx.estoqueMin = idx;
        }

        // Estoque Maximo
        if (norm.includes('est_max') || norm.includes('estoque max') || norm.includes('est max') || norm.includes('est. max') || norm.includes('maximo') || norm === 'max' || norm.includes('capacidade') || norm.includes('limite max') || norm.includes('teto') || norm.includes('qtd max')) {
          colIdx.estoqueMax = idx;
        }

        // Ponto de Pedido
        if (norm.includes('ponto de pedido') || norm.includes('pto pedido') || norm.includes('pto. pedido') || norm === 'pp') {
          colIdx.pontoPedido = idx;
        }

        // Media Mensal / Consumo / Demanda
        if (norm.includes('media') || norm.includes('consumo') || norm.includes('demanda') || norm.includes('venda media') || norm.includes('total_mov') || norm.includes('giro') || norm.includes('saida')) {
          colIdx.media = idx;
        }

        // Lead time
        if (norm.includes('lead time') || norm.includes('leadtime') || norm.includes('prazo') || norm.includes('dias entrega') || norm.includes('entrega') || norm.includes('tempo reposicao')) {
          colIdx.leadTime = idx;
        }

        // Custo
        if (norm.includes('custo') || norm.includes('unit cost') || norm.includes('vlr custo') || norm.includes('preco custo')) {
          colIdx.custo = idx;
        }

        // Preco
        if (norm.includes('preco') || norm.includes('vlr unit') || norm.includes('venda') || norm.includes('unit price')) {
          colIdx.preco = idx;
        }

        // Unidade
        if (norm === 'un' || norm === 'um' || norm.includes('unid') || norm.includes('medida')) {
          colIdx.un = idx;
        }
      });
      break;
    }
  }

  if (headerRowIdx === -1) {
    headerRowIdx = 0;
  }

  const records: MinMaxRecord[] = [];

  for (let r = headerRowIdx + 1; r < sheetData.length; r++) {
    const rawRow = sheetData[r];
    if (!rawRow || rawRow.length === 0) continue;

    let cod = String(rawRow[colIdx.cod >= 0 ? colIdx.cod : 0] || '').trim();
    if (!cod || cod.toLowerCase() === 'total' || cod.toLowerCase().includes('subtotal') || cod.toLowerCase().startsWith('totais') || cod.toLowerCase() === 'codigo' || cod.toLowerCase() === 'código') continue;

    // If cod is just an integer index (1, 2, 3...) and column 1 has actual code, use column 1
    if (colIdx.cod <= 0 && /^\d+$/.test(cod) && rawRow[1] && typeof rawRow[1] === 'string' && rawRow[1].length > 2 && colIdx.desc !== 1) {
      cod = String(rawRow[1]).trim();
    }

    const desc = colIdx.desc >= 0 ? String(rawRow[colIdx.desc] || '').trim() : `Item ${cod}`;
    const filial = cleanFilialName(colIdx.filial >= 0 ? rawRow[colIdx.filial] : 'MATRIZ');
    const grupo = colIdx.grupo >= 0 ? String(rawRow[colIdx.grupo] || 'OUTROS').trim().toUpperCase() : 'OUTROS';
    const fab = colIdx.fab >= 0 ? String(rawRow[colIdx.fab] || 'N/I').trim().toUpperCase() : 'N/I';
    const num_cat_fab = colIdx.num_cat_fab >= 0 ? String(rawRow[colIdx.num_cat_fab] || '').trim() : '';
    let rawCurva = colIdx.curva >= 0 ? String(rawRow[colIdx.curva] || '').trim().toUpperCase() : '';
    let curva = rawCurva.replace(/[^ABC]/gi, '').slice(0, 1);
    const un = colIdx.un >= 0 ? String(rawRow[colIdx.un] || 'UN').trim() : 'UN';

    const saldo = colIdx.saldo >= 0 ? parseBrazilianNumber(rawRow[colIdx.saldo]) : 0;
    const mediaMensal = colIdx.media >= 0 ? parseBrazilianNumber(rawRow[colIdx.media]) : 0;
    const leadTimeDias = colIdx.leadTime >= 0 ? Math.max(1, parseBrazilianNumber(rawRow[colIdx.leadTime])) : 30;
    const custo = colIdx.custo >= 0 ? parseBrazilianNumber(rawRow[colIdx.custo]) : 0;
    const preco = colIdx.preco >= 0 ? parseBrazilianNumber(rawRow[colIdx.preco]) : (custo * 1.4);

    let rawMin = colIdx.estoqueMin >= 0 ? parseBrazilianNumber(rawRow[colIdx.estoqueMin]) : 0;
    let rawMax = colIdx.estoqueMax >= 0 ? parseBrazilianNumber(rawRow[colIdx.estoqueMax]) : 0;
    const pontoPedido = colIdx.pontoPedido >= 0 ? parseBrazilianNumber(rawRow[colIdx.pontoPedido]) : undefined;

    const hadExplicitParams = rawMin > 0 || rawMax > 0;

    let estoqueMin = rawMin;
    let estoqueMax = rawMax;

    let nivelServicoZ = 1.28;
    let cycleDays = 45;
    if (curva === 'A') {
      nivelServicoZ = 1.65;
      cycleDays = 30;
    } else if (curva === 'C') {
      nivelServicoZ = 1.04;
      cycleDays = 60;
    }

    const leadTimeMeses = leadTimeDias / 30;
    const dailyDemand = mediaMensal / 30;
    const sigmaD = mediaMensal > 0 ? (mediaMensal * 0.35) : 0;
    let estoqueSeguranca = 0;

    if (estoqueMin === 0 && estoqueMax === 0) {
      if (mediaMensal > 0) {
        estoqueSeguranca = Math.round(nivelServicoZ * sigmaD * Math.sqrt(leadTimeMeses));
        estoqueMin = Math.max(1, Math.round((mediaMensal * leadTimeMeses) + estoqueSeguranca));
        estoqueMax = Math.max(estoqueMin + 1, Math.round(estoqueMin + (dailyDemand * cycleDays)));
      } else {
        // Proteção contra Ordens de Compra Fantasmas (Dead Stock)
        estoqueMin = 0;
        estoqueMax = 0;
      }
    } else if (estoqueMax > 0 && estoqueMin === 0) {
      estoqueMin = mediaMensal > 0 ? Math.max(1, Math.round(estoqueMax * 0.35)) : 0;
    } else if (estoqueMin > 0 && estoqueMax === 0) {
      estoqueMax = mediaMensal > 0 ? Math.max(estoqueMin + 1, Math.round(estoqueMin * 2.5)) : 0;
    }

    // Se a demanda é 0 e não havia parâmetros explícitos manuais, anular min e max
    if (mediaMensal === 0 && !hadExplicitParams) {
      estoqueMin = 0;
      estoqueMax = 0;
    }

    // Ensure valid mathematical range
    if (estoqueMin > estoqueMax && estoqueMax > 0) {
      estoqueMax = estoqueMin + 1;
    }

    // Determine status
    let status: 'ABAIXO_MINIMO' | 'PROXIMO_MINIMO' | 'FAIXA_IDEAL' | 'ACIMA_MAXIMO' | 'SEM_PARAMETRO' = 'FAIXA_IDEAL';
    if (!hadExplicitParams && rawMin === 0 && rawMax === 0 && mediaMensal === 0) {
      status = 'SEM_PARAMETRO';
    } else if (saldo < estoqueMin && estoqueMin > 0) {
      status = 'ABAIXO_MINIMO';
    } else if (saldo <= Math.round(estoqueMin * 1.15) && estoqueMin > 0) {
      status = 'PROXIMO_MINIMO';
    } else if (saldo > estoqueMax && estoqueMax > 0) {
      status = 'ACIMA_MAXIMO';
    } else {
      status = 'FAIXA_IDEAL';
    }

    const sugestaoCompra = (mediaMensal > 0 && (status === 'ABAIXO_MINIMO' || status === 'PROXIMO_MINIMO')) 
      ? Math.max(0, estoqueMax - saldo) 
      : 0;
    const excessoQtd = status === 'ACIMA_MAXIMO' 
      ? Math.max(0, saldo - estoqueMax) 
      : 0;
    const unitVal = custo > 0 ? custo : (preco > 0 ? preco : 1);
    const capitalEmRisco = sugestaoCompra > 0 ? (sugestaoCompra * unitVal) : (excessoQtd * unitVal);

    records.push({
      cod,
      num_cat_fab,
      desc,
      filial,
      grupo,
      fab,
      curva: curva || 'C',
      un,
      saldo,
      estoqueMin,
      estoqueMax,
      pontoPedido,
      mediaMensal,
      leadTimeDias,
      custo,
      preco,
      status,
      sugestaoCompra,
      excessoQtd,
      capitalEmRisco
    });
  }

  // Calculate ABC curves if not specified
  if (records.some(r => !r.curva || r.curva === 'C')) {
    const sorted = [...records].sort((a, b) => (b.saldo * (b.custo || 1)) - (a.saldo * (a.custo || 1)));
    const totalVal = sorted.reduce((acc, r) => acc + (r.saldo * (r.custo || 1)), 0);
    if (totalVal > 0) {
      let cum = 0;
      sorted.forEach(r => {
        cum += (r.saldo * (r.custo || 1));
        const pct = (cum / totalVal) * 100;
        if (pct <= 80) r.curva = 'A';
        else if (pct <= 95) r.curva = 'B';
        else r.curva = 'C';
      });
    }
  }

  return records;
}

export function exportMinMaxToExcel(records: MinMaxRecord[], filename: string = 'analise_vendas_estoque_min_max.xlsx') {
  const headers = [
    'Código SKU',
    'Part Number / Catálogo',
    'Descrição do Item',
    'Filial',
    'Grupo / Categoria',
    'Fabricante / Marca',
    'Curva ABC',
    'Unidade',
    'Vendido no Ano Anterior (2024)',
    'Vendido no Ano de 2025',
    'Variação % Vendas',
    'Demanda Mensal Ponderada',
    'Saldo Físico Atual (Estoque)',
    'Cobertura de Estoque (Meses)',
    'Estoque Mínimo Recomendado',
    'Estoque Máximo Recomendado',
    'Diagnóstico / Situação',
    'Sugestão de Reposição (Compra)',
    'Excesso de Estoque',
    'Lead Time (Dias)',
    'Custo Unitário (R$)',
    'Investimento Reposição (R$)',
    'Capital Excedente Parado (R$)'
  ];

  const rows = records.map(r => {
    const statusText = 
      r.status === 'RUPTURA' ? 'Ruptura (Sem Estoque)' :
      r.status === 'ABAIXO_MINIMO' ? 'Abaixo do Mínimo (Crítico)' :
      r.status === 'PROXIMO_MINIMO' ? 'Próximo do Mínimo' :
      r.status === 'FAIXA_IDEAL' ? 'Faixa Ideal / Equilibrado' :
      r.status === 'ACIMA_MAXIMO' ? 'Acima do Máximo (Excesso)' :
      r.status === 'SEM_MOVIMENTO' ? 'Sem Giro (Obsoleto)' : 'Sem Parâmetro';

    const vAnterior = r.vendasAnoAnterior !== undefined ? r.vendasAnoAnterior : (r.vendasAnosAnteriores || 0);
    const v2025 = r.vendas2025 !== undefined ? r.vendas2025 : (r.vendasAnoAtual || 0);
    const variacao = r.variacaoVendasPct !== undefined ? `${r.variacaoVendasPct >= 0 ? '+' : ''}${r.variacaoVendasPct.toFixed(1)}%` : '-';

    return [
      r.cod,
      r.num_cat_fab || '',
      r.desc,
      cleanFilialName(r.filial).toUpperCase(),
      r.grupo,
      r.fab,
      r.curva,
      r.un,
      Math.round(vAnterior * 100) / 100,
      Math.round(v2025 * 100) / 100,
      variacao,
      Math.round((r.mediaMensalPonderada || r.mediaMensal || 0) * 100) / 100,
      r.saldo,
      r.coberturaMeses !== undefined ? Math.round(r.coberturaMeses * 10) / 10 : (r.mediaMensal > 0 ? Math.round((r.saldo / r.mediaMensal) * 10) / 10 : (r.saldo > 0 ? 99 : 0)),
      r.estoqueMin,
      r.estoqueMax,
      statusText,
      r.sugestaoCompra,
      r.excessoQtd,
      r.leadTimeDias,
      r.custo,
      Math.round((r.sugestaoCompra * (r.custo || r.preco || 0)) * 100) / 100,
      Math.round((r.excessoQtd * (r.custo || r.preco || 0)) * 100) / 100
    ];
  });

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  XLSX.utils.book_append_sheet(wb, ws, 'Análise Mín e Máx');
  XLSX.writeFile(wb, filename);
}

export function downloadMinMaxTemplateExcel() {
  const headers = [
    'Código',
    'Descrição',
    'Filial',
    'Saldo Atual',
    'Estoque Mínimo',
    'Estoque Máximo',
    'Consumo Médio Mensal',
    'Lead Time (Dias)',
    'Custo Unitário',
    'Grupo',
    'Fabricante',
    'Curva ABC'
  ];

  const sampleRows = [
    ['SKU-1001', 'FILTRO DE ÓLEO DIESEL HEAVY DUTY', 'MATRIZ', 12, 20, 50, 25, 15, 45.50, 'FILTROS', 'BOSCH', 'A'],
    ['SKU-1002', 'PASTILHA DE FREIO DIANTEIRA CERÂMICA', 'MATRIZ', 48, 15, 40, 18, 20, 120.00, 'FREIOS', 'FRAS-LE', 'B'],
    ['SKU-1003', 'ÓLEO MOTOR SINTÉTICO 5W30 1L', 'CAPETINGA', 5, 30, 80, 40, 10, 38.90, 'LUBRIFICANTES', 'MOBIL', 'A'],
    ['SKU-1004', 'AMORTECEDOR DIANTEIRO PRESSURIZADO', 'CAPETINGA', 85, 10, 30, 8, 30, 280.00, 'SUSPENSÃO', 'COFAP', 'C'],
    ['SKU-1005', 'CORREIA DENTADA SINCRONIZADORA', 'CLARAVAL', 22, 20, 45, 15, 25, 65.00, 'MOTOR', 'GATES', 'B']
  ];

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([headers, ...sampleRows]);
  XLSX.utils.book_append_sheet(wb, ws, 'Modelo Estoque Min Max');
  XLSX.writeFile(wb, 'modelo_estoque_minimo_maximo.xlsx');
}


