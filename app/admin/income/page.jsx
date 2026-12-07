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
