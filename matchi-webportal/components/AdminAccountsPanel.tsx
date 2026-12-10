type AccountRow = {
  id: number;
  created_at: string;
  email: string;
  name: string;
  company_name: string;
};

export default function AdminAccountsPanel({
  stats,
  accounts,
}: {
  stats: { total: number };
  accounts: AccountRow[];
}) {
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <StatCard label="Registered accounts" value={stats.total} />
      </div>

      <div className="border border-neutral-200 rounded-lg bg-white p-4">
        {accounts.length === 0 ? (
          <p className="text-neutral-400 text-sm">No accounts registered yet.</p>
        ) : (
          <div className="flex flex-col gap-1.5">
            {accounts.map((account) => (
              <div key={account.id} className="flex items-center justify-between text-sm gap-2">
                <span className="truncate text-neutral-700">
                  {account.email}
                  {account.company_name ? ` · ${account.company_name}` : ""}
                </span>
                <span className="text-xs text-neutral-400 flex-shrink-0">
                  {new Date(account.created_at).toLocaleDateString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="border border-neutral-200 rounded-lg bg-white p-4">
      <div className="text-xs text-neutral-400 mb-1">{label}</div>
      <div className="text-2xl font-semibold">{value}</div>
    </div>
  );
}
