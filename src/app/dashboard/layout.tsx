import Sidebar from '@/components/Sidebar'

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <main className="flex-1 p-8 overflow-auto">
        <div className="px-6 py-3 text-sm text-amber-300 bg-amber-950/30">Intent Search and Intent Monitors process configured evidence and save local audiences. Other dashboard pages use synthetic data; monitoring, enrichment, notifications and CRM actions are simulated.</div>{children}
      </main>
    </div>
  )
}
