/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { AppState } from '../types';
import { fetchFromAppsScript, writeToAppsScript } from '../lib/appsScript';
import { sanitizeAppState, mergeRemoteMembersWithLocal } from '../lib/database';
import { getAppsScriptGoogleCode } from '../lib/appsScript';
import { Radio, ToggleLeft, ToggleRight, Check, CheckCircle, Info, Key, AlertTriangle, RefreshCw, Layers, ExternalLink, HelpCircle, FileText, CheckCircle2, Share2, Download, Archive, Terminal, FileArchive, Copy } from 'lucide-react';

interface IntegrationPanelProps {
  state: AppState;
  onChangeState: (state: AppState) => void;
  onRefresh: () => Promise<void>;
  syncLoading: boolean;
  isServerConnected?: boolean | string;
}

export default function IntegrationPanel({ state, onChangeState, onRefresh, syncLoading, isServerConnected = false }: IntegrationPanelProps) {
  const [appsScriptUrlInput, setAppsScriptUrlInput] = useState(state.appsScriptUrl || '');
  useEffect(() => {
    if (state.appsScriptUrl) {
      setAppsScriptUrlInput(state.appsScriptUrl);
    }
  }, [state.appsScriptUrl]);
  const [testLoading, setTestLoading] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [legacyScriptWarning, setLegacyScriptWarning] = useState(false);
  
  // Script copy success state
  const [copiedScript, setCopiedScript] = useState(false);

  const [kadarYuranInput, setKadarYuranInput] = useState(state.kadarYuranSebulan.toString());
  const [adminPasswordInput, setAdminPasswordInput] = useState(state.adminPassword || 'gongbadak123');
  const [ajkPasswordInput, setAjkPasswordInput] = useState(state.ajkPassword || 'khairat123');
  const [saveSettingsSuccess, setSaveSettingsSuccess] = useState(false);
  const [guestDomainChoice, setGuestDomainChoice] = useState<'vercel' | 'shared_app' | 'current'>('vercel');
  const [shortenedUrls, setShortenedUrls] = useState<Record<string, string>>({});
  const [shortenLoading, setShortenLoading] = useState(false);
  const [shortenError, setShortenError] = useState<string | null>(null);

  // Full Backup State & Handlers
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [copiedCommand, setCopiedCommand] = useState(false);
  const [backupDownloadMsg, setBackupDownloadMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleDownloadZipBackup = async () => {
    setDownloadingZip(true);
    setBackupDownloadMsg(null);
    try {
      const res = await fetch('/api/backup/download');
      if (!res.ok) {
        throw new Error(`Pelayan memberi status HTTP ${res.status}`);
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      const ts = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}`;
      a.download = `backup_khairat_gong_badak_${ts}.zip`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
      setBackupDownloadMsg({
        type: 'success',
        text: 'Arkib ZIP lengkap (.zip) mengandungi kod sumber penuh & pangkalan data ahli berjaya dimuat turun!'
      });
    } catch (err: any) {
      console.error('Download error:', err);
      // Fallback: download client-side db_state JSON directly
      const stateStr = JSON.stringify(state, null, 2);
      const blob = new Blob([stateStr], { type: 'application/json' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `db_state_khairat_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
      setBackupDownloadMsg({
        type: 'error',
        text: `Pelayan sandaran ZIP tidak dapat dihubungi (${err.message}). Sistem telah memuat turun sandaran pangkalan data JSON tempatan secara automatik!`
      });
    } finally {
      setDownloadingZip(false);
    }
  };

  const handleDownloadJsonBackup = () => {
    const stateStr = JSON.stringify(state, null, 2);
    const blob = new Blob([stateStr], { type: 'application/json' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `db_state_khairat_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  };

  const handleCopyBackupCommand = (cmd: string) => {
    navigator.clipboard.writeText(cmd);
    setCopiedCommand(true);
    setTimeout(() => setCopiedCommand(false), 3000);
  };

  const handleGenerateShortLink = async (longUrl: string, domainType: string) => {
    setShortenLoading(true);
    setShortenError(null);
    try {
      const response = await fetch('/api/shorten', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ url: longUrl }),
      });
      
      if (response.ok) {
        const data = await response.json();
        if (data.success && data.shortUrl) {
          setShortenedUrls(prev => ({
            ...prev,
            [domainType]: data.shortUrl
          }));
        } else {
          setShortenError(data.message || 'Sistem gagal menjana pautan pendek.');
        }
      } else {
        const errData = await response.json().catch(() => ({}));
        setShortenError(errData.message || `Gagal menghubungi pelayan pemendek URL (Status ${response.status})`);
      }
    } catch (err: any) {
      setShortenError(`Ralat rangkaian: ${err.message || err}`);
    } finally {
      setShortenLoading(false);
    }
  };

  // Central live server states & handlers
  const [centralLoading, setCentralLoading] = useState(false);
  const [centralResult, setCentralResult] = useState<{ success: boolean; message: string } | null>(null);

  const handleForcePushToCentralServer = async () => {
    setCentralLoading(true);
    setCentralResult(null);
    try {
      let serverSaved = false;
      try {
        const res = await fetch('/api/state', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ state }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.success) serverSaved = true;
        }
      } catch (serverErr) {
        console.warn('Server local save warning:', serverErr);
      }

      // Also push to Google Sheets if configured so both storages are always in sync!
      let sheetsSaved = false;
      let sheetsErrMsg = '';
      const targetScriptUrl = appsScriptUrlInput.trim() || state.appsScriptUrl;
      if (state.useGoogleSheets && targetScriptUrl) {
        const payload = {
          action: 'syncLocalToSheets',
          members: state.members,
          ledger: state.ledger,
          kewangan: state.kewangan || [],
          chartRoles: state.chartRoles || {},
          pekelilingList: state.pekelilingList || []
        };
        const result = await writeToAppsScript(targetScriptUrl, payload);
        if (result.success) {
          sheetsSaved = true;
          setLegacyScriptWarning(Boolean(result.isLegacy6ColumnScript));
          if (result.data) {
            const mergedMembers = mergeRemoteMembersWithLocal(result.data.members || state.members, state.members);
            onChangeState({
              ...state,
              members: mergedMembers,
              ledger: result.data.ledger || state.ledger,
              kewangan: result.data.kewangan || state.kewangan || [],
              chartRoles: result.data.chartRoles || state.chartRoles || {},
              pekelilingList: result.data.pekelilingList || state.pekelilingList || []
            });
          }
          if (result.isLegacy6ColumnScript) {
            sheetsErrMsg = 'AMARAN: Skrip Google Apps Script yang dideploy masih versi lama (6 lajur A-F) — Lajur G (Tanggungan) & Lajur H (No. Telefon) belum ditulis ke Google Sheet. Sila buat Deploy -> Manage deployments -> Edit -> New version -> Deploy di Google Apps Script.';
          }
        } else {
          sheetsErrMsg = result.message || 'Ralat tidak diketahui';
        }
      }

      if (serverSaved && sheetsSaved && !sheetsErrMsg) {
        setCentralResult({
          success: true,
          message: `Selesai! Pangkalan data tempatan (${state.members?.length || 0} ahli termasuk No. IC, No. Telefon & Tanggungan) telah berjaya dimuat naik ke Server Pusat DAN Google Sheets (Pangkalan Data Ahli)!`
        });
      } else if (sheetsSaved && !sheetsErrMsg) {
        setCentralResult({
          success: true,
          message: `Selesai! Pangkalan data tempatan (${state.members?.length || 0} ahli termasuk No. IC, No. Telefon & Tanggungan) telah berjaya dimuat naik ke Google Sheets (Pangkalan Data Ahli)!`
        });
      } else if (sheetsSaved && sheetsErrMsg) {
        setCentralResult({
          success: false,
          message: sheetsErrMsg
        });
      } else if (serverSaved) {
        setCentralResult({
          success: true,
          message: `Pangkalan data tempatan (${state.members?.length || 0} ahli) telah disimpan ke Server Live.${sheetsErrMsg ? ` (Amaran Google Sheets: ${sheetsErrMsg})` : ''}`
        });
      } else {
        setCentralResult({
          success: false,
          message: `Gagal memuat naik data.${sheetsErrMsg ? ` Ralat Google Sheets: ${sheetsErrMsg}` : ''}`
        });
      }
    } catch (e: any) {
      setCentralResult({ success: false, message: `Ralat sambungan: ${e.message}` });
    } finally {
      setCentralLoading(false);
    }
  };

  const handleForcePullFromCentralServer = async () => {
    setCentralLoading(true);
    setCentralResult(null);
    try {
      const res = await fetch('/api/state');
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.state) {
          onChangeState(data.state);
          localStorage.setItem('khairat_gong_badak', JSON.stringify(data.state));
          localStorage.setItem('khairat_gong_badak_state_v1', JSON.stringify(data.state));
          setCentralResult({
            success: true,
            message: `Selesai! Berjaya menyegerak pangkalan data terkini daripada Server Live (${data.state.members?.length || 0} ahli ditemui).`
          });
        } else {
          setCentralResult({ success: false, message: `Server tidak mempunyai dokumen simpanan: ${data.message || 'Kosong'}` });
        }
      } else {
        setCentralResult({ success: false, message: `Gagal HTTP dengan status kerosakan ${res.status}` });
      }
    } catch (e: any) {
      setCentralResult({ success: false, message: `Ralat sambungan: ${e.message}` });
    } finally {
      setCentralLoading(false);
    }
  };

  // Save custom portal parameters (fee & passwords)
  const handleUpdatePortalSettings = () => {
    const fee = parseFloat(kadarYuranInput) || 3;
    const pass = adminPasswordInput.trim() || 'gongbadak123';
    const ajkPass = ajkPasswordInput.trim() || 'khairat123';
    
    const newState = {
      ...state,
      kadarYuranSebulan: fee,
      adminPassword: pass,
      ajkPassword: ajkPass
    };
    onChangeState(newState);
    localStorage.setItem('khairat_gong_badak', JSON.stringify(newState));
    setSaveSettingsSuccess(true);
    setTimeout(() => setSaveSettingsSuccess(false), 3500);
  };

  // Toggle Sheets Integration trigger
  const handleToggleIntegration = () => {
    const isNowEnabled = !state.useGoogleSheets;
    const newState = {
      ...state,
      useGoogleSheets: isNowEnabled
    };
    onChangeState(newState);
    localStorage.setItem('khairat_gong_badak_state_v1', JSON.stringify(newState));
  };

  // Save the Apps Script Web App URL to application settings
  const handleSaveUrl = () => {
    const cleanUrl = appsScriptUrlInput.trim();
    const newState = {
      ...state,
      appsScriptUrl: cleanUrl
    };
    onChangeState(newState);
    localStorage.setItem('khairat_gong_badak_state_v1', JSON.stringify(newState));
    setTestResult({ success: true, message: 'URL telah berjaya disimpan ke dalam pelayar!' });
  };

  // Test communication with the web app URL
  const handleTestConnection = async () => {
    if (!appsScriptUrlInput.trim()) {
      setTestResult({ success: false, message: 'Harap masukkan URL web app Google Apps Script terlebih dahulu.' });
      return;
    }

    setTestLoading(true);
    setTestResult(null);

    try {
      const result = await fetchFromAppsScript(appsScriptUrlInput.trim());
      if (result.success && result.data) {
        setLegacyScriptWarning(Boolean(result.isLegacy6ColumnScript));
        setTestResult({
          success: !result.isLegacy6ColumnScript,
          message: result.isLegacy6ColumnScript
            ? `Sambungan berjaya (${result.data.members?.length || 0} ahli), TETAPI Google Apps Script pada URL ini masih VERSI LAMA (6 Lajur A-F). Lajur G (Tanggungan) & Lajur H (No. Telefon) tidak akan disimpan ke Google Sheets/Vercel selagi anda belum buat "Deploy -> Manage deployments -> Edit -> New version -> Deploy".`
            : `Sambungan berjaya! Sistem mengenal pasti ${result.data.members?.length || 0} ahli dan ${result.data.ledger?.length || 0} lejar sumbangan aktif di Google Sheet (Sokongan Penuh 8 Lajur termasuk Tanggungan & No. Telefon).`
        });
      } else {
        setTestResult({
          success: false,
          message: `Sambungan ralat: ${result.message || 'Sila pastikan kebenaran "Anyone" diakses penuh.'}`
        });
      }
    } catch (e: any) {
      setTestResult({
        success: false,
        message: `Ralat komunikasi rangkaian: ${e.message || 'Sila semak semula Web App URL anda.'}`
      });
    }
    setTestLoading(false);
  };

  // Force Push Local State to Remote Google Sheets spreadsheet overwrite (Arah dwi-hala)
  const handleForcePushToSheets = async () => {
    const targetUrl = appsScriptUrlInput.trim() || state.appsScriptUrl;
    if (!targetUrl) {
      setTestResult({ success: false, message: 'Ralat: Sila simpan URL Web App terlebih dahulu sebelum menyegerak.' });
      return;
    }

    setTestLoading(true);
    setTestResult(null);

    const payload = {
      action: 'syncLocalToSheets',
      members: state.members,
      ledger: state.ledger,
      kewangan: state.kewangan || [],
      chartRoles: state.chartRoles || {},
      pekelilingList: state.pekelilingList || []
    };

    try {
      // Also persist current local state to /api/state first so server storage has the exact latest tel & ic
      fetch('/api/state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state })
      }).catch(() => {});

      const result = await writeToAppsScript(targetUrl, payload);
      if (result.success) {
        setLegacyScriptWarning(Boolean(result.isLegacy6ColumnScript));
        const mergedMembers = result.data?.members
          ? mergeRemoteMembersWithLocal(result.data.members, state.members)
          : state.members;
        const updatedState = {
          ...state,
          appsScriptUrl: targetUrl,
          members: mergedMembers,
          ledger: result.data?.ledger || state.ledger,
          kewangan: result.data?.kewangan || state.kewangan || [],
          chartRoles: result.data?.chartRoles || state.chartRoles || {},
          pekelilingList: result.data?.pekelilingList || state.pekelilingList || []
        };
        onChangeState(updatedState);
        const withTelCount = mergedMembers.filter(m => m.tel && m.tel.trim() !== '').length;
        const withTanggunganCount = mergedMembers.filter(m => Array.isArray(m.tanggungan) && m.tanggungan.length > 0).length;
        if (result.isLegacy6ColumnScript) {
          setTestResult({
            success: false,
            message: `AMARAN PENTING: Data telah disimpan di pelayar/server (${mergedMembers.length} ahli, ${withTanggunganCount} rekod tanggungan), TETAPI URL Google Apps Script yang anda pautkan masih menjalankan SKRIP VERSI LAMA (6 Lajur A-F)! Oleh itu, Lajur G (Tanggungan) dan Lajur H (No. Telefon) di Google Sheet & Vercel masih kosong. Sila kemaskini Apps Script dan klik "Deploy -> Manage deployments -> Edit (ikon pensel) -> Version: New version -> Deploy", kemudian tekan Push sekali lagi.`
          });
        } else {
          setTestResult({
            success: true,
            message: `Segerak PUSH Berjaya! Pangkalan Google Sheets (${mergedMembers.length} ahli, ${withTelCount} No. Telefon, ${withTanggunganCount} rekod Tanggungan di Lajur G & H) dan Server telah dikemaskinikan sepenuhnya.`
          });
        }
      } else {
        setTestResult({
          success: false,
          message: `Gagal menolak data: ${result.message}`
        });
      }
    } catch (err: any) {
      setTestResult({
        success: false,
        message: `Gagal berkomunikasi: ${err.message}`
      });
    }
    setTestLoading(false);
  };

  // Force Pull data from Sheets
  const handleForcePull = async () => {
    setTestLoading(true);
    setTestResult(null);
    try {
      const targetUrl = appsScriptUrlInput.trim() || state.appsScriptUrl || 'https://script.google.com/macros/s/AKfycbzWl9ccXM2e39h2rjYlezESn2Y-DOtQKxu3mqVZ45b64u_NtN6yeJWTGiy5eBWspo0T/exec';
      const result = await fetchFromAppsScript(targetUrl);
      if (result.success && result.data) {
        setLegacyScriptWarning(Boolean(result.isLegacy6ColumnScript));
        const rawMembers = result.data.members || result.data.data?.members || [];
        const rawLedger = result.data.ledger || result.data.data?.ledger || [];
        const rawKewangan = result.data.kewangan || result.data.data?.kewangan || [];
        
        if (rawMembers.length === 0 && rawLedger.length === 0) {
          throw new Error('Google Sheets membalas tetapi tiada rekod ahli atau lejar ditemui.');
        }

        const mergedMembers = mergeRemoteMembersWithLocal(rawMembers, state.members);

        const newState = sanitizeAppState({
          ...state,
          useGoogleSheets: true,
          appsScriptUrl: targetUrl,
          members: mergedMembers,
          ledger: rawLedger,
          kewangan: rawKewangan.length > 0 ? rawKewangan : (state.kewangan || []),
          chartRoles: (result.data.chartRoles && Object.keys(result.data.chartRoles).length > 0) ? result.data.chartRoles : state.chartRoles,
          pekelilingList: (result.data.pekelilingList && result.data.pekelilingList.length > 0) ? result.data.pekelilingList : state.pekelilingList
        });

        await onChangeState(newState);
        localStorage.setItem('khairat_gong_badak', JSON.stringify(newState));
        localStorage.setItem('khairat_gong_badak_state_v1', JSON.stringify(newState));

        setTestResult({
          success: true,
          message: `Berjaya menarik data dari Google Sheets! (${newState.members.length} rekod ahli & ${rawLedger.length} baris rekod lejar ditemui dan diselaraskan).`
        });
      } else {
        throw new Error(result.message || 'Gagal menarik data dari Google Sheets.');
      }
    } catch (err: any) {
      setTestResult({
        success: false,
        message: `Gagal menarik data: ${err.message}`
      });
    } finally {
      setTestLoading(false);
    }
  };

  const handleCopyCodeText = () => {
    navigator.clipboard.writeText(getAppsScriptGoogleCode());
    setCopiedScript(true);
    setTimeout(() => setCopiedScript(false), 4000);
  };

  return (
    <div className="space-y-6 font-sans" id="integration-panel-component">
      
      {/* Sub-Layout Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6" id="integration-workspace">
        
        {/* Left Column: API URLs & Switches */}
        <div className="lg:col-span-3 space-y-4" id="integration-controls-rail">
          
          {/* Central Live Server Sync Console */}
          <div className="bg-slate-900 text-white p-5 rounded-xl border border-slate-950 shadow-md space-y-4">
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-800">
              <div className={`h-2.5 w-2.5 rounded-full ${(isServerConnected === true || (state.useGoogleSheets && state.appsScriptUrl)) ? 'bg-emerald-400 animate-pulse' : 'bg-rose-500 animate-pulse'}`}></div>
              <div>
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-205">Penyegerakan Fail Pusat (Kontena / Vercel)</h3>
                <p className="text-[10px] text-slate-400 font-sans mt-0.5">Sistem memantau mod hubungan pelayan dan membimbing persediaan awan.</p>
              </div>
            </div>

            {(state.useGoogleSheets && state.appsScriptUrl) ? (
              <div className="bg-emerald-950/80 border border-emerald-800 p-4 rounded-xl space-y-2">
                <div className="flex gap-2 text-emerald-300 font-bold text-xs">
                  <CheckCircle className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>Integrasi Google Sheets Aktif & Hijau!</span>
                </div>
                <p className="text-[11px] text-emerald-200/90 leading-relaxed font-sans">
                  Hebat! Aplikasi anda kini menggunakan Google Sheets sebagai pangkalan data awan dwi-hala yang selamat. Semua data anda disegerak secara automatik antara peranti Admin (Telefon/Komputer) dan Pelawat tanpa ralat.
                </p>
              </div>
            ) : isServerConnected === 'HTTP 404' || String(isServerConnected).includes('404') ? (
              <div className="bg-amber-950/70 border border-amber-850 p-4 rounded-xl space-y-3">
                <div className="flex gap-2 text-amber-250 font-bold text-xs">
                  <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>Sebab ralat HTTP 404 di Vercel:</span>
                </div>
                <p className="text-[11px] text-amber-200/90 leading-relaxed font-sans">
                  Pautan <code className="bg-amber-950 px-1 py-0.5 rounded text-amber-300 font-mono">khairat-v3.vercel.app</code> dihoskan secara <strong>statik (serverless)</strong> di sistem cloud Vercel. Vercel secara lalai tiada pelayan backend Node.js yang aktif untuk menyimpan fail JSON. Oleh itu ralat status <strong>HTTP 404</strong> berlaku kerana pelayan kontena tempatan tidak berjalan di Vercel.
                </p>
                <div className="bg-amber-950/90 p-3 rounded-lg border border-amber-900/60 font-sans text-[11px] text-amber-100">
                  <p className="font-semibold text-emerald-450 flex items-center gap-1.5 mb-1">
                    <CheckCircle className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                    Penyelesaian Mudah & Kekal:
                  </p>
                  Sila aktifkan <strong>"Kefungsian Integrasi Google Sheets"</strong> di kotak sebelah kanan ini! Integrasi Google Sheets berjalan terus dari pelayar web (client-side) secara percuma untuk menyegerak dan berkongsi pangkalan data dengan lebih 333+ ahli serta peranti tetamu tanpa had.
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-slate-300 leading-relaxed font-sans">
                Sistem ini membolehkan data anda disegerak secara langsung (real-time) antara peranti <strong>Pentadbir (Admin)</strong> dan peranti <strong>Tetamu/Pelawat</strong> menggunakan simpanan server kontena tanpa memerlukan persediaan manual Google Sheet.
              </p>
            )}

            <div className="grid grid-cols-2 gap-3 bg-slate-950 p-3 rounded-lg border border-slate-800/80 font-mono text-[10px]">
              <div>
                <span className="text-slate-450 block uppercase tracking-tight">Ahli Lokal (Pelayar Ini):</span>
                <span className="text-xs font-bold text-white">{state.members?.length || 0} Orang Berdaftar</span>
              </div>
              <div>
                <span className="text-slate-450 block uppercase tracking-tight">Status Hubungan Pusat:</span>
                <span className={`text-xs font-bold flex items-center gap-1 ${(isServerConnected === true || (state.useGoogleSheets && state.appsScriptUrl)) ? 'text-emerald-300' : 'text-rose-350'}`}>
                  <span className={`inline-block h-2 w-2 rounded-full ${(isServerConnected === true || (state.useGoogleSheets && state.appsScriptUrl)) ? 'bg-emerald-400' : 'bg-rose-400'}`}></span>
                  {isServerConnected === true 
                    ? 'Terhubung (Server Kontena)' 
                    : (state.useGoogleSheets && state.appsScriptUrl) 
                      ? 'Terhubung (Google Sheets)' 
                      : 'Mod Offline / Vercel (Lokal)'}
                </span>
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <span className="block text-[9px] font-bold text-slate-400 uppercase tracking-widest font-sans">Aksi Penyegerkan Pusat Pentadbir:</span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={handleForcePushToCentralServer}
                  disabled={centralLoading}
                  className="py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-extrabold text-[10px] uppercase rounded-lg tracking-wider transition border-b-2 border-emerald-900 cursor-pointer flex items-center justify-center gap-1.5 shadow-sm"
                  title="Tekan ini untuk hantar data ahli anda ke server"
                >
                  <RefreshCw className={`h-3 w-3 ${centralLoading ? 'animate-spin' : ''}`} />
                  <span>Tolak Data ke Server (Push)</span>
                </button>
                <button
                  type="button"
                  onClick={handleForcePullFromCentralServer}
                  disabled={centralLoading}
                  className="py-2.5 px-4 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-100 font-extrabold text-[10px] uppercase rounded-lg tracking-wider transition border-b-2 border-slate-950 cursor-pointer flex items-center justify-center gap-1.5 shadow-sm"
                  title="Ambil data terbaharu dari server"
                >
                  <RefreshCw className="h-3 w-3 text-slate-400" />
                  <span>Tarik Data Server (Pull)</span>
                </button>
              </div>
              <span className="text-[9px] text-slate-450 block leading-relaxed font-sans italic">
                *Nota: Sekiranya menggunakan Vercel, sila abaikan butang "Tolak/Tarik Data Server" ini dan gunakan Google Sheets di sebelah kanan.
              </span>
            </div>

            {centralResult && (
              <div className={`p-3 rounded-lg border text-xs leading-relaxed ${
                centralResult.success
                  ? 'bg-emerald-950/80 border-emerald-800 text-emerald-250'
                  : 'bg-rose-950/80 border-rose-900 text-rose-250'
              }`}>
                <div className="flex gap-2 font-sans font-medium text-[10.5px]">
                  {centralResult.success ? (
                    <CheckCircle className="h-4 w-4 text-emerald-400 shrink-0" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 text-rose-450 shrink-0" />
                  )}
                  <span>{centralResult.message}</span>
                </div>
              </div>
            )}
          </div>

          <div className="bg-white p-5 rounded-xl border border-slate-100 shadow-xs space-y-4">
            
            {/* Column Header */}
            <div className="flex justify-between items-center pb-3 border-b border-slate-150">
              <div>
                <h3 className="text-xs font-extrabold text-slate-700 uppercase tracking-tight">Kefungsian Integrasi Google Sheets (A1-H1)</h3>
                <p className="text-[10px] text-slate-400">Penyegerakan awan dwi-hala aktif bagi Kampung Gong Badak.</p>
              </div>
              
              {/* Clean Interactive Role Toggle Indicator Switch mapped */}
              <button
                onClick={handleToggleIntegration}
                className={`p-1 rounded cursor-pointer transition-all ${
                  state.useGoogleSheets ? 'text-emerald-600 hover:text-emerald-800' : 'text-slate-400 hover:text-slate-500'
                }`}
                title={state.useGoogleSheets ? 'Nyahaktif Integrasi' : 'Aktifkan Integrasi'}
              >
                {state.useGoogleSheets ? (
                  <ToggleRight className="h-9 w-9 stroke-1.5" />
                ) : (
                  <ToggleLeft className="h-9 w-9 stroke-1.5" />
                )}
              </button>
            </div>

            {/* Connection Status Description Card */}
            <div className={`p-4 rounded-lg border text-xs leading-relaxed flex gap-3 ${
              state.useGoogleSheets
                ? 'bg-emerald-50/70 border-emerald-150 text-emerald-950'
                : 'bg-slate-50 border-slate-200 text-slate-500'
            }`}>
              <Radio className={`h-5 w-5 shrink-0 ${state.useGoogleSheets ? 'text-emerald-600 animate-pulse' : 'text-slate-400'}`} />
              <div>
                <strong className="block text-[11px] uppercase tracking-wide">
                  {state.useGoogleSheets ? 'STATUS: Integrasi Diaktifkan' : 'STATUS: Mod Luar Talian (Offline Only)'}
                </strong>
                <p className="mt-0.5 text-[10px]">
                  {state.useGoogleSheets
                    ? 'Aplikasi sedang dipautkan mengikut dwi-hala remote Google Sheets. Sebarang pembatasan yuran baru atau ahli didaftar akan cuba disegerak terus ke Web App URL anda.'
                    : 'Aplikasi kini hanya beroperasi di atas storan lokal pelayar web ini sahaja. Data lejar anda selamat, namun tidak terpusat dalam rekod Google Sheets Kampung Gong Badak.'}
                </p>
              </div>
            </div>

            {/* API Web App URL Fields Setup */}
            <div className="space-y-2.5 pt-1.5">
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wide font-sans">
                Google Apps Script Web App URL (A1)
              </label>
              
              <div className="flex gap-2">
                <input
                  type="url"
                  placeholder="https://script.google.com/macros/s/.../exec"
                  className="flex-grow bg-slate-50 border border-slate-300 text-slate-905 text-xs rounded-lg px-3 py-2 outline-none focus:bg-white focus:ring-1 focus:ring-emerald-500 font-mono text-[11px]"
                  value={appsScriptUrlInput}
                  onChange={(e) => setAppsScriptUrlInput(e.target.value)}
                  disabled={!state.useGoogleSheets}
                />
                <button
                  type="button"
                  onClick={handleSaveUrl}
                  disabled={!state.useGoogleSheets}
                  className="px-4 py-2.5 bg-[#0f172a] hover:bg-slate-800 disabled:opacity-45 text-white font-bold text-[10px] uppercase rounded-lg transition shadow-xs cursor-pointer select-none font-sans"
                >
                  Simpan URL
                </button>
              </div>
              <span className="text-xxs text-slate-400 block leading-relaxed font-sans">
                Akses ini wajib mengandungi pengenal-maklumat web app `exec` hujung Google Sheet anda.
              </span>
            </div>

            {/* Pautan Perkongsian Tetamu (Untuk Vercel / Tanpa Server) */}
            {state.useGoogleSheets && state.appsScriptUrl && (() => {
              // Automatically convert "ais-dev-..." to "ais-pre-..." to prevent 403 Forbidden
              const currentOrigin = window.location.origin;
              const autoSharedOrigin = currentOrigin.replace('ais-dev-', 'ais-pre-');
              
              // Local state or variable for domain choice
              // Let us render a select picker or simple choice bar to allow the user to select their desired production URL.
              // We'll store this choice in a local state inside the component by declaring it. Let's see if we should define it first.
              return (
                <div className="bg-emerald-50/60 p-4 rounded-xl border border-emerald-200/60 space-y-3 font-sans">
                  <div className="flex items-center gap-1.5 font-bold text-[11px] text-emerald-950 uppercase tracking-wide">
                    <Share2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    <span>Pautan Kongsi Ahli / Tetamu (Sangat Penting):</span>
                  </div>

                  {/* Penjelasan Ralat 403 */}
                  <div className="bg-rose-50 border border-rose-200 p-3 rounded-lg text-[10.5px] text-rose-950 space-y-1.5 leading-relaxed">
                    <p className="font-extrabold flex items-center gap-1 text-rose-800">
                      <AlertTriangle className="h-3.5 w-3.5 text-rose-600 shrink-0" />
                      Kenapa Tetamu Mendapat Ralat 403 (Forbidden)?
                    </p>
                    <p>
                      Pautan yang bermula dengan <code className="bg-rose-100 text-rose-800 px-1 py-0.5 rounded font-mono">ais-dev-...</code> adalah <strong>persekitaran pembangunan peribadi anda (Admin sandbox)</strong>. Google Cloud melindunginya daripada akses luar.
                    </p>
                    <p className="font-semibold text-emerald-900">
                      <strong>Penyelesaian:</strong> Tukar pilihan domain di bawah ke <strong>Aplikasi Vercel</strong> atau <strong>Shared App (ais-pre-...)</strong> sebelum menyalin dan menghantar pautan kepada ahli/tetamu!
                    </p>
                  </div>

                  {/* Pemilihan Base Domain */}
                  <div className="space-y-1">
                    <span className="block text-[9.5px] font-bold text-slate-500 uppercase tracking-wider">Pilih Domain Untuk Tetamu:</span>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          (window as any)._guestDomainChoice = 'vercel';
                          // trigger force-update on state or local variable by mimicking state via a small trick
                          // Since we want this to be responsive, we can use a small local state or simply store in state. 
                          // Let's add direct state to IntegrationPanel component for this.
                          setGuestDomainChoice('vercel');
                        }}
                        className={`px-2 py-1.5 rounded text-[10px] uppercase font-bold tracking-tight text-center border cursor-pointer select-none transition ${
                          guestDomainChoice === 'vercel'
                            ? 'bg-emerald-600 border-emerald-700 text-white shadow-xs'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        Aplikasi Vercel
                      </button>
                      
                      <button
                        type="button"
                        onClick={() => {
                          setGuestDomainChoice('shared_app');
                        }}
                        className={`px-2 py-1.5 rounded text-[10px] uppercase font-bold tracking-tight text-center border cursor-pointer select-none transition ${
                          guestDomainChoice === 'shared_app'
                            ? 'bg-emerald-600 border-emerald-700 text-white shadow-xs'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        Shared App (pre)
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setGuestDomainChoice('current');
                        }}
                        className={`px-2 py-1.5 rounded text-[10px] uppercase font-bold tracking-tight text-center border cursor-pointer select-none transition ${
                          guestDomainChoice === 'current'
                            ? 'bg-rose-100 border-rose-300 text-rose-950 font-black'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                        title="Hanya untuk kegunaan penguji persendirian sahaja"
                      >
                        Dev URL (Lalai/Private)
                      </button>
                    </div>
                  </div>

                  {/* Domain yang dipilih */}
                  {guestDomainChoice === 'vercel' && (
                    <div className="bg-slate-100 p-2 rounded text-[10px] text-slate-700 leading-snug font-sans">
                      <strong>Domain Terpilih: Vercel Production.</strong> Sila salin pautan di bawah. Pautan ini paling disyorkan kerana tiada sekatan akses untuk tetamu global.
                    </div>
                  )}
                  {guestDomainChoice === 'shared_app' && (
                    <div className="bg-indigo-50 p-2 rounded text-[10px] text-indigo-900 leading-snug font-sans">
                      <strong>Domain Terpilih: Shared App AI Studio (ais-pre-...).</strong> Membolehkan sesiapa sahaja mencuba aplikasi di platform Google tanpa sekatan 403.
                    </div>
                  )}
                  {guestDomainChoice === 'current' && (
                    <div className="bg-rose-50 p-2 rounded text-[10px] text-rose-900 leading-snug font-sans">
                      <strong>Amaran: Dev URL Terpilih.</strong> Tetamu yang tidak log masuk sebagai pentadbir di Google Cloud Run kacak ini akan mendapat <strong>Ralat 403 Forbidden</strong>.
                    </div>
                  )}

                   {/* Penjana Pautan Terakhir */}
                   {(() => {
                     let baseOrigin = currentOrigin;
                     if (guestDomainChoice === 'vercel') {
                       baseOrigin = 'https://khairat-v3.vercel.app';
                     } else if (guestDomainChoice === 'shared_app') {
                       baseOrigin = autoSharedOrigin;
                     }
                     
                     const finalShareUrl = `${baseOrigin}${window.location.pathname}?s=${encodeURIComponent(state.appsScriptUrl)}`;
                     const currentShortUrl = shortenedUrls[guestDomainChoice];
                     
                     return (
                       <div className="space-y-3 pt-2 border-t border-emerald-100">
                         {/* Option A: Long Link */}
                         <div className="space-y-1">
                           <label className="block text-[9.5px] font-bold text-emerald-950 uppercase tracking-wide">
                             Pilihan 1: Pautan Asal (Panjang)
                           </label>
                           <div className="flex gap-2">
                             <input
                               type="text"
                               readOnly
                               id="guest-share-url-input"
                               onClick={(e) => (e.target as HTMLInputElement).select()}
                               className="flex-grow bg-white border border-emerald-300 text-emerald-950 text-[10px] rounded px-3 py-1.5 focus:outline-none font-mono"
                               value={finalShareUrl}
                             />
                             <button
                               type="button"
                               onClick={() => {
                                 navigator.clipboard.writeText(finalShareUrl);
                                 alert(`Berjaya menyalin pautan tetamu (${guestDomainChoice.toUpperCase()}) ke dalam clipboard!`);
                               }}
                               className="px-3 py-1.5 bg-slate-700 hover:bg-slate-800 text-white font-bold text-[10px] uppercase rounded transition cursor-pointer select-none shrink-0"
                             >
                               Salin Pautan Asal
                             </button>
                           </div>
                         </div>

                         {/* Option B: Short Link */}
                         <div className="bg-white/80 p-3 rounded-lg border border-emerald-200 space-y-1.5">
                           <div className="flex items-center justify-between">
                             <label className="block text-[9.5px] font-extrabold text-emerald-950 uppercase tracking-wide">
                               Pilihan 2: Pautan Pendek (Short URL / Sangat Sesuai Untuk WhatsApp)
                             </label>
                             {currentShortUrl && (
                               <span className="text-[9px] bg-emerald-100 text-emerald-800 font-bold px-1.5 py-0.5 rounded uppercase">
                                 Selesai Dijana
                               </span>
                             )}
                           </div>
                           
                           {currentShortUrl ? (
                             <div className="flex gap-2">
                               <input
                                 type="text"
                                 readOnly
                                 onClick={(e) => (e.target as HTMLInputElement).select()}
                                 className="flex-grow bg-emerald-50 border border-emerald-400 text-emerald-950 text-[10.5px] font-bold rounded px-3 py-1.5 focus:outline-none font-mono"
                                 value={currentShortUrl}
                               />
                               <button
                                 type="button"
                                 onClick={() => {
                                   navigator.clipboard.writeText(currentShortUrl);
                                   alert('Berjaya menyalin PAUTAN PENDEK tetamu ke dalam clipboard! Anda kini boleh berkongsi di WhatsApp.');
                                 }}
                                 className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-[10px] uppercase rounded transition cursor-pointer select-none shrink-0 shadow-3xs"
                               >
                                 Salin Pautan Pendek
                               </button>
                             </div>
                           ) : (
                             <div className="space-y-2">
                               <p className="text-[9.5px] text-slate-500 font-sans leading-relaxed">
                                 Malas hantar pautan panjang? Klik butang di bawah untuk mengecilkan pautan {guestDomainChoice.toUpperCase()} menjadi pautan pendek bertaraf dunia (TinyURL) secara automatik untuk memudahkan hantaran media sosial.
                               </p>
                               <button
                                 type="button"
                                 disabled={shortenLoading}
                                 onClick={() => handleGenerateShortLink(finalShareUrl, guestDomainChoice)}
                                 className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-400 text-white font-black text-[10px] uppercase rounded transition cursor-pointer flex items-center justify-center gap-1.5 shadow-2xs"
                               >
                                 {shortenLoading ? (
                                   <>
                                     <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                                     <span>Sedang Menjana Pautan Pendek... Sila Tunggu Sebentar</span>
                                   </>
                                 ) : (
                                   <>
                                     <Share2 className="h-3.5 w-3.5" />
                                     <span>Jana & Dapatkan Pautan Pendek (Short URL)</span>
                                   </>
                                 )}
                               </button>

                               {shortenError && (
                                 <div className="bg-rose-50 border border-rose-200 p-2 rounded text-[10px] text-rose-900 font-sans mt-1">
                                   <strong>Gagal jana pautan pendek:</strong> {shortenError}. Anda masih boleh menyalin Pilihan 1 (Pautan Asal) di atas secara manual!
                                 </div>
                               )}
                             </div>
                           )}
                         </div>
                       </div>
                     );
                   })()}
                  
                  <span className="text-[9px] text-slate-500 font-sans block leading-snug">
                    *Nota: Sebaik sahaja ahli kariah membuka pautan ini, sistem akan terus mendaftar ke dalam mod <strong>Pelawat (Read-Only)</strong> dan memperoleh senarai <strong>{state.members?.length || 0} ahli secara langsung (live)</strong>.
                  </span>
                </div>
              );
            })()}

            {/* Sync Action Controllers */}
            {state.useGoogleSheets && (
              <div className="pt-3 border-t border-slate-100 space-y-3">
                <span className="block text-[10px] font-bold text-slate-500 uppercase tracking-wide font-sans">Manual Sync & Ujian Komunikasi</span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    onClick={handleTestConnection}
                    disabled={testLoading || syncLoading}
                    className="px-3 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-[9px] font-black uppercase rounded transition flex items-center justify-center gap-1.5 cursor-pointer shadow-3xs"
                  >
                    <RefreshCw className={`h-3 w-3 ${testLoading ? 'animate-spin' : ''}`} />
                    Uji Sambungan
                  </button>
                  <button
                    onClick={handleForcePull}
                    disabled={testLoading || syncLoading}
                    className="px-3 py-2 bg-indigo-50 hover:bg-indigo-105 border border-indigo-200 text-indigo-850 text-[9px] font-black uppercase rounded transition flex items-center justify-center gap-1.5 cursor-pointer shadow-3xs"
                  >
                    <RefreshCw className="h-3 w-3 text-indigo-505" />
                    Tarik Data (Pull)
                  </button>
                  <button
                    onClick={handleForcePushToSheets}
                    disabled={testLoading || syncLoading}
                    className="px-3 py-2 bg-emerald-50 hover:bg-emerald-105 border border-emerald-200 text-emerald-850 text-[9px] font-black uppercase rounded transition flex items-center justify-center gap-1.5 cursor-pointer shadow-3xs"
                  >
                    <RefreshCw className="h-3 w-3 text-emerald-600" />
                    Tolak Data (Push)
                  </button>
                </div>
              </div>
            )}

            {/* Legacy 6-column script warning banner */}
            {legacyScriptWarning && (
              <div className="p-3.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-950 text-xs space-y-2">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="h-4.5 w-4.5 text-amber-600 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <span className="font-black block text-[10.5px] uppercase tracking-wide text-amber-900">
                      Skrip Google Sheets Masih Versi Lama (Tiada Lajur G Tanggungan & H No. Telefon)
                    </span>
                    <p className="text-[11px] leading-relaxed">
                      Walaupun kolum <strong>G (Tanggungan)</strong> dan <strong>H (No. Telefon)</strong> sudah ada pada helaian Google Sheet anda, Web App pada URL aktif di bawah masih membalas data versi lama (6 lajur):
                    </p>
                    <div className="bg-amber-100/80 border border-amber-300 rounded px-2 py-1 font-mono text-[10px] break-all text-amber-950">
                      {appsScriptUrlInput.trim() || state.appsScriptUrl}
                    </div>
                    <ol className="list-decimal pl-4 text-[10.5px] space-y-0.5 font-medium pt-0.5">
                      <li>Klik <strong>Salin Kod Google Apps Script</strong> di sebelah kanan, padam semua kod lama dalam <code>Code.gs</code>, tampal kod baharu dan tekan <strong>Save (Ctrl+S)</strong>.</li>
                      <li>Klik <strong>Deploy &rarr; Manage deployments</strong> (<strong>jangan</strong> klik <em>New deployment</em> kecuali anda mahu guna URL baharu).</li>
                      <li>Klik ikon <strong>Pensel (Edit)</strong> pada deployment yang sama &rarr; pastikan dropdown <em>Version</em> ditukar kepada <strong>New version</strong> &rarr; klik <strong>Deploy</strong>.</li>
                      <li>(Jika anda tertekan <em>New deployment</em> sebelum ini, salin URL Web App baharu itu ke kotak URL di atas, tekan <strong>Simpan URL</strong>, kemudian tekan <strong>Tolak Data (Push)</strong>.)</li>
                    </ol>
                  </div>
                </div>
              </div>
            )}

            {/* Debugging / Testing Feedback Logs placeholder wrapper */}
            {testResult && (
              <div className={`p-3.5 rounded-lg border text-xs ${
                testResult.success
                  ? 'bg-emerald-50/70 border-emerald-200 text-emerald-805'
                  : 'bg-rose-50/70 border-rose-200 text-rose-805'
              }`}>
                <div className="flex gap-2">
                  {testResult.success ? (
                    <CheckCircle className="h-4 w-4 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
                  )}
                  <div className="space-y-1">
                    <span className="font-extrabold block text-[10px] uppercase tracking-wide">Log Transaksi Sistem</span>
                    <p className="text-[11px] leading-relaxed font-sans">{testResult.message}</p>
                  </div>
                </div>
              </div>
            )}

          </div>

          {/* Custom Backup & Sync Card Requested by User */}
          <div className="bg-white p-5 rounded-xl border border-slate-100 shadow-xs space-y-4 font-sans">
            <div>
              <h3 className="text-xs font-extrabold text-slate-700 uppercase tracking-tight">Pengurusan Penyegerakan & Sandaran</h3>
              <p className="text-[10px] text-slate-400">Pastikan integriti data disandarkan secara berkala ke pangkalan awan bersepadu anda.</p>
            </div>

            {state.useGoogleSheets && state.appsScriptUrl ? (
              <div className="space-y-3">
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Menyalin dan memuat naik semua data ahli kariah, status keahlian, dan rekod lejar bayaran sumbangan yang disimpan dalam pelayar tempatan terus ke lembaran kerja Google Sheets anda. Tindakan ini akan mengemas kini sandaran awan anda mengikut maklumat terkini.
                </p>
                
                <button
                  type="button"
                  onClick={handleForcePushToSheets}
                  disabled={testLoading || syncLoading}
                  className="w-full py-3 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-extrabold text-xs uppercase rounded-lg tracking-wider transition border-b-4 border-emerald-950 flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-emerald-700/10"
                >
                  <RefreshCw className={`h-4 w-4 ${testLoading || syncLoading ? 'animate-spin' : ''}`} />
                  <span>{testLoading ? 'Sedang Memuat Naik Data ke Google Sheets...' : 'Muat Naik (Push) Data Tempatan ke Google Sheets'}</span>
                </button>

                {testResult && (
                  <div className={`p-3 rounded-lg border text-xs ${
                    testResult.success
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-850'
                      : 'bg-rose-50 border-rose-200 text-rose-850'
                  }`}>
                    <div className="flex gap-2 items-start">
                      {testResult.success ? (
                        <CheckCircle className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                      )}
                      <p className="text-[11px] font-semibold leading-relaxed font-sans">{testResult.message}</p>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="p-3.5 bg-amber-50 border border-amber-200 text-amber-800 rounded-lg text-[11px] flex items-start gap-2 leading-relaxed">
                <AlertTriangle className="h-4.5 w-4.5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-extrabold block text-[10px] uppercase tracking-wide">Fungsi Dinonaktifkan</span>
                  Sila aktifkan <strong>Kefungsian Integrasi Google Sheets</strong> di atas dan masukkan URL Web App yang sah terlebih dahulu untuk menguruskan fungsi muat naik dan sandaran data tempatan secara penuh.
                </div>
              </div>
            )}
          </div>

          {/* Custom Portal Parameters Configuration Card (Fee rate & password changes) */}
          <div className="bg-white p-5 rounded-xl border border-slate-100 shadow-xs space-y-4">
            <div>
              <h3 className="text-xs font-extrabold text-slate-700 uppercase tracking-tight">Tetapan Sistem Utama</h3>
              <p className="text-[10px] text-slate-400">Konfigurasi kadar yuran semasa dan kata laluan keselamatan admin.</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {/* Fee Rate field */}
              <div className="space-y-1.5">
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wide font-sans">
                  Kadar Yuran Bulanan (RM)
                </label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-slate-105 font-bold text-xs">
                    RM
                  </span>
                  <input
                    type="number"
                    step="0.5"
                    min="1"
                    className="w-full bg-slate-50 border border-slate-300 text-slate-900 text-xs rounded-lg pl-9 pr-3 py-2 outline-none focus:bg-white focus:ring-1 focus:ring-emerald-500 font-bold font-sans"
                    value={kadarYuranInput}
                    onChange={(e) => setKadarYuranInput(e.target.value)}
                  />
                </div>
                <span className="text-xxs text-slate-400 block font-sans">
                  Kiraan tunggakan dilaraskan mengikut kadar ini. (Nilai lalai: RM3)
                </span>
              </div>

              {/* Security password changing */}
              <div className="space-y-1.5">
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wide font-sans">
                  Kata Laluan Pentadbir (Admin)
                </label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">
                    <Key className="h-3.5 w-3.5" />
                  </span>
                  <input
                    type="text"
                    className="w-full bg-slate-50 border border-slate-300 text-slate-900 text-xs rounded-lg pl-9 pr-3 py-2 outline-none focus:bg-white focus:ring-1 focus:ring-emerald-500 font-bold font-mono text-[11px]"
                    value={adminPasswordInput}
                    onChange={(e) => setAdminPasswordInput(e.target.value)}
                    placeholder="gongbadak123"
                  />
                </div>
                <span className="text-xxs text-slate-400 block font-sans">
                  Menukar kata laluan akses pentadbir dalam gerbang log masuk.
                </span>
              </div>

              {/* AJK security password changing */}
              <div className="space-y-1.5">
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wide font-sans">
                  Kata Laluan Ahli Jawatankuasa (AJK)
                </label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">
                    <Key className="h-3.5 w-3.5 animate-pulse text-amber-500" />
                  </span>
                  <input
                    type="text"
                    className="w-full bg-slate-50 border border-slate-300 text-slate-900 text-xs rounded-lg pl-9 pr-3 py-2 outline-none focus:bg-white focus:ring-1 focus:ring-amber-500 font-bold font-mono text-[11px]"
                    value={ajkPasswordInput}
                    onChange={(e) => setAjkPasswordInput(e.target.value)}
                    placeholder="khairat123"
                  />
                </div>
                <span className="text-xxs text-slate-400 block font-sans">
                  Menukar kata laluan akses Ahli Jawatankuasa (AJK).
                </span>
              </div>
            </div>

            {saveSettingsSuccess && (
              <div className="p-3 bg-emerald-50/70 border border-emerald-150 rounded-lg text-emerald-805 text-xxs font-bold flex items-center gap-1.5">
                <CheckCircle className="h-4 w-4 text-emerald-600" />
                <span>Tetapan portal telah berjaya dikemaskini dan disimpan secara lokal!</span>
              </div>
            )}

            <div className="pt-2 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={handleUpdatePortalSettings}
                className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-[10px] uppercase rounded-lg transition shadow-xs cursor-pointer select-none font-sans border-b border-emerald-900"
              >
                Simpan Konfigurasi
              </button>
            </div>
          </div>

          {/* Pusat Sandaran Lengkap Aplikasi (Full System Backup ZIP & Scripts) */}
          <div className="bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-5 rounded-xl border border-indigo-800/60 shadow-lg space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-indigo-800/50">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-indigo-600/30 rounded-lg border border-indigo-400/30 text-indigo-300">
                  <Archive className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-xs font-black uppercase tracking-wider text-indigo-200">
                    Pusat Sandaran Lengkap Aplikasi (Full Backup ZIP)
                  </h3>
                  <p className="text-[10px] text-indigo-300/80 font-sans mt-0.5">
                    Hasilkan dan muat turun salinan lengkap keseluruhan sistem dan pangkalan data.
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-1 bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 rounded-full text-[10px] font-bold font-mono">
                {state.members?.length || 0} Ahli • {state.ledger?.length || 0} Lejar
              </span>
            </div>

            <p className="text-[11px] text-slate-300 leading-relaxed font-sans">
              Salinan arkib <strong>ZIP</strong> ini mengandungi fail pangkalan data penuh (<code className="bg-indigo-950 px-1.5 py-0.5 rounded text-indigo-200 font-mono text-[10px]">db_state.json</code>), kesemua modul kod sumber sistem (<code className="bg-indigo-950 px-1.5 py-0.5 rounded text-indigo-200 font-mono text-[10px]">src/</code>), pelayan backend (<code className="bg-indigo-950 px-1.5 py-0.5 rounded text-indigo-200 font-mono text-[10px]">server.ts</code>), serta panduan pemulihan lengkap.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={handleDownloadZipBackup}
                disabled={downloadingZip}
                className="py-3 px-4 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-extrabold text-[11px] uppercase rounded-xl tracking-wider transition border-b-2 border-indigo-900 cursor-pointer flex items-center justify-center gap-2 shadow-md hover:shadow-indigo-500/25"
                title="Muat turun fail ZIP sandaran penuh"
              >
                {downloadingZip ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin text-white" />
                    <span>Menjana Fail ZIP...</span>
                  </>
                ) : (
                  <>
                    <Download className="h-4 w-4 text-indigo-200" />
                    <span>Muat Turun Sandaran (.ZIP)</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleDownloadJsonBackup}
                className="py-3 px-4 bg-slate-800 hover:bg-slate-700 text-slate-200 font-extrabold text-[11px] uppercase rounded-xl tracking-wider transition border-b-2 border-slate-950 cursor-pointer flex items-center justify-center gap-2 shadow-sm"
                title="Muat turun hanya data JSON"
              >
                <FileArchive className="h-4 w-4 text-emerald-400" />
                <span>Muat Turun Data Sahaja (.JSON)</span>
              </button>
            </div>

            {backupDownloadMsg && (
              <div className={`p-3 rounded-lg border text-xs leading-relaxed ${
                backupDownloadMsg.type === 'success'
                  ? 'bg-emerald-950/80 border-emerald-800 text-emerald-200'
                  : 'bg-amber-950/80 border-amber-800 text-amber-200'
              }`}>
                <div className="flex gap-2 font-sans font-medium text-[11px]">
                  {backupDownloadMsg.type === 'success' ? (
                    <CheckCircle className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                  )}
                  <span>{backupDownloadMsg.text}</span>
                </div>
              </div>
            )}

            {/* Skrip Terminal / CLI Information */}
            <div className="bg-slate-950/80 border border-indigo-900/40 rounded-xl p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-indigo-300 uppercase tracking-widest flex items-center gap-1.5 font-mono">
                  <Terminal className="h-3.5 w-3.5 text-indigo-400" />
                  Skrip Backup Melalui Terminal / Command Line:
                </span>
                <button
                  type="button"
                  onClick={() => handleCopyBackupCommand('npm run backup')}
                  className="px-2 py-0.5 bg-indigo-900/60 hover:bg-indigo-800 text-indigo-200 rounded text-[9px] font-mono flex items-center gap-1 transition cursor-pointer"
                >
                  {copiedCommand ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                  {copiedCommand ? 'Disalin!' : 'Salin Arahan'}
                </button>
              </div>

              <div className="bg-black/60 p-2.5 rounded-lg border border-slate-800 font-mono text-[11px] text-emerald-400 space-y-1">
                <div className="text-slate-400 text-[10px]"># Menjalankan skrip backup lengkap secara automatik:</div>
                <div className="select-all">$ npm run backup</div>
                <div className="text-slate-400 text-[10px] pt-1"># Atau jalankan skrip bash secara terus:</div>
                <div className="select-all">$ bash backup.sh</div>
              </div>

              <div className="text-[10px] text-slate-400 leading-normal font-sans pt-1">
                <strong className="text-slate-300">Cara Restore:</strong> Buka folder yang diekstrak &rarr; jalankan <code className="text-indigo-300 font-mono">npm install</code> &rarr; kemudian <code className="text-emerald-300 font-mono">npm run dev</code>. Rujuk fail <code className="text-indigo-300 font-mono">PANDUAN_PEMULIHAN.md</code> di dalam arkib untuk panduan penuh.
              </div>
            </div>
          </div>

          {/* Quick Info Box */}
          <div className="bg-white p-5 rounded-xl border border-slate-100 shadow-xs space-y-2 font-sans">
            <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest block pb-1 border-b border-slate-150 font-sans">
              Formulas & Google Spill Setup
            </h4>
            <p className="text-slate-500 text-[11px] leading-relaxed font-sans">
              Untuk mengelakkan kerosakan format lejar di Google Sheets, kod Google Apps Script kami membenarkan pengiraan yuran secara automatik. Namun sekiranya anda mahu formula lekatan tersuai (Spill Formula) dibasuh secara terus ke komputer anda, sila lihat formula terperinci di palam sebelah kanan.
            </p>
          </div>

        </div>

        {/* Right Column: Steps to Deploy Sheet Script */}
        <div className="lg:col-span-2 space-y-4" id="integration-instructions-rail">
          
          <div className="bg-white p-5 rounded-xl border border-slate-100 shadow-xs space-y-4">
            
            <h4 className="text-[10px] font-black text-slate-505 uppercase tracking-widest block pb-1.5 border-b border-slate-150 font-sans">
              Manual Pemasangan Apps Script
            </h4>

            <div className="space-y-3.5 text-xs leading-relaxed font-sans text-slate-605">
              
              <div className="space-y-1">
                <span className="font-bold text-slate-800 block">Langkah A: Bina File Google Sheet</span>
                <p className="text-slate-500 text-[11px]">Bina satu helaian Google Sheets kosong di Google Drive anda. Anda tidak perlu mencipta sebarang tab secara manual kerana enjin Apps Script akan menjana tab <strong>"Pangkalan Data Ahli"</strong>, <strong>"Rekod Jadual Pembayaran (Lejar)"</strong>, dan <strong>"Penyata Kira-Kira (Kewangan)"</strong> secara automatik pada larian pertama!</p>
              </div>

              <div className="space-y-1">
                <span className="font-bold text-slate-800 block">Langkah B: Masuk Menu Extensions</span>
                <p className="text-slate-500 text-[11px]">Pada Google Sheet anda, klik menu <strong className="text-slate-700">Extensions</strong> &rarr; pilih <strong className="text-slate-700">Apps Script</strong>.</p>
              </div>

              <div className="space-y-1">
                <span className="font-bold text-slate-800 block">Langkah C: Lekatkan Kod Jauh</span>
                <p className="text-slate-500 text-[11px]">Padam sebarang kod lalai di dalam editor <code className="font-mono bg-slate-100 px-1 rounded text-xs">Code.gs</code>. Klik butang penyalin di bawah untuk mendapatkan kod enjin automasi lejar Kampung Gong Badak kami, seterusnya lekatkan di Apps Script.</p>
                
                <button
                  onClick={handleCopyCodeText}
                  className="w-full mt-1.5 py-2 bg-indigo-50 border border-indigo-255 hover:bg-indigo-100 text-[#1e1b4b] text-[10px] font-black uppercase rounded transition flex items-center justify-center gap-1.5 cursor-pointer shadow-3xs"
                >
                  {copiedScript ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 animate-bounce" />
                      <span>Berjaya Disalin Ke Clipboard!</span>
                    </>
                  ) : (
                    <>
                      <FileText className="h-3.5 w-3.5" />
                      <span>Salin Kod Google Apps Script</span>
                    </>
                  )}
                </button>
              </div>

              <div className="space-y-1">
                <span className="font-bold text-slate-800 block">Langkah D: Kemaskini Deployment (Atau Deploy Baharu)</span>
                <p className="text-slate-500 text-[11px]">
                  <strong className="text-emerald-800">Jika mengemaskini Sheet sedia ada (Disyorkan untuk Vercel):</strong><br />
                  Klik <strong className="text-slate-700">Deploy</strong> &rarr; <strong className="text-slate-700">Manage deployments</strong> &rarr; klik ikon <strong className="text-slate-700">Pensel (Edit)</strong> &rarr; pada <em>Version</em> pilih <strong className="text-slate-700">New version</strong> &rarr; klik <strong className="text-slate-700">Deploy</strong>. (URL kekal sama supaya Vercel terus menerima data Tanggungan &amp; No. Telefon!)
                </p>
                <p className="text-slate-500 text-[11px] pt-1">
                  <strong className="text-slate-700">Jika pemasangan kali pertama (Sheet baru):</strong><br />
                  Klik <strong className="text-slate-700">Deploy</strong> &rarr; <strong className="text-slate-700">New deployment</strong> &rarr; pilih jenis <strong className="text-slate-700">Web app</strong> &rarr; Execute as: <strong className="text-slate-700">Me</strong> &rarr; Who has access: <strong className="text-[#be123c] font-extrabold">Anyone</strong>.
                </p>
              </div>

              <div className="space-y-1">
                <span className="font-bold text-slate-800 block">Langkah E: Pautkan Web App URL &amp; Tekan Push</span>
                <p className="text-slate-500 text-[11px]">Jika URL berubah, salin Web App URL yang dijana (berakhir dengan <code className="font-mono bg-slate-100 rounded px-1 text-[10px]">/exec</code>), tampal di ruangan URL sebelah kiri, tekan <strong>Simpan URL</strong>, kemudian tekan <strong>Muat Naik (Push) Data Tempatan ke Google Sheets</strong>.</p>
              </div>

            </div>

          </div>

        </div>

      </div>

    </div>
  );
}
