import React, { useEffect, useState } from 'react';
import { Delete, Lock, ShieldCheck, User, X } from 'lucide-react';
import {
  hashProfilePin,
  LocalUserProfile,
  PROFILE_AVATAR_STYLES
} from '../utils/profiles';

interface ProfileLockModalProps {
  profile: LocalUserProfile;
  title?: string;
  subtitle?: string;
  canCancel?: boolean;
  onUnlocked: () => void;
  onCancel?: () => void;
}

export const ProfileLockModal: React.FC<ProfileLockModalProps> = ({
  profile,
  title,
  subtitle,
  canCancel = true,
  onUnlocked,
  onCancel
}) => {
  const [pinDigits, setPinDigits] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState<boolean>(false);

  const avatarStyle = PROFILE_AVATAR_STYLES[profile.avatarColor] || PROFILE_AVATAR_STYLES.amber;

  const verifyPin = async (candidate: string) => {
    setIsChecking(true);
    try {
      const hashed = await hashProfilePin(candidate);
      if (hashed === profile.pinHash) {
        setErrorMsg(null);
        onUnlocked();
      } else {
        setErrorMsg('PIN incorrecto. Inténtalo de nuevo.');
        setPinDigits('');
      }
    } finally {
      setIsChecking(false);
    }
  };

  const handleDigit = (digit: string) => {
    if (isChecking || pinDigits.length >= 4) return;
    setErrorMsg(null);
    const next = `${pinDigits}${digit}`;
    setPinDigits(next);
    if (next.length === 4) {
      void verifyPin(next);
    }
  };

  const handleBackspace = () => {
    if (isChecking) return;
    setErrorMsg(null);
    setPinDigits(prev => prev.slice(0, -1));
  };

  // Support physical keyboard / Fire Stick numeric keys
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Escape' && canCancel && onCancel) {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinDigits, isChecking, canCancel, onCancel]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Desbloquear perfil ${profile.name}`}
      className="fixed inset-0 z-[80] bg-[#07080D]/95 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div className="w-full max-w-sm rounded-3xl bg-[#11141F] border border-slate-800 shadow-2xl p-6 flex flex-col items-center gap-5 relative">
        {canCancel && onCancel && (
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancelar"
            className="absolute top-4 right-4 min-h-[40px] min-w-[40px] rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white flex items-center justify-center focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        <div
          className={`w-16 h-16 rounded-2xl ${avatarStyle.bg} ${avatarStyle.text} flex items-center justify-center shadow-lg`}
        >
          <User className="w-8 h-8" />
        </div>

        <div className="text-center">
          <div className="flex items-center justify-center gap-1.5 text-xs font-mono text-amber-400 mb-1">
            <Lock className="w-3.5 h-3.5" />
            <span>PERFIL PROTEGIDO</span>
          </div>
          <h2 className="font-display text-xl font-bold text-white">
            {title || profile.name}
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            {subtitle || 'Introduce el PIN de 4 dígitos para entrar a este perfil.'}
          </p>
        </div>

        {/* 4 PIN Dots */}
        <div className="flex items-center gap-3.5 py-1">
          {[0, 1, 2, 3].map(idx => {
            const filled = idx < pinDigits.length;
            return (
              <div
                key={idx}
                className={`w-4 h-4 rounded-full border-2 transition-all ${
                  filled
                    ? 'bg-amber-400 border-amber-400 scale-110'
                    : 'bg-slate-950 border-slate-700'
                }`}
              />
            );
          })}
        </div>

        {errorMsg && (
          <p className="text-xs font-medium text-rose-400 text-center">{errorMsg}</p>
        )}

        {/* Fire Stick & Touch Friendly Numeric Keypad */}
        <div className="grid grid-cols-3 gap-2.5 w-full">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(digit => (
            <button
              key={digit}
              type="button"
              disabled={isChecking}
              onClick={() => handleDigit(digit)}
              className="min-h-[54px] rounded-2xl bg-slate-900 hover:bg-slate-800 active:scale-95 border border-slate-800 text-lg font-mono font-bold text-white transition-all focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
            >
              {digit}
            </button>
          ))}
          <div className="flex items-center justify-center text-slate-600">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <button
            type="button"
            disabled={isChecking}
            onClick={() => handleDigit('0')}
            className="min-h-[54px] rounded-2xl bg-slate-900 hover:bg-slate-800 active:scale-95 border border-slate-800 text-lg font-mono font-bold text-white transition-all focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
          >
            0
          </button>
          <button
            type="button"
            disabled={isChecking}
            onClick={handleBackspace}
            aria-label="Borrar dígito"
            className="min-h-[54px] rounded-2xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white flex items-center justify-center transition-all focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
          >
            <Delete className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
};
