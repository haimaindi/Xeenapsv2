import React, { createContext, useContext, useState, ReactNode } from 'react';
import { 
  LibraryItem, 
  TeachingItem, 
  ActivityItem, 
  TracerProject, 
  PublicationItem, 
  BrainstormingItem, 
  VipAdItem 
} from '@logic/types';

interface AppContextType {
  // State
  items: LibraryItem[];
  setItems: React.Dispatch<React.SetStateAction<LibraryItem[]>>;
  teachingItems: TeachingItem[];
  setTeachingItems: React.Dispatch<React.SetStateAction<TeachingItem[]>>;
  activityItems: ActivityItem[];
  setActivityItems: React.Dispatch<React.SetStateAction<ActivityItem[]>>;
  tracerProjects: TracerProject[];
  setTracerProjects: React.Dispatch<React.SetStateAction<TracerProject[]>>;
  publicationItems: PublicationItem[];
  setPublicationItems: React.Dispatch<React.SetStateAction<PublicationItem[]>>;
  brainstormingItems: BrainstormingItem[];
  setBrainstormingItems: React.Dispatch<React.SetStateAction<BrainstormingItem[]>>;
  
  // UI States
  isLoading: boolean;
  setIsLoading: (loading: boolean) => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  isMobileSidebarOpen: boolean;
  setIsMobileSidebarOpen: (open: boolean) => void;
  vipAd: VipAdItem | null;
  setVipAd: (ad: VipAdItem | null) => void;
  showAd: boolean;
  setShowAd: (show: boolean) => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [teachingItems, setTeachingItems] = useState<TeachingItem[]>([]);
  const [activityItems, setActivityItems] = useState<ActivityItem[]>([]);
  const [tracerProjects, setTracerProjects] = useState<TracerProject[]>([]);
  const [publicationItems, setPublicationItems] = useState<PublicationItem[]>([]);
  const [brainstormingItems, setBrainstormingItems] = useState<BrainstormingItem[]>([]);

  const [isLoading, setIsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [vipAd, setVipAd] = useState<VipAdItem | null>(null);
  const [showAd, setShowAd] = useState(false);

  return (
    <AppContext.Provider
      value={{
        items,
        setItems,
        teachingItems,
        setTeachingItems,
        activityItems,
        setActivityItems,
        tracerProjects,
        setTracerProjects,
        publicationItems,
        setPublicationItems,
        brainstormingItems,
        setBrainstormingItems,
        isLoading,
        setIsLoading,
        searchQuery,
        setSearchQuery,
        isMobileSidebarOpen,
        setIsMobileSidebarOpen,
        vipAd,
        setVipAd,
        showAd,
        setShowAd,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = (): AppContextType => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
