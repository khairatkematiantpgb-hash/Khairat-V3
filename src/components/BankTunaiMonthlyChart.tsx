/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine
} from 'recharts';
import { Landmark, Wallet, TrendingUp, ArrowRight, BarChart3 } from 'lucide-react';
import { AppState, MONTH_LABELS } from '../types';
import { normalizeToIsoDate } from './PenyataKiraKira';

interface BankTunaiMonthlyChartProps {
  state: AppState;
  onNavigate?: (tabId: string) => void;
  currentRole: 'admin' | 'user' | 'ajk' | null;
}

interface MonthlyDatum {
  bulan: string;
  bulanPenuh: string;
  bank: number | null;
  tunai: number | null;
  jumlah: number | null;
}

const MONTHS_FULL_MALAY = [
  'Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun',
  'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember'
];

function formatRM(value: number): string {
  const abs = Math.abs(value).toLocaleString('en-MY', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  return value < 0 ? `-RM ${abs}` : `RM ${abs}`;
}

function formatAxisRM(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1000) {
    const k = abs / 1000;
    return `${sign}RM${Number.isInteger(k) ? k : k.toFixed(1)}k`;
  }
  return `${sign}RM${Math.round(abs)}`;
}

export default function BankTunaiMonthlyChart({
  state,
  onNavigate,
  currentRole
}: BankTunaiMonthlyChartProps) {
  const bankLabel = state.customAccountNames?.['Bank'] || 'Bank';
  const tunaiLabel = state.customAccountNames?.['Tunai'] || 'Tunai';

  // Normalize and filter strictly Bank & Tunai transactions (exclude Pelaburan)
  const bankTunaiTxs = useMemo(() => {
    const raw = state.kewangan || [];
    return raw
      .filter((tx) => {
        const cat = String(tx.kategoriAkaun || '').trim();
        return cat === 'Bank' || cat === 'Tunai';
      })
      .map((tx) => {
        const isoDate = normalizeToIsoDate(tx.tarikh);
        const yearMatch = isoDate.match(/^(\d{4})-(\d{2})/);
        const year = yearMatch ? parseInt(yearMatch[1], 10) : NaN;
        const monthIdx = yearMatch ? parseInt(yearMatch[2], 10) - 1 : -1;
        const isBakiAwal = String(tx.kenyataan || '').trim().toLowerCase().startsWith('baki');
        return {
          ...tx,
          kategoriAkaun: String(tx.kategoriAkaun || '').trim() as 'Bank' | 'Tunai',
          isoDate,
          year,
          monthIdx,
          amaun: Number(tx.amaun) || 0,
          isBakiAwal
        };
      })
      .filter((tx) => !isNaN(tx.year) && tx.monthIdx >= 0 && tx.monthIdx <= 11)
      .sort((a, b) => {
        const d = a.isoDate.localeCompare(b.isoDate);
        if (d !== 0) return d;
        if (a.isBakiAwal && !b.isBakiAwal) return -1;
        if (!a.isBakiAwal && b.isBakiAwal) return 1;
        return String(a.id || '').localeCompare(String(b.id || ''));
      });
  }, [state.kewangan]);

  const currentCalendarYear = new Date().getFullYear();

  const availableYears = useMemo(() => {
    const yearSet = new Set<number>();
    bankTunaiTxs.forEach((tx) => yearSet.add(tx.year));
    yearSet.add(currentCalendarYear);
    return Array.from(yearSet).sort((a, b) => b - a);
  }, [bankTunaiTxs, currentCalendarYear]);

  const [selectedYear, setSelectedYear] = useState<number>(() => availableYears[0]);
  const activeYear = availableYears.includes(selectedYear) ? selectedYear : availableYears[0];

  const { chartData, summaryBank, summaryTunai, summaryTotal, latestMonthLabel, hasNegative, isOpeningOnly } = useMemo(() => {
    let openBank = 0;
    let openTunai = 0;
    let hasPriorData = false;

    const monthlyNet = Array.from({ length: 12 }, () => ({ bank: 0, tunai: 0 }));
    let lastActiveMonthIdx = -1;

    for (const tx of bankTunaiTxs) {
      const signed = tx.jenisTransaksi === 'masuk' ? tx.amaun : -tx.amaun;

      if (tx.year < activeYear) {
        hasPriorData = true;
        if (tx.kategoriAkaun === 'Bank') openBank += signed;
        else openTunai += signed;
        continue;
      }

      if (tx.year === activeYear) {
        if (tx.monthIdx > lastActiveMonthIdx) {
          lastActiveMonthIdx = tx.monthIdx;
        }
        if (tx.kategoriAkaun === 'Bank') {
          monthlyNet[tx.monthIdx].bank += signed;
        } else {
          monthlyNet[tx.monthIdx].tunai += signed;
        }
      }
    }

    const isOpeningOnlyYear = lastActiveMonthIdx === -1 && hasPriorData;
    const effectiveLastMonthIdx = isOpeningOnlyYear ? 0 : lastActiveMonthIdx;

    let runningBank = openBank;
    let runningTunai = openTunai;
    let endBank = openBank;
    let endTunai = openTunai;
    let negFound = false;

    const data: MonthlyDatum[] = MONTH_LABELS.map((label, idx) => {
      runningBank += monthlyNet[idx].bank;
      runningTunai += monthlyNet[idx].tunai;

      if (effectiveLastMonthIdx >= 0 && idx <= effectiveLastMonthIdx) {
        const b = Number(runningBank.toFixed(2));
        const t = Number(runningTunai.toFixed(2));
        endBank = b;
        endTunai = t;
        if (b < 0 || t < 0) negFound = true;
        return {
          bulan: label,
          bulanPenuh: MONTHS_FULL_MALAY[idx],
          bank: b,
          tunai: t,
          jumlah: Number((b + t).toFixed(2))
        };
      }

      return {
        bulan: label,
        bulanPenuh: MONTHS_FULL_MALAY[idx],
        bank: null,
        tunai: null,
        jumlah: null
      };
    });

    return {
      chartData: data,
      summaryBank: endBank,
      summaryTunai: endTunai,
      summaryTotal: Number((endBank + endTunai).toFixed(2)),
      latestMonthLabel: effectiveLastMonthIdx >= 0 ? MONTHS_FULL_MALAY[effectiveLastMonthIdx] : '',
      hasNegative: negFound,
      isOpeningOnly: isOpeningOnlyYear
    };
  }, [bankTunaiTxs, activeYear]);

  const recordedMonths = chartData.filter((row) => row.bank !== null || row.tunai !== null);

  return (
    <div className="space-y-5 font-sans" id="graf-bank-tunai-page">
      {/* Main Chart Card */}
      <div
        className="bg-white rounded-xl border border-slate-100 shadow-xs p-5 sm:p-6 space-y-5"
        id="bank-tunai-monthly-chart-card"
      >
        {/* Header Row */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-lg bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-700 shrink-0">
              <BarChart3 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-slate-800 uppercase tracking-tight">
                Graf Baki Bulanan {bankLabel} &amp; {tunaiLabel}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Paparan khusus baki akhir bulanan bagi akaun {bankLabel} dan {tunaiLabel} sahaja (tidak termasuk akaun pelaburan).
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 self-start sm:self-auto">
            <select
              value={activeYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              aria-label="Pilih Tahun"
              className="bg-slate-50 border border-slate-200 text-slate-800 text-xs font-bold rounded-lg px-3 py-2 outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer font-mono"
            >
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  Tahun {yr}
                </option>
              ))}
            </select>

            {onNavigate && (currentRole === 'admin' || currentRole === 'ajk') && (
              <button
                type="button"
                onClick={() => onNavigate('kewangan')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-[11px] font-bold text-emerald-800 cursor-pointer transition whitespace-nowrap"
              >
                <span>Penyata Kira-Kira</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Summary KPI Strip (Bank & Tunai Only) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div className="bg-blue-50/70 border border-blue-100 rounded-xl px-4 py-3 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <span className="text-[10px] font-bold text-blue-700 uppercase tracking-wide flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-blue-600 inline-block shrink-0" />
                Baki {bankLabel}
              </span>
              <p className="text-base sm:text-lg font-black text-slate-900 font-mono mt-1 truncate">
                {formatRM(summaryBank)}
              </p>
            </div>
            <Landmark className="h-5 w-5 text-blue-500 shrink-0" />
          </div>

          <div className="bg-emerald-50/70 border border-emerald-100 rounded-xl px-4 py-3 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <span className="text-[10px] font-bold text-emerald-700 uppercase tracking-wide flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-emerald-600 inline-block shrink-0" />
                Baki {tunaiLabel}
              </span>
              <p className="text-base sm:text-lg font-black text-slate-900 font-mono mt-1 truncate">
                {formatRM(summaryTunai)}
              </p>
            </div>
            <Wallet className="h-5 w-5 text-emerald-600 shrink-0" />
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <span className="text-[10px] font-bold text-slate-600 uppercase tracking-wide block truncate">
                {isOpeningOnly
                  ? `Baki Bawa Hadapan (1 Jan ${activeYear})`
                  : latestMonthLabel
                  ? `Jumlah Setakat ${latestMonthLabel} ${activeYear}`
                  : `Jumlah Tahun ${activeYear}`}
              </span>
              <p className="text-base sm:text-lg font-black text-slate-900 font-mono mt-1 truncate">
                {formatRM(summaryTotal)}
              </p>
            </div>
            <TrendingUp className="h-5 w-5 text-slate-500 shrink-0" />
          </div>
        </div>

        {/* Chart Area */}
        {bankTunaiTxs.length === 0 ? (
          <div className="h-[340px] flex flex-col items-center justify-center text-center bg-slate-50 rounded-xl border border-dashed border-slate-200 px-4">
            <BarChart3 className="h-10 w-10 text-slate-300 mb-2" />
            <p className="text-sm font-bold text-slate-600">Tiada rekod transaksi {bankLabel} atau {tunaiLabel} ditemui.</p>
            <p className="text-xs text-slate-400 mt-1">
              Sila tambah transaksi di tab Penyata Kira-Kira atau segerakkan data dari Google Sheets.
            </p>
          </div>
        ) : (
          <div className="w-full h-[380px] pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                margin={{ top: 12, right: 16, left: 6, bottom: 4 }}
                barGap={6}
                barCategoryGap="22%"
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis
                  dataKey="bulan"
                  tick={{ fontSize: 11, fill: '#475569', fontWeight: 700 }}
                  axisLine={{ stroke: '#cbd5e1' }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={formatAxisRM}
                  tick={{ fontSize: 11, fill: '#64748b', fontWeight: 600 }}
                  axisLine={false}
                  tickLine={false}
                  width={70}
                />
                {hasNegative && (
                  <ReferenceLine y={0} stroke="#64748b" strokeWidth={1.2} />
                )}
                <Tooltip
                  cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const row = payload[0]?.payload as MonthlyDatum;
                    if (row.bank === null && row.tunai === null) return null;
                    return (
                      <div className="bg-slate-900 text-white rounded-lg shadow-lg border border-slate-700 px-3.5 py-2.5 text-[11px] space-y-1.5 min-w-[215px]">
                        <div className="font-extrabold text-slate-100 border-b border-slate-700 pb-1">
                          {row.bulanPenuh} {activeYear}
                          <span className="text-[10px] font-normal text-slate-400 ml-1.5">
                            {isOpeningOnly ? `(Bawa dari 31.12.${activeYear - 1})` : '(Baki Akhir Bulan)'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <span className="flex items-center gap-1.5 text-blue-300 font-semibold">
                            <span className="h-2 w-2 rounded-xs bg-blue-500 inline-block" />
                            {bankLabel}
                          </span>
                          <span className="font-mono font-bold text-white">
                            {formatRM(row.bank ?? 0)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <span className="flex items-center gap-1.5 text-emerald-300 font-semibold">
                            <span className="h-2 w-2 rounded-xs bg-emerald-500 inline-block" />
                            {tunaiLabel}
                          </span>
                          <span className="font-mono font-bold text-white">
                            {formatRM(row.tunai ?? 0)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4 border-t border-slate-700 pt-1 text-slate-200">
                          <span className="font-bold">Jumlah</span>
                          <span className="font-mono font-black text-amber-300">
                            {formatRM(row.jumlah ?? 0)}
                          </span>
                        </div>
                      </div>
                    );
                  }}
                />
                <Bar
                  dataKey="bank"
                  name={bankLabel}
                  fill="#2563eb"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={32}
                />
                <Bar
                  dataKey="tunai"
                  name={tunaiLabel}
                  fill="#059669"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={32}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}

        <p className="text-[10.5px] text-slate-500 pt-2 border-t border-slate-100">
          *Nota: Baki akhir bulan dikira secara kumulatif daripada Penyata Kira-Kira (termasuk baki awal tahun). Akaun pelaburan tidak dimasukkan dalam graf ini.
        </p>
      </div>

      {/* Supporting Monthly Balance Table */}
      {recordedMonths.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-100 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-xs font-extrabold text-slate-700 uppercase tracking-wider">
              Ringkasan Baki Akhir Bulanan ({activeYear})
            </h3>
            <span className="text-[10px] font-bold text-slate-400 uppercase font-mono">
              {recordedMonths.length} Bulan Direkod
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 uppercase text-[10px] tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-5 py-2.5 font-extrabold">Bulan</th>
                  <th className="px-5 py-2.5 font-extrabold text-right text-blue-700">Baki {bankLabel}</th>
                  <th className="px-5 py-2.5 font-extrabold text-right text-emerald-700">Baki {tunaiLabel}</th>
                  <th className="px-5 py-2.5 font-extrabold text-right text-slate-800">Jumlah Gabungan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {recordedMonths.map((row) => (
                  <tr key={row.bulan} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-5 py-2.5 font-sans font-bold text-slate-800">
                      {row.bulanPenuh} {activeYear}
                      {isOpeningOnly && (
                        <span className="ml-2 inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[9px] font-extrabold text-emerald-700 uppercase">
                          Auto dari 31.12.{activeYear - 1}
                        </span>
                      )}
                    </td>
                    <td className={`px-5 py-2.5 text-right font-bold ${(row.bank ?? 0) < 0 ? 'text-rose-600' : 'text-blue-700'}`}>
                      {formatRM(row.bank ?? 0)}
                    </td>
                    <td className={`px-5 py-2.5 text-right font-bold ${(row.tunai ?? 0) < 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                      {formatRM(row.tunai ?? 0)}
                    </td>
                    <td className={`px-5 py-2.5 text-right font-black ${(row.jumlah ?? 0) < 0 ? 'text-rose-700' : 'text-slate-900'}`}>
                      {formatRM(row.jumlah ?? 0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
