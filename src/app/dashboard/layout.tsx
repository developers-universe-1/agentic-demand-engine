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
        <div className="px-6 py-3 text-sm text-amber-300 bg-amber-950/30">Intent Search, Intent Monitor and Profile Tracking process configured evidence and save local audiences. Their prefilled data is synthetic. Other dashboard pages and enrichment, notification and CRM actions are demonstrations.</div>{children}
      </main>
    </div>
  )
}
