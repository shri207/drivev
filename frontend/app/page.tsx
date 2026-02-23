'use client';

import { useState, useEffect, useRef } from 'react';
import { Upload, Folder, HardDrive, Settings, File as FileIcon, Loader2 } from 'lucide-react';
import axios from 'axios';

interface FileData {
    ID: number;
    Name: string;
    Size: number;
    MimeType: string;
    Status: string;
    CreatedAt: string;
}

interface DashboardStats {
    totalSpace: number;
    usedSpace: number;
    providerCount: number;
    providers: string[];
    recentFiles: FileData[];
}

export default function Home() {
    const [stats, setStats] = useState<DashboardStats | null>(null);
    const [files, setFiles] = useState<FileData[]>([]);
    const [uploading, setUploading] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        fetchDashboard();
        fetchFiles();
    }, []);

    const fetchDashboard = async () => {
        try {
            const res = await axios.get('http://localhost:8080/api/dashboard');
            setStats(res.data);
        } catch (error) {
            console.error("Error fetching dashboard:", error);
        }
    };

    const fetchFiles = async () => {
        try {
            const res = await axios.get('http://localhost:8080/api/files');
            setFiles(res.data);
        } catch (error) {
            console.error("Error fetching files:", error);
        }
    };

    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        if (!e.target.files || e.target.files.length === 0) return;

        const file = e.target.files[0];
        const formData = new FormData();
        formData.append('file', file);

        setUploading(true);
        try {
            await axios.post('http://localhost:8080/api/upload', formData, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });
            fetchDashboard();
            fetchFiles();
        } catch (error) {
            console.error("Upload failed:", error);
            alert("Upload failed!");
        } finally {
            setUploading(false);
            if (fileInputRef.current) {
                fileInputRef.current.value = '';
            }
        }
    };

    const formatSize = (bytes: number) => {
        if (!bytes) return '0 B';
        const k = 1024;
        const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    };

    const getStatusColor = (status: string) => {
        switch (status) {
            case 'synced': return 'text-green-500 bg-green-500/10';
            case 'syncing': return 'text-yellow-500 bg-yellow-500/10';
            case 'error': return 'text-red-500 bg-red-500/10';
            default: return 'text-gray-500 bg-gray-500/10';
        }
    };

    const usedPercentage = stats ? Math.min(100, (stats.usedSpace / stats.totalSpace) * 100) : 0;

    return (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 p-6">
            <div className="md:col-span-3 space-y-6">
                <header className="flex justify-between items-center">
                    <h1 className="text-3xl font-bold bg-gradient-to-r from-blue-400 to-emerald-400 bg-clip-text text-transparent">
                        My Virtual Drive
                    </h1>
                    <div>
                        <input
                            type="file"
                            ref={fileInputRef}
                            className="hidden"
                            onChange={handleFileUpload}
                        />
                        <button
                            onClick={() => fileInputRef.current?.click()}
                            disabled={uploading}
                            className="bg-primary hover:bg-blue-600 text-white px-4 py-2 rounded-lg flex items-center gap-2 transition disabled:opacity-50"
                        >
                            {uploading ? <Loader2 className="animate-spin" size={20} /> : <Upload size={20} />}
                            <span>{uploading ? 'Uploading...' : 'Upload Files'}</span>
                        </button>
                    </div>
                </header>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="bg-surface p-6 rounded-xl border border-gray-800 bg-slate-900/50">
                        <div className="text-gray-400 mb-2">Total Storage</div>
                        <div className="text-2xl font-bold">
                            {stats ? formatSize(stats.usedSpace) : '...'} / {stats ? formatSize(stats.totalSpace) : '...'}
                        </div>
                        <div className="w-full bg-gray-700 h-2 rounded mt-2">
                            <div
                                className="bg-primary h-2 rounded transition-all duration-500"
                                style={{ width: `${usedPercentage}%` }}
                            ></div>
                        </div>
                        <div className="text-xs text-gray-500 mt-1">{usedPercentage.toFixed(1)}% Used</div>
                    </div>
                    <div className="bg-surface p-6 rounded-xl border border-gray-800 bg-slate-900/50">
                        <div className="text-gray-400 mb-2">Active Providers</div>
                        <div className="text-2xl font-bold flex items-center gap-2">
                            <HardDrive className="text-green-500" /> {stats?.providerCount || 0}
                        </div>
                        <div className="text-xs text-gray-500 mt-2">
                            {stats?.providers.join(', ') || 'None'}
                        </div>
                    </div>
                    <div className="bg-surface p-6 rounded-xl border border-gray-800 bg-slate-900/50">
                        <div className="text-gray-400 mb-2">Recent Sync</div>
                        <div className="text-lg font-medium truncate">
                            {files.length > 0 ? files[0].Name : 'None'}
                        </div>
                        <div className="text-xs text-green-400 mt-1">
                            {files.length > 0 ? 'Just now' : ''}
                        </div>
                    </div>
                </div>

                <section>
                    <h2 className="text-xl font-semibold mb-4">Files</h2>
                    <div className="bg-surface rounded-xl border border-gray-800 overflow-hidden bg-slate-900/50">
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
                                {files.length === 0 ? (
                                    <tr>
                                        <td colSpan={4} className="p-8 text-center text-gray-500">
                                            No files found. Upload some!
                                        </td>
                                    </tr>
                                ) : (
                                    files.map((file) => (
                                        <tr key={file.ID} className="hover:bg-gray-800/30 transition">
                                            <td className="p-4 flex items-center gap-3">
                                                <FileIcon className="text-blue-400" size={20} />
                                                <span className="truncate max-w-[200px]">{file.Name}</span>
                                            </td>
                                            <td className="p-4 text-gray-400">{formatSize(file.Size)}</td>
                                            <td className="p-4">
                                                <span className={`px-2 py-1 rounded text-xs ${getStatusColor(file.Status)}`}>
                                                    {file.Status}
                                                </span>
                                            </td>
                                            <td className="p-4 text-gray-400">
                                                {new Date(file.CreatedAt).toLocaleDateString()}
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </section>
            </div>

            <aside className="space-y-6">
                <div className="bg-surface p-6 rounded-xl border border-gray-800 bg-slate-900/50">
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
