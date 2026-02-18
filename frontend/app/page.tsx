'use client';

import { Upload, Folder, HardDrive, Settings } from 'lucide-react';

export default function Home() {
    return (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
            <div className="md:col-span-3 space-y-6">
                <header className="flex justify-between items-center">
                    <h1 className="text-3xl font-bold bg-gradient-to-r from-blue-400 to-emerald-400 bg-clip-text text-transparent">
                        My Virtual Drive
                    </h1>
                    <button className="bg-primary hover:bg-blue-600 text-white px-4 py-2 rounded-lg flex items-center gap-2 transition">
                        <Upload size={20} />
                        <span>Upload Files</span>
                    </button>
                </header>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="bg-surface p-6 rounded-xl border border-gray-800">
                        <div className="text-gray-400 mb-2">Total Storage</div>
                        <div className="text-2xl font-bold">128.5 GB</div>
                        <div className="w-full bg-gray-700 h-2 rounded mt-2">
                            <div className="bg-primary h-2 rounded w-3/4"></div>
                        </div>
                        <div className="text-xs text-gray-500 mt-1">75% Used</div>
                    </div>
                    <div className="bg-surface p-6 rounded-xl border border-gray-800">
                        <div className="text-gray-400 mb-2">Active Providers</div>
                        <div className="text-2xl font-bold flex items-center gap-2">
                            <HardDrive className="text-green-500" /> 3
                        </div>
                        <div className="text-xs text-gray-500 mt-2">Google, OneDrive, Dropbox</div>
                    </div>
                    <div className="bg-surface p-6 rounded-xl border border-gray-800">
                        <div className="text-gray-400 mb-2">Recent Sync</div>
                        <div className="text-lg font-medium">project_v2.zip</div>
                        <div className="text-xs text-green-400 mt-1">Just now</div>
                    </div>
                </div>

                <section>
                    <h2 className="text-xl font-semibold mb-4">Recent Files</h2>
                    <div className="bg-surface rounded-xl border border-gray-800 overflow-hidden">
                        <table className="w-full text-left">
                            <thead className="bg-gray-800/50">
                                <tr>
                                    <th className="p-4 text-sm font-medium text-gray-400">Name</th>
                                    <th className="p-4 text-sm font-medium text-gray-400">Size</th>
                                    <th className="p-4 text-sm font-medium text-gray-400">Status</th>
                                    <th className="p-4 text-sm font-medium text-gray-400">Last Modified</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-800">
                                <tr className="hover:bg-gray-800/30 transition">
                                    <td className="p-4 flex items-center gap-3">
                                        <Folder className="text-yellow-500" size={20} />
                                        <span>Documents</span>
                                    </td>
                                    <td className="p-4 text-gray-400">--</td>
                                    <td className="p-4"><span className="bg-green-500/10 text-green-500 px-2 py-1 rounded text-xs">Synced</span></td>
                                    <td className="p-4 text-gray-400">Today</td>
                                </tr>
                                <tr className="hover:bg-gray-800/30 transition">
                                    <td className="p-4 flex items-center gap-3">
                                        <div className="w-5 h-5 bg-blue-500/20 text-blue-500 rounded flex items-center justify-center text-xs font-bold">PDF</div>
                                        <span>Budget_2025.pdf</span>
                                    </td>
                                    <td className="p-4 text-gray-400">2.4 MB</td>
                                    <td className="p-4"><span className="bg-green-500/10 text-green-500 px-2 py-1 rounded text-xs">Synced</span></td>
                                    <td className="p-4 text-gray-400">Yesterday</td>
                                </tr>
                                <tr className="hover:bg-gray-800/30 transition">
                                    <td className="p-4 flex items-center gap-3">
                                        <div className="w-5 h-5 bg-red-500/20 text-red-500 rounded flex items-center justify-center text-xs font-bold">MOV</div>
                                        <span>Vacation.mov</span>
                                    </td>
                                    <td className="p-4 text-gray-400">1.2 GB</td>
                                    <td className="p-4"><span className="bg-yellow-500/10 text-yellow-500 px-2 py-1 rounded text-xs">Syncing (45%)</span></td>
                                    <td className="p-4 text-gray-400">2 mins ago</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </section>
            </div>

            <aside className="space-y-6">
                <div className="bg-surface p-6 rounded-xl border border-gray-800">
                    <h3 className="font-semibold mb-4 flex items-center gap-2">
                        <Settings size={18} /> Quick Settings
                    </h3>
                    <div className="space-y-4">
                        <div className="flex justify-between items-center">
                            <span className="text-sm text-gray-400">Encryption</span>
                            <div className="w-10 h-5 bg-green-500/20 rounded-full relative cursor-pointer">
                                <div className="w-5 h-5 bg-green-500 rounded-full absolute right-0"></div>
                            </div>
                        </div>
                        <div className="flex justify-between items-center">
                            <span className="text-sm text-gray-400">Chunks</span>
                            <span className="text-sm font-mono bg-gray-800 px-2 rounded">4MB</span>
                        </div>
                    </div>
                </div>
            </aside>
        </div>
    )
}
