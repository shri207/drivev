import './globals.css'
import type { Metadata } from 'next'

export const metadata: Metadata = {
    title: 'Project Chimera',
    description: 'Unified Cloud Storage',
}

export default function RootLayout({
    children,
}: {
    children: React.ReactNode
}) {
    return (
        <html lang="en">
            <body className="bg-background text-white min-h-screen">
                <nav className="border-b border-surface p-4 flex justify-between items-center bg-surface/50 backdrop-blur">
                    <div className="font-bold text-xl text-primary">Chimera Storage</div>
                    <div className="space-x-4">
                        <button className="text-gray-400 hover:text-white transition">Dashboard</button>
                        <button className="text-gray-400 hover:text-white transition">Settings</button>
                        <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center text-sm font-bold">U</div>
                    </div>
                </nav>
                <main className="p-8">
                    {children}
                </main>
            </body>
        </html>
    )
}
