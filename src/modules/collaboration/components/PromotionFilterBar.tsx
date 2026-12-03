import React from 'react';
import { SmartSearchBox } from '@ui/components/common/SearchComponents';
import { FormDropdown, DropdownOption } from '@ui/components/common/FormDropdown';
import { PromotionSortMode } from '../utils/promotionHelpers';

interface PromotionFilterBarProps {
  searchQuery: string;
  onSearchChange: (val: string) => void;
  categories: string[];
  selectedCategories: string[];
  onAddCategory: (cat: string) => void;
  onRemoveCategory: (cat: string) => void;
  sortMode: PromotionSortMode;
  onSortChange: (mode: PromotionSortMode) => void;
}

const SORT_OPTIONS: DropdownOption[] = [
  { label: 'Default Order', value: 'default' },
  { label: 'Title (A–Z)', value: 'title_asc' },
  { label: 'Title (Z–A)', value: 'title_desc' },
];

export const PromotionFilterBar: React.FC<PromotionFilterBarProps> = ({
  searchQuery,
  onSearchChange,
  categories,
  selectedCategories,
  onAddCategory,
  onRemoveCategory,
  sortMode,
  onSortChange,
}) => {
  return (
    <div className="grid grid-cols-2 lg:flex lg:items-start gap-2 sm:gap-3">
      <div className="col-span-2 lg:flex-1 min-w-0">
        <SmartSearchBox
          value={searchQuery}
          onChange={onSearchChange}
          placeholder="Search title, event, category, or keyword..."
          className="max-w-none"
        />
      </div>

      <div className="col-span-1 lg:w-64 shrink-0 min-w-0">
        <FormDropdown
          options={categories}
          value=""
          onChange={() => {}}
          isMulti={true}
          allowCustom={false}
          showSearch={categories.length > 6}
          multiValues={selectedCategories}
          onAddMulti={onAddCategory}
          onRemoveMulti={onRemoveCategory}
          placeholder="All Categories"
        />
      </div>

      <div className="col-span-1 lg:w-48 shrink-0 min-w-0">
        <FormDropdown
          options={SORT_OPTIONS}
          value={sortMode}
          onChange={(val) => onSortChange((val as PromotionSortMode) || 'default')}
          allowCustom={false}
          isMulti={false}
          placeholder="Sort Title"
        />
      </div>
    </div>
  );
};

export default PromotionFilterBar;
