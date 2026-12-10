type AccountRow = {
  id: number;
  created_at: string;
  email: string;
  name: string;
  company_name: string;
  email_verified: boolean;
};

export default function AdminAccountsPanel({
  stats,
  accounts,
}: {
  stats: { total: number; verified: number };
  accounts: AccountRow[];
}) {
  const unverified = stats.total - stats.verified;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid sm:grid-cols-3 gap-4">
        <StatCard label="Registered accounts" value={stats.total} />
        <StatCard label="Verified" value={stats.verified} />
        <StatCard label="Unverified" value={unverified} />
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
                <span
                  className={`text-xs px-2 py-0.5 rounded-full flex-shrink-0 ${
                    account.email_verified
                      ? "bg-green-100 text-green-700"
                      : "bg-amber-100 text-amber-700"
                  }`}
                >
                  {account.email_verified ? "verified" : "unverified"}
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
