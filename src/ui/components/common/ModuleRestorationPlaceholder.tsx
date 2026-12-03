import React from 'react';
import { Sparkles, ArrowRight, Database, FolderSync } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

interface ModuleRestorationPlaceholderProps {
  title: string;
  category?: string;
  servicePath?: string;
  targetFilePath?: string;
}

export const ModuleRestorationPlaceholder: React.FC<ModuleRestorationPlaceholderProps> = ({
  title,
  category = "Ecosystem Module",
  servicePath,
  targetFilePath
}) => {
  const navigate = useNavigate();

  return (
    <div className="w-full max-w-4xl mx-auto py-8 px-4 animate-in fade-in duration-300">
      <div className="bg-white border border-gray-100 rounded-[2.5rem] p-8 md:p-12 shadow-sm relative overflow-hidden">
        {/* Background Decorative Blur */}
        <div className="absolute top-0 right-0 w-64 h-64 bg-[#004A74]/5 rounded-full -translate-y-16 translate-x-16 pointer-events-none" />

        <div className="relative z-10 space-y-6">
          <div className="flex items-center gap-2">
            <span className="px-3.5 py-1 rounded-full bg-[#FED400]/20 text-[#004A74] text-[9px] font-black uppercase tracking-widest flex items-center gap-1.5">
              <Sparkles size={12} className="text-[#004A74]" /> {category}
            </span>
          </div>

          <div className="space-y-2">
            <h2 className="text-3xl md:text-4xl font-black text-[#004A74] uppercase tracking-tight">
              {title}
            </h2>
            <p className="text-xs md:text-sm text-gray-500 font-medium leading-relaxed max-w-2xl">
              Modul ini siap dipulihkan dari backup GitHub Anda. Seluruh logika data dan service backend sudah terhubung dan menunggu file tampilan antarmuka (.tsx) dimasukkan.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
            <div className="p-4 bg-gray-50 rounded-2xl border border-gray-100 flex items-start gap-3">
              <Database size={18} className="text-[#004A74] shrink-0 mt-0.5" />
              <div>
                <span className="text-[9px] font-black uppercase tracking-wider text-gray-400">Backend Service</span>
                <p className="text-xs font-bold text-[#004A74] mt-0.5">{servicePath || 'Active & Linked'}</p>
              </div>
            </div>

            <div className="p-4 bg-gray-50 rounded-2xl border border-gray-100 flex items-start gap-3">
              <FolderSync size={18} className="text-[#FED400] shrink-0 mt-0.5 fill-[#FED400]/20" />
              <div>
                <span className="text-[9px] font-black uppercase tracking-wider text-gray-400">Target File Path</span>
                <p className="text-xs font-bold text-gray-700 mt-0.5 truncate">{targetFilePath || 'Ready to replace'}</p>
              </div>
            </div>
          </div>

          <div className="pt-4 flex flex-wrap items-center gap-4">
            <button
              onClick={() => navigate('/library')}
              className="flex items-center gap-2 px-6 py-3 bg-[#004A74] text-[#FED400] rounded-xl text-[10px] font-black uppercase tracking-widest shadow-md hover:scale-105 active:scale-95 transition-all"
            >
              Open Library Module <ArrowRight size={14} />
            </button>
            <button
              onClick={() => navigate('/dashboard')}
              className="px-6 py-3 bg-gray-50 hover:bg-gray-100 text-[#004A74] rounded-xl text-[10px] font-black uppercase tracking-widest border border-gray-100 transition-all"
            >
              Back to Dashboard
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ModuleRestorationPlaceholder;
