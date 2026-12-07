'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';

const ADMIN_EMAILS = ['stephanieshelbig@gmail.com'];
const money = (cents) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(cents || 0) / 100);
const currentMonth = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Phoenix', year: 'numeric', month: '2-digit' }).format(new Date()).replace(/^(\d{4})-(\d{2})$/, '$1-$2');
const columns = [
  ['order_count', 'Orders', (v) => Number(v || 0).toLocaleString()],
  ['subtotal_cents', 'Subtotal', money],
  ['tax_cents', 'Tax', money],
  ['shipping_cents', 'Shipping', money],
  ['total_cents', 'Total Income', money],
  ['expense_cents', 'Expenses', money],
];

function weeksForMonth(month, weeklyRows) {
  if (!/^\d{4}-\d{2}$/.test(month)) return [];
  const [year, monthNumber] = month.split('-').map(Number);
  if (monthNumber < 1 || monthNumber > 12) return [];
  const days = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const count = Math.ceil(days / 7);
  const byWeek = new Map(weeklyRows.filter((row) => row.month === month).map((row) => [Number(row.week_number), row]));
  const shortMonth = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(year, monthNumber - 1, 1)));

  return Array.from({ length: count }, (_, index) => {
    const weekNumber = index + 1;
    const start = index * 7 + 1;
    const end = Math.min(start + 6, days);
    const row = byWeek.get(weekNumber) || {};
    return {
      ...Object.fromEntries(columns.map(([key]) => [key, Number(row[key] || 0)])),
      month,
      week_number: weekNumber,
      label: `Week ${weekNumber}`,
      range: `${shortMonth} ${start}–${end}`,
    };
  });
}

export default function AdminIncomePage() {
  const [auth, setAuth] = useState('checking');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [rows, setRows] = useState([]);
  const [weeklyRows, setWeeklyRows] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [view, setView] = useState('monthly');
  const [month, setMonth] = useState(currentMonth);
  const [year, setYear] = useState(currentMonth().slice(0, 4));

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError || !user || !ADMIN_EMAILS.includes((user.email || '').toLowerCase())) {
          if (active) { setAuth('denied'); setLoading(false); }
          return;
        }
        if (active) setAuth('allowed');
        const [monthlyResult, weeklyResult, expenseResult] = await Promise.all([
          supabase.rpc('admin_monthly_income'),
          supabase.rpc('admin_weekly_income'),
          supabase.from('admin_income_expenses').select('month, week_number, expense_cents'),
        ]);
        if (monthlyResult.error) throw monthlyResult.error;
        if (weeklyResult.error) throw weeklyResult.error;
        if (expenseResult.error) throw expenseResult.error;
        if (active) {
          setRows(monthlyResult.data || []);
          setWeeklyRows(weeklyResult.data || []);
          setExpenses(expenseResult.data || []);
        }
      } catch (e) {
        if (active) setError(e.message || 'Unable to load income.');
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => { active = false; };
  }, []);

  const displayed = useMemo(() => {
    if (view === 'monthly') return weeksForMonth(month, weeklyRows).map(r => ({
      ...r, expense_cents: Number(expenses.find(e => e.month === r.month && Number(e.week_number) === r.week_number)?.expense_cents || 0),
    }));
    const months = new Map(rows.filter(r => r.month.startsWith(`${year}-`)).map(r => [r.month, { ...r, expense_cents: 0 }]));
    for (const e of expenses.filter(e => e.month.startsWith(`${year}-`))) {
      const r = months.get(e.month) || { month: e.month, expense_cents: 0 };
      r.expense_cents += Number(e.expense_cents || 0);
      months.set(e.month, r);
    }
    return [...months.values()].sort((a, b) => a.month.localeCompare(b.month));
  }, [rows, weeklyRows, expenses, view, month, year]);

  async function saveExpense(r) {
    const key = `${r.month}-${r.week_number}`;
    const value = (drafts[key] ?? (r.expense_cents / 100).toFixed(2)).trim();
    if (!/^\d+(\.\d{1,2})?$/.test(value) || Number(value) > 999999999) {
      setSaveMessage('Enter a nonnegative dollar amount with up to two decimal places.');
      return;
    }
    const entry = { month: r.month, week_number: r.week_number, expense_cents: Math.round(Number(value) * 100) };
    setSaving(true);
    setSaveMessage('');
    try {
      const { error } = await supabase.from('admin_income_expenses').upsert(entry, { onConflict: 'month,week_number' });
      if (error) throw error;
      setExpenses(prev => [...prev.filter(e => !(e.month === entry.month && Number(e.week_number) === entry.week_number)), entry]);
      setDrafts(prev => { const next = { ...prev }; delete next[key]; return next; });
      setSaveMessage(`Expenses saved for ${r.month}, week ${r.week_number}.`);
    } catch (e) {
      setSaveMessage(`Unable to save expenses: ${e.message}`);
    } finally { setSaving(false); }
  }

  const totals = useMemo(() => Object.fromEntries(columns.map(([key]) => [
    key,
    displayed.reduce((sum, r) => sum + Number(r[key] || 0), 0),
  ])), [displayed]);

  const hasOrders = displayed.some((r) => Number(r.order_count || 0) > 0);

  function exportCsv() {
    const headers = [view === 'monthly' ? 'Week' : 'Month', ...(view === 'monthly' ? ['Date Range'] : []), ...columns.map(([, label]) => label)];
    const lines = [
      headers,
      ...displayed.map((r) => [
        view === 'monthly' ? r.label : r.month,
        ...(view === 'monthly' ? [r.range] : []),
        ...columns.map(([key]) => key === 'order_count' ? Number(r[key] || 0) : (Number(r[key] || 0) / 100).toFixed(2)),
      ]),
      ...(displayed.length ? [[
        view === 'monthly' ? 'Month total' : 'Year total',
        ...(view === 'monthly' ? [''] : []),
        ...columns.map(([key]) => key === 'order_count' ? totals[key] : (totals[key] / 100).toFixed(2)),
      ]] : []),
    ];
    const csv = lines.map((line) => line.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `fragrantique-income-${view === 'monthly' ? month : year}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  if (auth === 'checking') return <main className="min-h-screen bg-[#fcf8f6] p-10 text-[#5f463d]">Checking authorization…</main>;
  if (auth === 'denied') return <main className="min-h-screen bg-[#fcf8f6] p-10 text-[#5f463d]">Access denied. <Link className="underline" href="/">Return home</Link></main>;

  return (
    <main className="min-h-screen bg-[#fcf8f6] px-4 py-10 text-[#5f463d] sm:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="rounded-[28px] border border-[#eadfd9] bg-white p-7 shadow-sm">
          <Link href="/admin" className="text-sm text-[#9a7b6f] hover:underline">← Admin Dashboard</Link>
          <p className="mt-5 text-xs uppercase tracking-[0.28em] text-[#b38b7d]">Fragrantique · Private Administration</p>
          <h1 className="mt-2 font-serif text-4xl">Income Dashboard</h1>
          <p className="mt-3 text-sm text-[#8c6f64]">Paid orders · USD · Months and weeks use Arizona time</p>
        </header>

        <section className="rounded-[28px] border border-[#eadfd9] bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-end gap-4">
            <label className="flex flex-col gap-2 text-sm">Report view
              <select value={view} onChange={(e) => setView(e.target.value)} className="rounded-xl border border-[#eadfd9] bg-[#fdf9f7] p-3">
                <option value="monthly">Single month</option><option value="yearly">Full year</option>
              </select>
            </label>
            {view === 'monthly' ? (
              <label className="flex flex-col gap-2 text-sm">Choose month
                <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="rounded-xl border border-[#eadfd9] bg-[#fdf9f7] p-3" />
              </label>
            ) : (
              <label className="flex flex-col gap-2 text-sm">Year
                <input type="number" min="2020" max="2100" value={year} onChange={(e) => setYear(e.target.value)} className="w-32 rounded-xl border border-[#eadfd9] bg-[#fdf9f7] p-3" />
              </label>
            )}
            <button onClick={exportCsv} disabled={loading || !!error || !displayed.length} className="rounded-xl bg-[#5f463d] px-5 py-3 text-sm text-white disabled:opacity-40">Export CSV</button>
          </div>
        </section>

        {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{error}. Confirm the income SQL functions and admin_income_expenses table are installed in Supabase.</p>}
        {loading ? <p>Loading income…</p> : !error && <>
          <section className="grid grid-cols-2 gap-3 md:grid-cols-3">
            {columns.map(([key, label, format]) => (
              <div key={key} className="rounded-2xl border border-[#eadfd9] bg-white p-5 shadow-sm">
                <p className="text-sm text-[#8c6f64]">{label}</p>
                <p className="mt-2 break-words font-serif text-2xl sm:text-3xl">{format(totals[key])}</p>
              </div>
            ))}
          </section>
          <section className="overflow-hidden rounded-[28px] border border-[#eadfd9] bg-white p-6 shadow-sm">
            <h2 className="mb-2 font-serif text-2xl">{view === 'monthly' ? 'Weekly Breakdown' : 'Monthly History'}</h2>
            {view === 'monthly' && <p className="mb-4 text-sm text-[#8c6f64]">Weeks run from the 1st–7th, 8th–14th, 15th–21st, 22nd–28th, and 29th–end of the selected month.</p>}
            <p className="mb-3 text-sm text-[#8c6f64]">{view === 'monthly' ? 'Enter weekly expenses in dollars and click Save.' : 'To edit expenses, select Single month.'}</p>
            {saveMessage && <p role="status" className="mb-3 text-sm">{saveMessage}</p>}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead><tr className="border-b border-[#eadfd9] bg-[#fdf9f7]"><th className="p-3">{view === 'monthly' ? 'Week' : 'Month'}</th>{columns.map(([, label]) => <th key={label} className="p-3 text-right">{label}</th>)}</tr></thead>
                <tbody>
                  {displayed.map((r) => <tr key={view === 'monthly' ? r.week_number : r.month} className="border-b border-[#f2e8e3]"><td className="p-3 whitespace-nowrap">{view === 'monthly' ? <><span className="font-medium">{r.label}</span><span className="block text-xs text-[#8c6f64]">{r.range}</span></> : r.month}</td>{columns.map(([key,, format]) => <td key={key} className="p-3 text-right tabular-nums">{key === 'expense_cents' && view === 'monthly' ? <div className="flex items-center justify-end gap-2"><span>$</span><input aria-label={`Expenses for ${r.month} week ${r.week_number}`} type="text" inputMode="decimal" disabled={saving} value={drafts[`${r.month}-${r.week_number}`] ?? (r.expense_cents / 100).toFixed(2)} onChange={e => setDrafts(prev => ({ ...prev, [`${r.month}-${r.week_number}`]: e.target.value }))} className="w-28 rounded-lg border border-[#eadfd9] p-2 text-right" /><button disabled={saving} onClick={() => saveExpense(r)} className="rounded-lg bg-[#5f463d] px-3 py-2 text-white disabled:opacity-40">Save</button></div> : format(r[key])}</td>)}</tr>)}
                  {!hasOrders && <tr><td colSpan={7} className="p-6 text-center text-[#8c6f64]">No paid orders found for this period. Expenses can still be recorded in Single month view.</td></tr>}
                </tbody>
                {displayed.length > 0 && <tfoot><tr className="bg-[#f8eef1] font-semibold"><td className="p-3">{view === 'monthly' ? 'Month total' : 'Year total'}</td>{columns.map(([key,, format]) => <td key={key} className="p-3 text-right tabular-nums">{format(totals[key])}</td>)}</tr></tfoot>}
              </table>
            </div>
          </section>
          <p className="text-xs text-[#8c6f64]">Total income is the amount charged to customers, including tax and shipping. Expenses are manually entered weekly totals, including any shipping-label costs you wish to record. Refunds are not deducted unless the order status or total is updated in your database.</p>
        </>}
      </div>
    </main>
  );
}
