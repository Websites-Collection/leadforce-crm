import { version } from '../../package.json';
import { ArrowRight, FolderOpen, ShieldCheck } from 'lucide-react';
import { useCrm } from '../context/CrmContext';

export function AuthGate() {
  const { signInWithGoogle, enterLocalWorkspace, bannerMessage } = useCrm();

  return (
    <div className="min-h-screen bg-[#0D0F12] flex items-center justify-center p-6 text-[#F1F4F9]">
      <div className="w-full max-w-md bg-[#14181D] border border-white/[0.08] rounded-[8px] p-8">
        <div className="mb-6">
          <p className="font-mono-num text-[11px] uppercase tracking-[0.12em] text-[#7E8B9B] mb-2.5">
            B2B Outbound Operations · v{version}
          </p>
          <div className="flex items-center gap-2.5">
            <span
              className="inline-block w-2.5 h-2.5 rounded-[2px] bg-[#FF5A36] shrink-0"
              aria-hidden="true"
            />
            <h1 className="font-display text-2xl font-bold tracking-[-0.03em] text-[#F1F4F9]">
              LeadForce CRM
            </h1>
          </div>
          <p className="text-sm text-[#7E8B9B] mt-3 leading-relaxed">
            Sign in with your operator Google account to sync records with Firestore, or open a
            clean local workspace backed by your live Cloudflare integrations.
          </p>
        </div>

        {bannerMessage && (
          <div
            className={`mb-5 p-3 rounded-[6px] border text-xs ${
              bannerMessage.tone === 'error'
                ? 'border-red-500/25 bg-red-500/10 text-red-300'
                : bannerMessage.tone === 'success'
                ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300'
                : 'border-white/[0.08] bg-[#1B2128] text-[#F1F4F9]'
            }`}
          >
            {bannerMessage.text}
          </div>
        )}

        <div className="space-y-3">
          <button
            type="button"
            onClick={() => void signInWithGoogle()}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#FF5A36] hover:bg-[#FF7454] rounded-[6px] transition-colors cursor-pointer"
          >
            <span>Sign in with Google</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={enterLocalWorkspace}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-[#F1F4F9] bg-[#1B2128] hover:bg-[#232A33] border border-white/[0.08] rounded-[6px] transition-colors cursor-pointer"
          >
            <FolderOpen className="w-4 h-4 text-[#FF5A36]" />
            <span>Open Local Workspace</span>
          </button>
        </div>

        <div className="mt-6 pt-5 border-t border-white/[0.08] flex items-center gap-2 text-xs text-[#7E8B9B]">
          <ShieldCheck className="w-4 h-4 text-[#FF5A36] shrink-0" />
          <span>Production workspace — no sample or placeholder records preloaded</span>
        </div>
      </div>
    </div>
  );
}
