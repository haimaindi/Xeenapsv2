import React from 'react';
import ModuleRestorationPlaceholder from '@ui/components/common/ModuleRestorationPlaceholder';

export const FindBook: React.FC = () => (
  <ModuleRestorationPlaceholder
    title="Find Literature Book"
    category="Literature Explorer"
    servicePath="src/logic/services/LiteratureService.ts"
    targetFilePath="src/modules/research/Literature/FindBook.tsx"
  />
);
export default FindBook;
