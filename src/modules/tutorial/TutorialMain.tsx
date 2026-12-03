import React from 'react';
import ModuleRestorationPlaceholder from '@ui/components/common/ModuleRestorationPlaceholder';

export const TutorialMain: React.FC = () => (
  <ModuleRestorationPlaceholder
    title="Tutorials & Knowledge Base"
    category="Learning Resources"
    servicePath="src/ui/styles/assets.ts"
    targetFilePath="src/modules/tutorial/TutorialMain.tsx"
  />
);
export default TutorialMain;
