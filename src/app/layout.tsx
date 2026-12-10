import type { Metadata } from 'next'
import './globals.css'
import { Toaster } from 'sonner'

export const metadata: Metadata = {
  title: 'Community Demand Engine',
  description: 'Free MIT Intent Search and GTM tools: evidence-backed buyer research, local saved audiences, MCP, REST, JSON CLI and an OpenClaw skill.',
  openGraph: {
    title: 'Community Demand Engine',
    description: 'Free MIT Intent Search and GTM tools: evidence-backed buyer research, local saved audiences, MCP, REST, JSON CLI and an OpenClaw skill.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Community Demand Engine',
    description: 'Free MIT Intent Search and GTM tools: evidence-backed buyer research, local saved audiences, MCP, REST, JSON CLI and an OpenClaw skill.',
  },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body className="bg-zinc-950 text-zinc-100 min-h-screen">
        {children}
        <Toaster
          position="top-center"
          toastOptions={{
            style: {
              background: '#18181b',
              color: '#e4e4e7',
              border: '1px solid #27272a',
            },
          }}
        />
      </body>
    </html>
  )
}
