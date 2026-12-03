import React from 'react';
import ModuleTourHubModal from '@ui/components/common/ModuleTourHubModal';

interface LibraryTourHubModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const LibraryTourHubModal: React.FC<LibraryTourHubModalProps> = ({
  isOpen,
  onClose,
}) => {
  return <ModuleTourHubModal hubId="library" isOpen={isOpen} onClose={onClose} />;
};

export default LibraryTourHubModal;
