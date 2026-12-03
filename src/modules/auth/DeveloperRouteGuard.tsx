import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldAlert, Lock, Loader2, ArrowLeft } from 'lucide-react';
import { verifyDeveloperCode } from '@logic/services/AccessService';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { FormField, FormInput } from '@ui/components/common/FormComponents';
import { StandardButton } from '@ui/components/common/ButtonComponents';

interface DeveloperRouteGuardProps {
  devUnlocked: boolean;
  children: React.ReactNode;
  areaLabel?: string;
}

export const DeveloperRouteGuard: React.FC<DeveloperRouteGuardProps> = ({
  devUnlocked,
  children,
  areaLabel = 'Developer Area',
}) => {
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (devUnlocked) {
    return <>{children}</>;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = code.trim();
    if (!clean) {
      setErrorMsg('Please enter the developer access code.');
      return;
    }

    setErrorMsg('');
    setIsVerifying(true);
    const result = await verifyDeveloperCode(clean);
    setIsVerifying(false);

    if (result.ok) {
      setCode('');
      showXeenapsToast('success', 'Developer session unlocked for 2 hours.');
    } else {
      const msg = result.message || 'Invalid developer access code.';
      setErrorMsg(msg);
      showXeenapsToast('error', msg);
    }
  };

  return (
    <div className="min-h-96 flex items-center justify-center py-8 px-3 sm:px-6">
      <div className="w-full max-w-md bg-white rounded-2xl sm:rounded-3xl border border-slate-200 shadow-xl overflow-hidden">
        <div className="h-1.5 w-full bg-primary" />
        <div className="p-5 sm:p-7 space-y-5">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-sky-50 border border-sky-100 flex items-center justify-center text-primary shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-extrabold text-primary leading-snug">
                Developer Access Verification
              </h2>
              <p className="text-sm text-slate-500 mt-0.5">
                Enter the developer code to open {areaLabel}. Access remains active for 2 hours.
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <FormField label="Developer Access Code" required error={errorMsg || undefined}>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                  <Lock className="w-4 h-4 text-slate-400" />
                </div>
                <FormInput
                  type="password"
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value);
                    if (errorMsg) setErrorMsg('');
                  }}
                  placeholder="Enter developer code..."
                  className="pl-10"
                  autoFocus
                />
              </div>
            </FormField>

            <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 pt-2">
              <StandardButton
                variant="secondary"
                onClick={() => navigate('/dashboard')}
                icon={<ArrowLeft className="w-4 h-4" />}
              >
                Back to Dashboard
              </StandardButton>
              <StandardButton
                type="submit"
                variant="primary"
                disabled={isVerifying}
                icon={isVerifying ? <Loader2 className="w-4 h-4 animate-spin" /> : undefined}
              >
                {isVerifying ? 'Verifying...' : 'Verify Access'}
              </StandardButton>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

export default DeveloperRouteGuard;
