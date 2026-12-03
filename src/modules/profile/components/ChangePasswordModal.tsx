import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, Loader2, ShieldCheck, X } from 'lucide-react';
import {
  changeUserPassword,
  getPasswordStatus,
} from '@logic/services/AccessService';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { FormField, FormInput } from '@ui/components/common/FormComponents';
import { StandardButton } from '@ui/components/common/ButtonComponents';
import { UI_TOKENS } from '@ui/styles/tokens';

interface ChangePasswordModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ChangePasswordModal: React.FC<ChangePasswordModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isUsingDefault, setIsUsingDefault] = useState<boolean | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setOldPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setShowPasswords(false);
    setErrorMsg('');

    let active = true;
    void getPasswordStatus().then((status) => {
      if (active && status) {
        setIsUsingDefault(status.isUsingEnvDefault);
      }
    });
    return () => {
      active = false;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSaving, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanOld = oldPassword.trim();
    const cleanNew = newPassword.trim();
    const cleanConfirm = confirmPassword.trim();

    if (!cleanOld) {
      setErrorMsg('Please enter your current or default password.');
      return;
    }
    if (cleanNew.length < 4) {
      setErrorMsg('New password must be at least 4 characters.');
      return;
    }
    if (cleanNew !== cleanConfirm) {
      setErrorMsg('New password and confirmation do not match.');
      return;
    }
    if (cleanNew === cleanOld) {
      setErrorMsg('New password must be different from your current password.');
      return;
    }

    setErrorMsg('');
    setIsSaving(true);
    const result = await changeUserPassword(cleanOld, cleanNew);
    setIsSaving(false);

    if (result.ok) {
      showXeenapsToast('success', result.message || 'Password updated successfully.');
      onClose();
    } else {
      setErrorMsg(result.message || 'Failed to update password.');
      showXeenapsToast('error', result.message || 'Failed to update password.');
    }
  };

  return (
    <div
      className={UI_TOKENS.modal.backdrop}
      onClick={() => {
        if (!isSaving) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="change-password-title"
        className={`${UI_TOKENS.modal.container} xeenaps-modal-fit max-w-md`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={UI_TOKENS.modal.header}>
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-sky-50 border border-sky-100 flex items-center justify-center text-primary shrink-0">
              <KeyRound className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="change-password-title"
                className="text-base font-extrabold text-primary truncate"
              >
                Change Login Password
              </h2>
              <p className="text-xs text-slate-500 truncate">
                Update your workspace access password
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            aria-label="Close modal"
            className="min-h-10 min-w-10 inline-flex items-center justify-center rounded-xl text-slate-400 hover:text-primary hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className={UI_TOKENS.modal.body}>
            {isUsingDefault !== null && (
              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                <ShieldCheck className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                <span>
                  {isUsingDefault
                    ? 'You are currently using the default passcode. Enter it below to set your own custom password.'
                    : 'A custom password is active. Once updated, your previous password will be replaced.'}
                </span>
              </div>
            )}

            <FormField
              label={
                isUsingDefault
                  ? 'Current / Default Password'
                  : 'Current Password'
              }
              required
            >
              <div className="relative">
                <FormInput
                  type={showPasswords ? 'text' : 'password'}
                  value={oldPassword}
                  onChange={(e) => {
                    setOldPassword(e.target.value);
                    if (errorMsg) setErrorMsg('');
                  }}
                  placeholder="Enter current or default password..."
                  className="pr-11"
                  autoComplete="current-password"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => setShowPasswords((v) => !v)}
                  aria-label={showPasswords ? 'Hide passwords' : 'Show passwords'}
                  className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-400 hover:text-primary cursor-pointer"
                >
                  {showPasswords ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </FormField>

            <FormField label="New Password" required>
              <FormInput
                type={showPasswords ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                placeholder="Minimum 4 characters..."
                autoComplete="new-password"
              />
            </FormField>

            <FormField
              label="Confirm New Password"
              required
              error={errorMsg || undefined}
            >
              <FormInput
                type={showPasswords ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                placeholder="Re-enter new password..."
                autoComplete="new-password"
              />
            </FormField>
          </div>

          <div className={UI_TOKENS.modal.footer}>
            <StandardButton
              variant="secondary"
              disabled={isSaving}
              onClick={onClose}
            >
              Cancel
            </StandardButton>
            <StandardButton
              type="submit"
              variant="primary"
              disabled={isSaving}
              icon={isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : undefined}
            >
              {isSaving ? 'Saving...' : 'Save Password'}
            </StandardButton>
          </div>
        </form>
      </div>
    </div>
  );
};

export default ChangePasswordModal;
