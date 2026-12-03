import { useState, useEffect } from 'react';

interface UseTypewriterOptions {
  phrases: string[];
  typingSpeed?: number;
  deletingSpeed?: number;
  pauseDuration?: number;
  enabled?: boolean;
}

export const useTypewriter = ({
  phrases,
  typingSpeed = 80,
  deletingSpeed = 40,
  pauseDuration = 2000,
  enabled = true,
}: UseTypewriterOptions): string => {
  const [displayedText, setDisplayedText] = useState('');
  const [phraseIndex, setPhraseIndex] = useState(0);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (!enabled || !phrases || phrases.length === 0) {
      setDisplayedText((prev) => (prev === '' ? prev : ''));
      return;
    }

    const currentPhrase = phrases[phraseIndex % phrases.length];
    let timer: NodeJS.Timeout;

    if (!isDeleting) {
      // TYPING PHASE
      if (displayedText.length < currentPhrase.length) {
        timer = setTimeout(() => {
          setDisplayedText(currentPhrase.slice(0, displayedText.length + 1));
        }, typingSpeed);
      } else {
        // PAUSE WHEN FULLY TYPED
        timer = setTimeout(() => {
          setIsDeleting(true);
        }, pauseDuration);
      }
    } else {
      // UNTYPING / DELETING PHASE
      if (displayedText.length > 0) {
        timer = setTimeout(() => {
          const nextText = currentPhrase.slice(0, displayedText.length - 1);
          setDisplayedText(nextText);
          if (nextText.length === 0) {
            setIsDeleting(false);
            setPhraseIndex((prev) => (prev + 1) % phrases.length);
          }
        }, deletingSpeed);
      } else {
        setIsDeleting(false);
        setPhraseIndex((prev) => (prev + 1) % phrases.length);
      }
    }

    return () => clearTimeout(timer);
  }, [displayedText, phraseIndex, isDeleting, phrases, typingSpeed, deletingSpeed, pauseDuration, enabled]);

  return displayedText;
};
