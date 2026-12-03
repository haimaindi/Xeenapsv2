import React from 'react';
import { Route, Routes } from 'react-router-dom';
import { GlobalAppLoader } from '@ui/components/common/LoadingComponents';
import { lazyWithRetry } from '@logic/utils/lazyWithRetry';
import { PromotionDirectory } from './components/PromotionDirectory';

const PromotionDetailPage = lazyWithRetry(() => import('./PromotionDetailPage'));

export const CollaborationMain: React.FC = () => {
  return (
    <React.Suspense fallback={<GlobalAppLoader />}>
      <Routes>
        <Route path="/" element={<PromotionDirectory />} />
        <Route path="/vip/:id" element={<PromotionDetailPage source="vip" />} />
        <Route path="/item/:id" element={<PromotionDetailPage source="item" />} />
        <Route path="*" element={<PromotionDirectory />} />
      </Routes>
    </React.Suspense>
  );
};

export default CollaborationMain;
