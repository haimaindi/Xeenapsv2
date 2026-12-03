import { CVColorThemeId, CVFontStyle, CVTemplateType } from '@logic/types';

export interface CVTemplateOption {
  value: CVTemplateType;
  label: string;
  description: string;
}

export interface CVFontOption {
  id: CVFontStyle;
  label: string;
  description: string;
  headingCss: string;
  bodyCss: string;
  pdfHeading: 'helvetica' | 'times';
  pdfBody: 'helvetica' | 'times';
}

export interface CVColorTheme {
  id: CVColorThemeId;
  label: string;
  primaryHex: string;
  primaryRgb: [number, number, number];
  primaryDarkHex: string;
  primaryDarkRgb: [number, number, number];
  sidebarBgHex: string;
  sidebarBgRgb: [number, number, number];
  tintBgHex: string;
  tintBgRgb: [number, number, number];
  borderHex: string;
  borderRgb: [number, number, number];
}

export const CV_TEMPLATE_OPTIONS: CVTemplateOption[] = [
  {
    value: CVTemplateType.MODERN,
    label: 'Modern (Sidebar & Timeline)',
    description: 'Two-column executive header with circular portrait, tinted sidebar, and vertical timeline.',
  },
  {
    value: CVTemplateType.ACADEMIC,
    label: 'Academic (Editorial Rules)',
    description: 'Minimalist scholarly layout with crisp horizontal rules, credential grid, and split footer.',
  },
  {
    value: CVTemplateType.PROFESSIONAL,
    label: 'Professional (Structured Tables)',
    description: 'Formal curriculum vitae with framed portrait, colon-aligned bio, and bordered tables.',
  },
];

export const CV_FONT_OPTIONS: CVFontOption[] = [
  {
    id: 'modern-sans',
    label: 'Modern Sans (Helvetica)',
    description: 'Crisp geometric sans-serif headings and body',
    headingCss: '"Helvetica Neue", Helvetica, Arial, sans-serif',
    bodyCss: '"Helvetica Neue", Helvetica, Arial, sans-serif',
    pdfHeading: 'helvetica',
    pdfBody: 'helvetica',
  },
  {
    id: 'classic-serif',
    label: 'Classic Serif (Times)',
    description: 'Traditional scholarly serif headings and body',
    headingCss: '"Times New Roman", Times, Georgia, serif',
    bodyCss: '"Times New Roman", Times, Georgia, serif',
    pdfHeading: 'times',
    pdfBody: 'times',
  },
  {
    id: 'editorial-pairing',
    label: 'Editorial Pairing (Serif + Sans)',
    description: 'Authoritative serif headings paired with clean sans body',
    headingCss: '"Times New Roman", Times, Georgia, serif',
    bodyCss: '"Helvetica Neue", Helvetica, Arial, sans-serif',
    pdfHeading: 'times',
    pdfBody: 'helvetica',
  },
  {
    id: 'executive-pairing',
    label: 'Executive Pairing (Sans + Serif)',
    description: 'Bold sans-serif headings paired with classic serif prose',
    headingCss: '"Helvetica Neue", Helvetica, Arial, sans-serif',
    bodyCss: '"Times New Roman", Times, Georgia, serif',
    pdfHeading: 'helvetica',
    pdfBody: 'times',
  },
];

export const CV_COLOR_THEMES: CVColorTheme[] = [
  {
    id: 'slate-navy',
    label: 'Slate Navy',
    primaryHex: '#3B4958',
    primaryRgb: [59 / 255, 73 / 255, 88 / 255],
    primaryDarkHex: '#28333E',
    primaryDarkRgb: [40 / 255, 51 / 255, 62 / 255],
    sidebarBgHex: '#E5E8EC',
    sidebarBgRgb: [229 / 255, 232 / 255, 236 / 255],
    tintBgHex: '#F3F5F7',
    tintBgRgb: [243 / 255, 245 / 255, 247 / 255],
    borderHex: '#CBD5E1',
    borderRgb: [203 / 255, 213 / 255, 225 / 255],
  },
  {
    id: 'xeenaps-ocean',
    label: 'Deep Ocean Blue',
    primaryHex: '#0F4C75',
    primaryRgb: [15 / 255, 76 / 255, 117 / 255],
    primaryDarkHex: '#0A3554',
    primaryDarkRgb: [10 / 255, 53 / 255, 84 / 255],
    sidebarBgHex: '#E6EEF4',
    sidebarBgRgb: [230 / 255, 238 / 255, 244 / 255],
    tintBgHex: '#F2F6FA',
    tintBgRgb: [242 / 255, 246 / 255, 250 / 255],
    borderHex: '#BFDBFE',
    borderRgb: [191 / 255, 219 / 255, 254 / 255],
  },
  {
    id: 'academic-charcoal',
    label: 'Academic Charcoal',
    primaryHex: '#1F2937',
    primaryRgb: [31 / 255, 41 / 255, 55 / 255],
    primaryDarkHex: '#111827',
    primaryDarkRgb: [17 / 255, 24 / 255, 39 / 255],
    sidebarBgHex: '#ECEEF1',
    sidebarBgRgb: [236 / 255, 238 / 255, 241 / 255],
    tintBgHex: '#F4F5F7',
    tintBgRgb: [244 / 255, 245 / 255, 247 / 255],
    borderHex: '#D1D5DB',
    borderRgb: [209 / 255, 213 / 255, 219 / 255],
  },
  {
    id: 'emerald-forest',
    label: 'Emerald Forest',
    primaryHex: '#1B4332',
    primaryRgb: [27 / 255, 67 / 255, 50 / 255],
    primaryDarkHex: '#122E22',
    primaryDarkRgb: [18 / 255, 46 / 255, 34 / 255],
    sidebarBgHex: '#E5EFEA',
    sidebarBgRgb: [229 / 255, 239 / 255, 234 / 255],
    tintBgHex: '#F1F7F4',
    tintBgRgb: [241 / 255, 247 / 255, 244 / 255],
    borderHex: '#C3DDD0',
    borderRgb: [195 / 255, 221 / 255, 208 / 255],
  },
  {
    id: 'burgundy-scholar',
    label: 'Burgundy Scholar',
    primaryHex: '#6B1D2F',
    primaryRgb: [107 / 255, 29 / 255, 47 / 255],
    primaryDarkHex: '#4E1422',
    primaryDarkRgb: [78 / 255, 20 / 255, 34 / 255],
    sidebarBgHex: '#F3E7EA',
    sidebarBgRgb: [243 / 255, 231 / 255, 234 / 255],
    tintBgHex: '#F9F2F4',
    tintBgRgb: [249 / 255, 242 / 255, 244 / 255],
    borderHex: '#E3C2C9',
    borderRgb: [227 / 255, 194 / 255, 201 / 255],
  },
  {
    id: 'royal-indigo',
    label: 'Royal Indigo',
    primaryHex: '#312E81',
    primaryRgb: [49 / 255, 46 / 255, 129 / 255],
    primaryDarkHex: '#1E1B4B',
    primaryDarkRgb: [30 / 255, 27 / 255, 75 / 255],
    sidebarBgHex: '#E8E9F6',
    sidebarBgRgb: [232 / 255, 233 / 255, 246 / 255],
    tintBgHex: '#F2F3FB',
    tintBgRgb: [242 / 255, 243 / 255, 251 / 255],
    borderHex: '#C7CCF0',
    borderRgb: [199 / 255, 204 / 255, 240 / 255],
  },
];

export const getTemplateDefaultStyle = (
  template: CVTemplateType
): { fontStyle: CVFontStyle; colorTheme: CVColorThemeId } => {
  switch (template) {
    case CVTemplateType.MODERN:
      return { fontStyle: 'modern-sans', colorTheme: 'slate-navy' };
    case CVTemplateType.ACADEMIC:
      return { fontStyle: 'modern-sans', colorTheme: 'academic-charcoal' };
    case CVTemplateType.PROFESSIONAL:
      return { fontStyle: 'classic-serif', colorTheme: 'xeenaps-ocean' };
    default:
      return { fontStyle: 'modern-sans', colorTheme: 'slate-navy' };
  }
};

export const normalizeCVFontStyle = (
  raw?: string | null,
  fallbackTemplate: CVTemplateType = CVTemplateType.MODERN
): CVFontStyle => {
  const val = String(raw || '').trim() as CVFontStyle;
  if (CV_FONT_OPTIONS.some((opt) => opt.id === val)) return val;
  return getTemplateDefaultStyle(fallbackTemplate).fontStyle;
};

export const normalizeCVColorTheme = (
  raw?: string | null,
  fallbackTemplate: CVTemplateType = CVTemplateType.MODERN
): CVColorThemeId => {
  const val = String(raw || '').trim() as CVColorThemeId;
  if (CV_COLOR_THEMES.some((theme) => theme.id === val)) return val;
  return getTemplateDefaultStyle(fallbackTemplate).colorTheme;
};

export const resolveCVFontOption = (fontStyle?: CVFontStyle): CVFontOption => {
  return CV_FONT_OPTIONS.find((f) => f.id === fontStyle) || CV_FONT_OPTIONS[0];
};

export const resolveCVColorTheme = (colorTheme?: CVColorThemeId): CVColorTheme => {
  return CV_COLOR_THEMES.find((c) => c.id === colorTheme) || CV_COLOR_THEMES[0];
};
