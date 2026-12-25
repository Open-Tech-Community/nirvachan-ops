import React, { useState, useMemo } from 'react';
import { AlertTriangle, Download, CheckCircle2, XCircle, Search } from 'lucide-react';
import { useCampaign } from '../context/CampaignContext';
import { formatNPR } from '../utils/bsDate';
import { apiRequest } from '../api/client';

const CATEGORIES = [
  'Publicity & Print',
  'Rally & Sound System',
  'Office & Volunteer Meals',
  'Transport (Materials Only)',
  'Supporter Donation',
  'Candidate Self-Contribution',
];

export default function FinanceScreen() {
  const { state, t, isDemoMode, metrics, addTransaction, addPaidAd, logAudit, notify } = useCampaign();
  const lang = state.lang;
  const ft = t.finance;

  const [txType, setTxType] = useState('expense');
  const [txCategory, setTxCategory] = useState(CATEGORIES[0]);
  const [txParty, setTxParty] = useState('');
  const [txMethod, setTxMethod] = useState('bank');
  const [txAmount, setTxAmount] = useState('');
  const [txPost, setTxPost] = useState('Mayor');
  const [txReceiptId, setTxReceiptId] = useState('');
  const [txHasReceipt, setTxHasReceipt] = useState(true);

  const [adPlatform, setAdPlatform] = useState('Facebook / Meta');
  const [adTitle, setAdTitle] = useState('');
  const [adPost, setAdPost] = useState('Mayor');
  const [adCost, setAdCost] = useState('');

  const [ledgerTypeFilter, setLedgerTypeFilter] = useState('ALL');
  const [ledgerPostFilter, setLedgerPostFilter] = useState('ALL');
  const [ledgerMethodFilter, setLedgerMethodFilter] = useState('ALL');
  const [ledgerReceiptFilter, setLedgerReceiptFilter] = useState('ALL');
  const [ledgerQuery, setLedgerQuery] = useState('');

  const filteredTransactions = useMemo(() => {
    return state.transactions.filter((tx) => {
      if (ledgerTypeFilter !== 'ALL' && tx.type !== ledgerTypeFilter) return false;
      if (ledgerPostFilter !== 'ALL' && tx.candidatePost !== ledgerPostFilter) return false;
      if (ledgerMethodFilter !== 'ALL' && tx.method !== ledgerMethodFilter) return false;
      if (ledgerReceiptFilter === 'missing' && tx.hasReceipt) return false;
      if (ledgerReceiptFilter === 'has' && !tx.hasReceipt) return false;
      if (ledgerQuery.trim()) {
        const q = ledgerQuery.trim().toLowerCase();
        if (
          !tx.party.toLowerCase().includes(q) &&
          !tx.category.toLowerCase().includes(q) &&
          !(tx.receiptId || '').toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [
    state.transactions,
    ledgerTypeFilter,
    ledgerPostFilter,
    ledgerMethodFilter,
    ledgerReceiptFilter,
    ledgerQuery,
  ]);

  const handleAddTx = (e) => {
    e.preventDefault();
    if (!txParty.trim() || !txAmount) return;
    addTransaction({
      type: txType,
      category: txCategory,
      party: txParty.trim(),
      method: txMethod,
      amount: Number(txAmount),
      candidatePost: txPost,
      receiptId: txHasReceipt ? txReceiptId.trim() || `RCP-${Math.floor(1000 + Math.random() * 8999)}` : '',
      hasReceipt: txHasReceipt,
    });
    setTxParty('');
    setTxAmount('');
    setTxReceiptId('');
  };

  const handleAddAd = (e) => {
    e.preventDefault();
    if (!adTitle.trim() || !adCost) return;
    addPaidAd({
      platform: adPlatform,
      title: adTitle.trim(),
      candidatePost: adPost,
      cost: Number(adCost),
      disclosed: true,
    });
    setAdTitle('');
    setAdCost('');
  };

  const handleExportCsv = async () => {
    if (!isDemoMode) {
      try {
        const res = await apiRequest('/finance/export.csv', { rawResponse: true });
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `campaign_finance_${state.config.campaignId}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        notify('Campaign expense CSV exported and logged.', 'success');
      } catch (err) {
        notify(err.detail || 'CSV export failed.', 'error');
      }
      return;
    }

    const rows = [
      ['ID', 'Source', 'Type', 'Post', 'Category/Platform', 'Party/Description', 'Method', 'Amount_NPR', 'Receipt_ID', 'Date'],
      ...state.transactions.map((tx) => [
        tx.id, 'Ledger', tx.type, tx.candidatePost, tx.category, tx.party, tx.method, tx.amount, tx.hasReceipt ? tx.receiptId : 'MISSING', tx.date,
      ]),
      ...state.ads.map((ad) => [
        ad.id, 'PaidOnlineAd', 'expense', ad.candidatePost, ad.platform, ad.title, 'bank', ad.cost, 'AD-DISCLOSED', ad.date,
      ]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kirtipur_campaign_finance_${state.config.campaignId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    logAudit('EXPORT_FINANCE_CSV', `Exported ${state.transactions.length} transactions + ${state.ads.length} paid ads`);
    notify('Campaign expense CSV exported and logged.', 'success');
  };

  const posts = [
    { name: 'Mayor', spent: metrics.spendByPost.Mayor, limit: state.config.mayorLimit, pct: metrics.mayorLimitPct },
    { name: 'Deputy Mayor', spent: metrics.spendByPost['Deputy Mayor'], limit: state.config.mayorLimit, pct: metrics.deputyLimitPct },
    { name: 'Ward Chair', spent: metrics.spendByPost['Ward Chair'], limit: state.config.wardLimit, pct: metrics.wardLimitPct },
  ];

  return (
    <div className="space-y-6">
      <div className="bg-white border border-[#e5e3dc] rounded-lg grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#eceae3]">
        {posts.map((p) => {
          const isOver80 = p.pct >= 80;
          return (
            <div key={p.name} className="p-4">
              <div className="flex items-center justify-between text-xs text-[#666b70]">
                <span>{p.name} {ft.spendingSuffix}</span>
                <span className={`font-mono font-semibold ${isOver80 ? 'text-[#9e1b24]' : 'text-[#155739]'}`}>
                  {p.pct}% {isOver80 && '· ≥80%'}
                </span>
              </div>
              <p className="text-xl font-semibold font-mono text-[#111315] mt-1">{formatNPR(p.spent, lang)}</p>
              <p className="text-[11px] text-[#666b70] mt-1">
                {ft.ceiling}: {formatNPR(p.limit, lang)} · {t.common.left}: {formatNPR(Math.max(0, p.limit - p.spent), lang)}
              </p>
            </div>
          );
        })}
      </div>

      {metrics.cashAlerts.length > 0 && (
        <div className="bg-[#fdf2f2] border border-[#f2c4c4] rounded-lg p-3.5 flex items-center gap-2.5 text-xs text-[#82141c]">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            <strong>{ft.codeAlertPrefix}</strong> {metrics.cashAlerts.length} {ft.codeAlertBody}
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form onSubmit={handleAddTx} className="lg:col-span-6 bg-white border border-[#e5e3dc] rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-[#eceae3] pb-2.5">
            <h2 className="text-sm font-semibold text-[#111315]">{ft.addEntryTitle}</h2>
            <span className="text-[11px] text-[#666b70]">{ft.missingReceipts}: {metrics.missingReceipts}</span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <select value={txType} onChange={(e) => setTxType(e.target.value)} className="px-2.5 py-2 text-xs border border-[#d4d2c9] rounded bg-white font-semibold">
              <option value="expense">{ft.expense}</option>
              <option value="income">{ft.income}</option>
            </select>
            <select value={txPost} onChange={(e) => setTxPost(e.target.value)} className="px-2.5 py-2 text-xs border border-[#d4d2c9] rounded bg-white">
              <option value="Mayor">Mayor</option>
              <option value="Deputy Mayor">Deputy Mayor</option>
              <option value="Ward Chair">Ward Chair</option>
            </select>
            <select value={txMethod} onChange={(e) => setTxMethod(e.target.value)} className="px-2.5 py-2 text-xs border border-[#d4d2c9] rounded bg-white">
              <option value="bank">{ft.bank}</option>
              <option value="cash">{ft.cash}</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <select value={txCategory} onChange={(e) => setTxCategory(e.target.value)} className="px-2.5 py-2 text-xs border border-[#d4d2c9] rounded bg-white">
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <input type="number" required min="1" placeholder={ft.amountPh} value={txAmount} onChange={(e) => setTxAmount(e.target.value)} className="px-3 py-2 text-xs border border-[#d4d2c9] rounded font-mono" />
          </div>

          <input type="text" required placeholder={ft.partyPh} value={txParty} onChange={(e) => setTxParty(e.target.value)} className="w-full px-3 py-2 text-xs border border-[#d4d2c9] rounded" />

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
              <input type="checkbox" checked={txHasReceipt} onChange={(e) => setTxHasReceipt(e.target.checked)} className="rounded border-[#d4d2c9]" />
              {ft.receiptOnFile}
            </label>
            {txHasReceipt && (
              <input type="text" placeholder={ft.receiptPh} value={txReceiptId} onChange={(e) => setTxReceiptId(e.target.value)} className="px-2.5 py-1.5 text-xs border border-[#d4d2c9] rounded font-mono" />
            )}
            <button type="submit" className="px-4 py-2 rounded bg-[#19232f] text-white text-xs font-semibold cursor-pointer">
              {ft.saveEntry}
            </button>
          </div>
        </form>

        <form onSubmit={handleAddAd} className="lg:col-span-6 bg-white border border-[#e5e3dc] rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-[#eceae3] pb-2.5">
            <h2 className="text-sm font-semibold text-[#111315]">{ft.adsTitle}</h2>
            <span className="text-xs font-mono font-semibold text-[#111315]">{formatNPR(metrics.totalAdsSpend, lang)}</span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <select value={adPlatform} onChange={(e) => setAdPlatform(e.target.value)} className="px-2.5 py-2 text-xs border border-[#d4d2c9] rounded bg-white">
              <option>Facebook / Meta</option>
              <option>TikTok Nepal</option>
              <option>YouTube</option>
              <option>Local News Portal</option>
            </select>
            <select value={adPost} onChange={(e) => setAdPost(e.target.value)} className="px-2.5 py-2 text-xs border border-[#d4d2c9] rounded bg-white">
              <option value="Mayor">Mayor</option>
              <option value="Deputy Mayor">Deputy Mayor</option>
              <option value="Ward Chair">Ward Chair</option>
            </select>
            <input type="number" required min="1" placeholder={ft.adCostPh} value={adCost} onChange={(e) => setAdCost(e.target.value)} className="px-3 py-2 text-xs border border-[#d4d2c9] rounded font-mono" />
          </div>

          <input type="text" required placeholder={ft.adDescPh} value={adTitle} onChange={(e) => setAdTitle(e.target.value)} className="w-full px-3 py-2 text-xs border border-[#d4d2c9] rounded" />

          <div className="flex justify-end">
            <button type="submit" className="px-4 py-2 rounded bg-[#19232f] text-white text-xs font-semibold cursor-pointer">
              {ft.logAdBtn}
            </button>
          </div>

          <div className="pt-2 border-t border-[#eceae3] space-y-1.5 max-h-24 overflow-y-auto">
            {state.ads.map((ad) => (
              <div key={ad.id} className="flex items-center justify-between text-xs py-1">
                <span className="truncate pr-2"><strong>{ad.platform}:</strong> {ad.title}</span>
                <span className="font-mono font-semibold shrink-0">{formatNPR(ad.cost, lang)}</span>
              </div>
            ))}
          </div>
        </form>
      </div>

      <div className="bg-white border border-[#e5e3dc] rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-[#eceae3] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#111315]">
              {ft.ledgerTitle} ({filteredTransactions.length}/{state.transactions.length} · {ft.inLabel}: {formatNPR(metrics.totalIncome, lang)} · {ft.outLabel}: {formatNPR(metrics.totalExpense, lang)})
            </h3>
            <button type="button" onClick={handleExportCsv} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#19232f] text-white text-xs font-semibold cursor-pointer">
              <Download className="w-3.5 h-3.5" /> {ft.exportCsv}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#767b80] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={ledgerQuery}
                onChange={(e) => setLedgerQuery(e.target.value)}
                placeholder={t.filters.searchLedgerPh}
                className="pl-7 pr-2.5 py-1 border border-[#d4d2c9] rounded bg-[#faf9f5] focus:bg-white w-52"
              />
            </div>
            <select aria-label={ft.type} value={ledgerTypeFilter} onChange={(e) => setLedgerTypeFilter(e.target.value)} className="px-2 py-1 border border-[#d4d2c9] rounded bg-white">
              <option value="ALL">{t.filters.allTypes}</option>
              <option value="expense">{ft.expense}</option>
              <option value="income">{ft.income}</option>
            </select>
            <select aria-label={ft.post} value={ledgerPostFilter} onChange={(e) => setLedgerPostFilter(e.target.value)} className="px-2 py-1 border border-[#d4d2c9] rounded bg-white">
              <option value="ALL">{t.reports.allPosts}</option>
              <option value="Mayor">Mayor</option>
              <option value="Deputy Mayor">Deputy Mayor</option>
              <option value="Ward Chair">Ward Chair</option>
            </select>
            <select aria-label={ft.method} value={ledgerMethodFilter} onChange={(e) => setLedgerMethodFilter(e.target.value)} className="px-2 py-1 border border-[#d4d2c9] rounded bg-white">
              <option value="ALL">{t.filters.allMethods}</option>
              <option value="bank">{ft.bank}</option>
              <option value="cash">{ft.cash}</option>
            </select>
            <select aria-label={ft.receipt} value={ledgerReceiptFilter} onChange={(e) => setLedgerReceiptFilter(e.target.value)} className="px-2 py-1 border border-[#d4d2c9] rounded bg-white">
              <option value="ALL">{t.filters.allReceipts}</option>
              <option value="missing">{t.filters.missingReceiptOnly}</option>
              <option value="has">{t.filters.verifiedReceiptOnly}</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#faf9f5] text-[#666b70] border-b border-[#e5e3dc]">
              <tr>
                <th className="px-4 py-2 font-medium">{t.common.date}</th>
                <th className="px-4 py-2 font-medium">{ft.type}</th>
                <th className="px-4 py-2 font-medium">{ft.post}</th>
                <th className="px-4 py-2 font-medium">{ft.categoryParty}</th>
                <th className="px-4 py-2 font-medium">{ft.method}</th>
                <th className="px-4 py-2 font-medium">{ft.receipt}</th>
                <th className="px-4 py-2 font-medium text-right">{ft.amount}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eceae3]">
              {filteredTransactions.map((tx) => {
                const isCashViolation = tx.type === 'income' && tx.method === 'cash' && tx.amount > 25000;
                return (
                  <tr key={tx.id} className={isCashViolation ? 'bg-[#fdf6f6]' : 'hover:bg-[#faf9f5]'}>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-[#666b70]">{tx.date}</td>
                    <td className="px-4 py-2.5 capitalize">{tx.type === 'income' ? ft.income : ft.expense}</td>
                    <td className="px-4 py-2.5 text-[#2d3136]">{tx.candidatePost}</td>
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-[#111315]">{tx.category}</div>
                      <div className="text-[11px] text-[#666b70]">{tx.party}</div>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] uppercase">{tx.method === 'bank' ? ft.bank : ft.cash}</td>
                    <td className="px-4 py-2.5">
                      {tx.hasReceipt ? (
                        <span className="inline-flex items-center gap-1 text-[#155739] font-mono text-[11px]">
                          <CheckCircle2 className="w-3.5 h-3.5" /> {tx.receiptId}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[#9e1b24] font-semibold text-[11px]">
                          <XCircle className="w-3.5 h-3.5" /> {ft.missing}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold text-[#111315]">{formatNPR(tx.amount, lang)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
