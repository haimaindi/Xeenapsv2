import React, { useEffect } from 'react';
import { AcademicSearchSandboxMain } from '@modules/sandbox/AcademicSearchSandboxMain';
import { useModuleEntranceReady } from '@ui/components/common/loaders';

export const FindArticle: React.FC = () => {
  const markModuleReady = useModuleEntranceReady('find-literature');

  useEffect(() => {
    markModuleReady();
  }, [markModuleReady]);

  return <AcademicSearchSandboxMain />;
};
export default FindArticle;
