import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownTrayIcon, PencilSquareIcon, PrinterIcon } from '@heroicons/react/24/outline';
import {
  Award,
  BookOpen,
  Briefcase,
  Globe,
  GraduationCap,
  Mail,
  MapPin,
  Phone,
  User,
} from 'lucide-react';
import {
  ActivityItem,
  CVColorThemeId,
  CVFontStyle,
  CVTemplateType,
  CareerEntry,
  EducationEntry,
  PublicationItem,
} from '@logic/types';
import { SmartCvIdentity } from '@logic/services/CVService';
import {
  A4_HEIGHT_PT,
  A4_WIDTH_PT,
  CVFlowBlock,
  CVRenderedPage,
  buildPaginatedCVLayout,
  wrapTextToLines,
} from '@logic/services/cvLayoutEngine';
import {
  CV_COLOR_THEMES,
  CV_FONT_OPTIONS,
  CV_TEMPLATE_OPTIONS,
} from '@logic/services/cvStyleConfig';
import { showXeenapsToast } from '@logic/utils';
import { FormDropdown } from '@ui/components/common/FormComponents';

interface CVDocumentPreviewProps {
  documentTitle: string;
  theme: CVTemplateType;
  fontStyle: CVFontStyle;
  colorTheme: CVColorThemeId;
  onThemeChange: (theme: CVTemplateType) => void;
  onFontStyleChange: (fontStyle: CVFontStyle) => void;
  onColorThemeChange: (colorTheme: CVColorThemeId) => void;
  identity: SmartCvIdentity;
  includePhoto: boolean;
  onIncludePhotoChange?: (includePhoto: boolean) => void;
  professionalStatement: string;
  education: EducationEntry[];
  career: CareerEntry[];
  publications: PublicationItem[];
  activities: ActivityItem[];
  onBackToEditor: () => void;
  isDemoMode?: boolean;
}

const CVPhotoImage: React.FC<{
  src: string;
  alt: string;
  className?: string;
  style?: React.CSSProperties;
}> = ({ src, alt, className = '', style }) => {
  const [resolvedSrc, setResolvedSrc] = useState(src);
  const [triedProxy, setTriedProxy] = useState(false);

  useEffect(() => {
    setResolvedSrc(src);
    setTriedProxy(false);
  }, [src]);

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      className={className}
      style={style}
      onError={() => {
        if (!triedProxy && /^https?:\/\//i.test(src)) {
          setTriedProxy(true);
          setResolvedSrc(`/api/download-image?url=${encodeURIComponent(src)}&inline=1`);
        }
      }}
    />
  );
};

const renderModernSectionIcon = (
  sectionKey: 'statement' | 'education' | 'career' | 'publications' | 'activities' | 'credentials'
) => {
  switch (sectionKey) {
    case 'statement':
      return <User className="w-2.5 h-2.5 text-white" strokeWidth={2.4} />;
    case 'career':
      return <Briefcase className="w-2.5 h-2.5 text-white" strokeWidth={2.4} />;
    case 'education':
      return <GraduationCap className="w-2.5 h-2.5 text-white" strokeWidth={2.4} />;
    case 'publications':
      return <BookOpen className="w-2.5 h-2.5 text-white" strokeWidth={2.4} />;
    default:
      return <Award className="w-2.5 h-2.5 text-white" strokeWidth={2.4} />;
  }
};

const renderSidebarContactIcon = (icon?: 'phone' | 'mail' | 'pin' | 'globe' | 'id', colorHex?: string) => {
  const style = { color: colorHex || '#3B4958' };
  switch (icon) {
    case 'phone':
      return <Phone className="w-2.5 h-2.5 shrink-0 mt-0.5" style={style} strokeWidth={2.2} />;
    case 'mail':
      return <Mail className="w-2.5 h-2.5 shrink-0 mt-0.5" style={style} strokeWidth={2.2} />;
    case 'pin':
      return <MapPin className="w-2.5 h-2.5 shrink-0 mt-0.5" style={style} strokeWidth={2.2} />;
    case 'globe':
      return <Globe className="w-2.5 h-2.5 shrink-0 mt-0.5" style={style} strokeWidth={2.2} />;
    default:
      return null;
  }
};

const computeModernStemSegments = (blocks: Array<CVFlowBlock & { y: number; height: number }>) => {
  const segments: Array<{ topY: number; bottomY: number }> = [];
  let sectionTopY: number | null = null;
  let sectionBottomY: number | null = null;

  for (const blk of blocks) {
    if (blk.kind === 'section-header') {
      if (sectionTopY !== null && sectionBottomY !== null && sectionBottomY > sectionTopY + 8) {
        segments.push({ topY: sectionTopY, bottomY: sectionBottomY });
      }
      sectionTopY = blk.y + 18;
      sectionBottomY = blk.y + 22;
    } else {
      sectionBottomY = Math.max(sectionBottomY ?? blk.y, blk.y + blk.height - 8);
    }
  }
  if (sectionTopY !== null && sectionBottomY !== null && sectionBottomY > sectionTopY + 8) {
    segments.push({ topY: sectionTopY, bottomY: sectionBottomY });
  }
  return segments;
};

export const CVDocumentPreview: React.FC<CVDocumentPreviewProps> = ({
  documentTitle,
  theme,
  fontStyle,
  colorTheme,
  onThemeChange,
  onFontStyleChange,
  onColorThemeChange,
  identity,
  includePhoto,
  onIncludePhotoChange,
  professionalStatement,
  education,
  career,
  publications,
  activities,
  onBackToEditor,
  isDemoMode = false,
}) => {
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const stageContainerRef = useRef<HTMLDivElement>(null);
  const [availableWidth, setAvailableWidth] = useState<number>(760);

  useEffect(() => {
    document.body.classList.add('cv-printing-active');
    return () => {
      document.body.classList.remove('cv-printing-active');
    };
  }, []);

  useEffect(() => {
    const el = stageContainerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0) {
        setAvailableWidth(rect.width);
      }
    };

    updateWidth();
    const observer = new ResizeObserver(() => updateWidth());
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const layout = useMemo(
    () =>
      buildPaginatedCVLayout({
        documentTitle,
        template: theme,
        fontStyle,
        colorTheme,
        identity,
        includePhoto,
        professionalStatement,
        education,
        career,
        publications,
        activities,
      }),
    [
      documentTitle,
      theme,
      fontStyle,
      colorTheme,
      identity,
      includePhoto,
      professionalStatement,
      education,
      career,
      publications,
      activities,
    ]
  );

  // Responsive scale-to-fit while capping desktop scale at 1.24x for crisp editorial proportions
  const pageScale = useMemo(() => {
    const safeWidth = Math.max(260, availableWidth - 16);
    return Math.min(1.24, safeWidth / A4_WIDTH_PT);
  }, [availableWidth]);

  const handlePrint = () => {
    if (isDemoMode) {
      showXeenapsToast('info', 'Demo preview: Print opens the system A4 print sheet on live CVs.');
      return;
    }
    window.print();
  };

  const handleDownloadPdf = async () => {
    setIsExportingPdf(true);
    try {
      const { exportCVToPdf } = await import('@logic/services/CVPdfExportService');
      await exportCVToPdf({
        documentTitle,
        theme,
        fontStyle,
        colorTheme,
        identity,
        includePhoto,
        professionalStatement,
        education,
        career,
        publications,
        activities,
      });
      showXeenapsToast('success', 'CV exported as PDF.');
    } catch (err: any) {
      showXeenapsToast('error', err?.message || 'Failed to export CV PDF.');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const hasAnySection =
    Boolean(professionalStatement.trim()) ||
    education.length > 0 ||
    career.length > 0 ||
    publications.length > 0 ||
    activities.length > 0;

  const templateDropdownOptions = useMemo(
    () => CV_TEMPLATE_OPTIONS.map((t) => ({ label: t.value, value: t.value })),
    []
  );
  const fontDropdownOptions = useMemo(
    () => CV_FONT_OPTIONS.map((f) => ({ label: f.label, value: f.id })),
    []
  );
  const colorDropdownOptions = useMemo(
    () => CV_COLOR_THEMES.map((c) => ({ label: c.label, value: c.id })),
    []
  );

  const renderPage = (pageModel: CVRenderedPage) => {
    const { header, modernSidebar, mainArea } = pageModel;
    const { fontOption, colorTheme: palette } = layout;
    const isModern = layout.template === CVTemplateType.MODERN;
    const isAcademic = layout.template === CVTemplateType.ACADEMIC;
    const stemSegments = isModern ? computeModernStemSegments(mainArea.blocks) : [];

    const scaledW = A4_WIDTH_PT * pageScale;
    const scaledH = A4_HEIGHT_PT * pageScale;

    return (
      <div
        key={pageModel.pageNumber}
        className="cv-a4-page-outer relative mx-auto bg-white shadow-lg border border-slate-200/90 overflow-hidden"
        style={{
          width: `${scaledW}px`,
          height: `${scaledH}px`,
        }}
      >
        <div
          className="cv-a4-page-scaler relative bg-white text-slate-900 select-text"
          style={{
            width: `${A4_WIDTH_PT}px`,
            height: `${A4_HEIGHT_PT}px`,
            transform: `scale(${pageScale})`,
            transformOrigin: 'top left',
            fontFamily: fontOption.bodyCss,
          }}
        >
          {/* A. HEADER LAYER */}
          {header.kind === 'modern-banner' && (
            <>
              {modernSidebar && (
                <div
                  className="absolute left-0 bottom-0"
                  style={{
                    top: `${header.bannerHeight}px`,
                    width: `${modernSidebar.width}px`,
                    backgroundColor: palette.sidebarBgHex,
                  }}
                />
              )}

              {/* Top Banner */}
              <div
                className="absolute top-0 left-0 right-0 flex items-center"
                style={{
                  height: `${header.bannerHeight}px`,
                  backgroundColor: palette.primaryHex,
                }}
              >
                <div
                  style={{
                    marginLeft: `${header.includePhoto && modernSidebar ? modernSidebar.width + 24 : 36}px`,
                    marginRight: '30px',
                  }}
                >
                  <div
                    className="uppercase font-bold text-white"
                    style={{
                      fontFamily: fontOption.headingCss,
                      fontSize: '19px',
                      lineHeight: '22px',
                      letterSpacing: '0.03em',
                    }}
                  >
                    {header.fullName}
                  </div>
                  {header.subtitle && (
                    <div
                      className="mt-1"
                      style={{
                        fontSize: '10px',
                        lineHeight: '13px',
                        color: 'rgba(255,255,255,0.88)',
                      }}
                    >
                      {header.subtitle}
                    </div>
                  )}
                </div>
              </div>

              {/* Circular Portrait Overlapping Banner & Sidebar */}
              {header.includePhoto && header.photoUrl && (
                <div
                  className="absolute rounded-full overflow-hidden bg-white"
                  style={{
                    left: '52px',
                    top: `${header.bannerHeight - 48}px`,
                    width: '92px',
                    height: '92px',
                    border: '3.5px solid #FFFFFF',
                    boxShadow: '0 2px 8px rgba(15, 23, 42, 0.16)',
                  }}
                >
                  <CVPhotoImage
                    src={header.photoUrl}
                    alt={header.fullName}
                    className="w-full h-full object-cover"
                  />
                </div>
              )}

              {/* Modern Left Sidebar Content */}
              {modernSidebar && (
                <div
                  className="absolute left-0"
                  style={{
                    top: `${header.includePhoto ? 170 : header.bannerHeight + 22}px`,
                    width: `${modernSidebar.width}px`,
                    paddingLeft: '18px',
                    paddingRight: '18px',
                  }}
                >
                  <div className="space-y-4">
                    {modernSidebar.sections.map((sec) => (
                      <div key={sec.title}>
                        <div
                          className="font-bold uppercase pb-1 mb-2"
                          style={{
                            fontFamily: fontOption.headingCss,
                            fontSize: '9.8px',
                            lineHeight: '12px',
                            letterSpacing: '0.07em',
                            color: palette.primaryDarkHex,
                            borderBottom: '0.9px solid #64748B',
                          }}
                        >
                          {sec.title}
                        </div>

                        <div className="space-y-2">
                          {sec.entries.map((entry, eIdx) => {
                            if (sec.kind === 'contact') {
                              return (
                                <div key={eIdx} className="flex items-start gap-2">
                                  {renderSidebarContactIcon(entry.icon, palette.primaryHex)}
                                  <span
                                    className="break-words"
                                    style={{
                                      fontSize: '8.2px',
                                      lineHeight: '11px',
                                      color: '#334155',
                                    }}
                                  >
                                    {entry.primary}
                                  </span>
                                </div>
                              );
                            }

                            if (sec.kind === 'academic-ids') {
                              return (
                                <div key={eIdx}>
                                  {entry.secondary && (
                                    <div
                                      className="font-bold"
                                      style={{
                                        fontSize: '7.8px',
                                        lineHeight: '10.5px',
                                        color: palette.primaryDarkHex,
                                      }}
                                    >
                                      {entry.secondary}
                                    </div>
                                  )}
                                  <div
                                    className="break-all"
                                    style={{
                                      fontSize: '8.2px',
                                      lineHeight: '11px',
                                      color: '#334155',
                                    }}
                                  >
                                    {entry.primary}
                                  </div>
                                </div>
                              );
                            }

                            return (
                              <div key={eIdx} className="space-y-0.5">
                                <div
                                  className="font-bold"
                                  style={{
                                    fontSize: '8.3px',
                                    lineHeight: '10.5px',
                                    color: '#0F172A',
                                  }}
                                >
                                  {entry.primary}
                                </div>
                                {entry.secondary && (
                                  <div
                                    style={{
                                      fontSize: '8px',
                                      lineHeight: '10px',
                                      color: '#334155',
                                    }}
                                  >
                                    {entry.secondary}
                                  </div>
                                )}
                                {entry.period && (
                                  <div
                                    style={{
                                      fontSize: '7.8px',
                                      lineHeight: '10px',
                                      color: '#64748B',
                                    }}
                                  >
                                    {entry.period}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {header.kind === 'academic-hero' && (
            <div
              className="absolute"
              style={{
                left: `${mainArea.x}px`,
                top: '36px',
                width: `${mainArea.width}px`,
                height: `${header.bannerHeight}px`,
                borderBottom: `1.3px solid ${palette.primaryHex}`,
              }}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div
                    className="font-bold tracking-tight"
                    style={{
                      fontFamily: fontOption.headingCss,
                      fontSize: '21px',
                      lineHeight: '24px',
                      color: palette.primaryDarkHex,
                    }}
                  >
                    {header.fullName}
                  </div>
                  <div className="mt-1 space-y-0.5">
                    {header.contactLines.map((line, lIdx) => (
                      <div
                        key={lIdx}
                        style={{
                          fontSize: '8.8px',
                          lineHeight: '12.5px',
                          color: '#475569',
                        }}
                      >
                        {line}
                      </div>
                    ))}
                  </div>
                </div>

                {header.includePhoto && header.photoUrl && (
                  <CVPhotoImage
                    src={header.photoUrl}
                    alt={header.fullName}
                    className="object-cover shrink-0"
                    style={{
                      width: '58px',
                      height: '70px',
                      border: `0.7px solid ${palette.borderHex}`,
                    }}
                  />
                )}
              </div>
            </div>
          )}

          {header.kind === 'professional-hero' && (
            <div
              className="absolute"
              style={{
                left: `${mainArea.x}px`,
                top: '34px',
                width: `${mainArea.width}px`,
              }}
            >
              <div
                className="text-center font-bold uppercase pb-1"
                style={{
                  fontFamily: fontOption.headingCss,
                  fontSize: '13px',
                  lineHeight: '16px',
                  letterSpacing: '0.06em',
                  color: palette.primaryDarkHex,
                  borderBottom: '1.2px solid #0F172A',
                }}
              >
                CURRICULUM VITAE
              </div>

              <div
                className="text-center font-bold mt-2 mb-2.5"
                style={{
                  fontFamily: fontOption.headingCss,
                  fontSize: '10.5px',
                  lineHeight: '14px',
                  color: palette.primaryDarkHex,
                }}
              >
                Personal Information
              </div>

              <div className="flex items-start gap-5">
                {header.includePhoto && header.photoUrl && (
                  <div
                    className="shrink-0 pb-1.5"
                    style={{ borderBottom: '0.8px solid #0F172A' }}
                  >
                    <CVPhotoImage
                      src={header.photoUrl}
                      alt={header.fullName}
                      className="object-cover"
                      style={{
                        width: '88px',
                        height: '108px',
                        border: `0.6px solid ${palette.borderHex}`,
                      }}
                    />
                  </div>
                )}

                <div className="flex-1 min-w-0 space-y-0.5">
                  {header.personalInfoRows.map((row, idx) => (
                    <div
                      key={idx}
                      className="flex items-start"
                      style={{ fontSize: '9.2px', lineHeight: '12.5px', color: '#0F172A' }}
                    >
                      <span className="font-bold shrink-0" style={{ width: '94px' }}>
                        {row.label}
                      </span>
                      <span className="font-bold shrink-0" style={{ width: '10px' }}>
                        :
                      </span>
                      <span className="min-w-0 flex-1 break-words">{row.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {header.kind === 'continuation' && (
            <>
              <div
                className="absolute top-0 left-0 right-0"
                style={{ height: '5px', backgroundColor: palette.primaryHex }}
              />
              <div
                className="absolute flex items-center justify-between pb-1.5"
                style={{
                  left: `${mainArea.x}px`,
                  top: '20px',
                  width: `${mainArea.width}px`,
                  borderBottom: `0.7px solid ${palette.borderHex}`,
                }}
              >
                <span
                  className="font-bold"
                  style={{ fontSize: '8.5px', lineHeight: '11px', color: '#64748B' }}
                >
                  {header.fullName} — Curriculum Vitae
                </span>
                <span
                  style={{ fontSize: '8.5px', lineHeight: '11px', color: '#64748B' }}
                >
                  Page {pageModel.pageNumber} of {pageModel.totalPages}
                </span>
              </div>
            </>
          )}

          {/* B. MODERN TIMELINE VERTICAL STEM */}
          {isModern &&
            stemSegments.map((seg, idx) => (
              <div
                key={`stem-${idx}`}
                className="absolute"
                style={{
                  left: `${mainArea.x + 7.6}px`,
                  top: `${seg.topY}px`,
                  width: '0.8px',
                  height: `${Math.max(0, seg.bottomY - seg.topY)}px`,
                  backgroundColor: palette.borderHex,
                }}
              />
            ))}

          {/* C. MAIN AREA FLOW BLOCKS */}
          {mainArea.blocks.map((block, bIdx) => {
            if (block.kind === 'section-header') {
              if (block.style === 'modern') {
                return (
                  <div
                    key={bIdx}
                    className="absolute flex items-center"
                    style={{
                      left: `${mainArea.x}px`,
                      top: `${block.y}px`,
                      width: `${mainArea.width}px`,
                      height: '20px',
                    }}
                  >
                    <div
                      className="rounded-full flex items-center justify-center shrink-0 z-10"
                      style={{
                        width: '17px',
                        height: '17px',
                        backgroundColor: palette.primaryHex,
                      }}
                    >
                      {renderModernSectionIcon(block.sectionKey)}
                    </div>
                    <div
                      className="ml-1.5 flex-1 font-bold uppercase pb-1"
                      style={{
                        fontFamily: fontOption.headingCss,
                        fontSize: '10.2px',
                        lineHeight: '13px',
                        letterSpacing: '0.07em',
                        color: palette.primaryDarkHex,
                        borderBottom: `1px solid ${palette.primaryHex}`,
                      }}
                    >
                      {block.title}
                    </div>
                  </div>
                );
              }

              if (block.style === 'academic') {
                return (
                  <div
                    key={bIdx}
                    className="absolute"
                    style={{
                      left: `${mainArea.x}px`,
                      top: `${block.y}px`,
                      width: `${mainArea.width}px`,
                    }}
                  >
                    {block.hasRuleAbove && (
                      <div
                        className="mb-2"
                        style={{ height: '0.8px', backgroundColor: '#64748B' }}
                      />
                    )}
                    <div
                      className="font-bold uppercase"
                      style={{
                        fontFamily: fontOption.headingCss,
                        fontSize: '9.8px',
                        lineHeight: '13px',
                        letterSpacing: '0.06em',
                        color: palette.primaryDarkHex,
                      }}
                    >
                      {block.title}
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={bIdx}
                  className="absolute text-center font-bold"
                  style={{
                    left: `${mainArea.x}px`,
                    top: `${block.y + 2}px`,
                    width: `${mainArea.width}px`,
                    fontFamily: fontOption.headingCss,
                    fontSize: '10.5px',
                    lineHeight: '14px',
                    color: palette.primaryDarkHex,
                  }}
                >
                  {block.title}
                </div>
              );
            }

            const contentX = isModern ? mainArea.x + 20 : mainArea.x;
            const contentW = isModern ? mainArea.width - 20 : mainArea.width;

            const timelineDot = isModern ? (
              <div
                className="absolute rounded-full bg-white z-10"
                style={{
                  left: '-14.8px',
                  top: '3.2px',
                  width: '5.6px',
                  height: '5.6px',
                  border: `1.1px solid ${palette.primaryHex}`,
                }}
              />
            ) : null;

            if (block.kind === 'statement') {
              return (
                <div
                  key={bIdx}
                  className="absolute"
                  style={{
                    left: `${contentX}px`,
                    top: `${block.y}px`,
                    width: `${contentW}px`,
                    fontSize: '9.2px',
                    lineHeight: '13px',
                    color: '#334155',
                  }}
                >
                  {timelineDot}
                  {block.lines.map((ln, lIdx) => (
                    <div key={lIdx}>{ln}</div>
                  ))}
                </div>
              );
            }

            if (block.kind === 'credentials-grid') {
              return (
                <div
                  key={bIdx}
                  className="absolute grid grid-cols-3 gap-x-4 gap-y-2"
                  style={{
                    left: `${contentX}px`,
                    top: `${block.y}px`,
                    width: `${contentW}px`,
                  }}
                >
                  {block.items.map((item, idx) => (
                    <div key={idx}>
                      <div
                        className="font-bold"
                        style={{
                          fontSize: '8.2px',
                          lineHeight: '11px',
                          color: palette.primaryDarkHex,
                        }}
                      >
                        {item.label}
                      </div>
                      <div
                        className="break-all"
                        style={{ fontSize: '8.5px', lineHeight: '11.5px', color: '#334155' }}
                      >
                        {item.value}
                      </div>
                    </div>
                  ))}
                </div>
              );
            }

            if (block.kind === 'career-entry') {
              const subText = [block.position, block.meta].filter(Boolean).join(' · ');
              return (
                <div
                  key={bIdx}
                  className="absolute"
                  style={{
                    left: `${contentX}px`,
                    top: `${block.y}px`,
                    width: `${contentW}px`,
                  }}
                >
                  {timelineDot}
                  <div className="flex items-baseline justify-between gap-2">
                    <div
                      className="font-bold"
                      style={{ fontSize: '9.5px', lineHeight: '12.5px', color: '#0F172A' }}
                    >
                      {block.company}
                    </div>
                    {block.period && (
                      <div
                        className="font-bold shrink-0"
                        style={{ fontSize: '8.2px', lineHeight: '11px', color: '#64748B' }}
                      >
                        {block.period}
                      </div>
                    )}
                  </div>
                  <div
                    className={isAcademic ? 'font-bold' : 'italic'}
                    style={{ fontSize: '8.6px', lineHeight: '11.5px', color: '#334155' }}
                  >
                    {subText}
                  </div>
                  {block.descriptionLines.length > 0 && (
                    <div
                      className="mt-0.5"
                      style={{ fontSize: '8.6px', lineHeight: '11.8px', color: '#334155' }}
                    >
                      {block.descriptionLines.map((ln, lIdx) => (
                        <div key={lIdx}>{ln}</div>
                      ))}
                    </div>
                  )}
                </div>
              );
            }

            if (block.kind === 'education-entry') {
              return (
                <div
                  key={bIdx}
                  className="absolute"
                  style={{
                    left: `${contentX}px`,
                    top: `${block.y}px`,
                    width: `${contentW}px`,
                  }}
                >
                  {timelineDot}
                  <div className="flex items-baseline justify-between gap-2">
                    <div
                      className="font-bold"
                      style={{ fontSize: '9.4px', lineHeight: '12.2px', color: '#0F172A' }}
                    >
                      {block.degreeLine}
                    </div>
                    {block.period && (
                      <div
                        className="font-bold shrink-0"
                        style={{ fontSize: '8.2px', lineHeight: '11px', color: '#64748B' }}
                      >
                        {block.period}
                      </div>
                    )}
                  </div>
                  {block.institutionLine && (
                    <div
                      style={{ fontSize: '8.5px', lineHeight: '11.2px', color: '#334155' }}
                    >
                      {block.institutionLine}
                    </div>
                  )}
                </div>
              );
            }

            if (block.kind === 'publication-entry') {
              return (
                <div
                  key={bIdx}
                  className="absolute"
                  style={{
                    left: `${contentX}px`,
                    top: `${block.y}px`,
                    width: `${contentW}px`,
                    fontSize: '8.8px',
                    lineHeight: '12.2px',
                    color: '#0F172A',
                  }}
                >
                  {timelineDot}
                  {block.fullLines.map((ln, lIdx) => (
                    <div key={lIdx}>{ln}</div>
                  ))}
                </div>
              );
            }

            if (block.kind === 'activity-entry') {
              return (
                <div
                  key={bIdx}
                  className="absolute"
                  style={{
                    left: `${contentX}px`,
                    top: `${block.y}px`,
                    width: `${contentW}px`,
                  }}
                >
                  {timelineDot}
                  <div className="flex items-baseline justify-between gap-2">
                    <div
                      className="font-bold"
                      style={{ fontSize: '9.2px', lineHeight: '12px', color: '#0F172A' }}
                    >
                      {block.eventName}
                    </div>
                    {block.period && (
                      <div
                        className="font-bold shrink-0"
                        style={{ fontSize: '8.2px', lineHeight: '11px', color: '#64748B' }}
                      >
                        {block.period}
                      </div>
                    )}
                  </div>
                  {block.metaLine && (
                    <div
                      style={{ fontSize: '8.4px', lineHeight: '11px', color: '#64748B' }}
                    >
                      {block.metaLine}
                    </div>
                  )}
                  {block.descriptionLines.length > 0 && (
                    <div
                      className="mt-0.5"
                      style={{ fontSize: '8.5px', lineHeight: '11.5px', color: '#334155' }}
                    >
                      {block.descriptionLines.map((ln, lIdx) => (
                        <div key={lIdx}>{ln}</div>
                      ))}
                    </div>
                  )}
                </div>
              );
            }

            if (block.kind === 'academic-split') {
              const colW = (mainArea.width - 28) / 2;
              return (
                <div
                  key={bIdx}
                  className="absolute"
                  style={{
                    left: `${mainArea.x}px`,
                    top: `${block.y}px`,
                    width: `${mainArea.width}px`,
                    height: `${block.height}px`,
                    borderTop: '0.8px solid #64748B',
                    paddingTop: '10px',
                  }}
                >
                  <div className="flex items-stretch h-full">
                    <div style={{ width: `${colW}px`, paddingRight: '14px' }}>
                      <div
                        className="font-bold uppercase mb-2"
                        style={{
                          fontFamily: fontOption.headingCss,
                          fontSize: '9.5px',
                          lineHeight: '12px',
                          letterSpacing: '0.06em',
                          color: palette.primaryDarkHex,
                        }}
                      >
                        {block.leftTitle}
                      </div>
                      <div className="space-y-2">
                        {block.leftItems.map((it, i) => (
                          <div key={i}>
                            <div
                              className="font-bold"
                              style={{ fontSize: '8.8px', lineHeight: '11.5px', color: '#0F172A' }}
                            >
                              {it.title}
                            </div>
                            {it.subtitle && (
                              <div
                                style={{ fontSize: '8.2px', lineHeight: '10.5px', color: '#334155' }}
                              >
                                {it.subtitle}
                              </div>
                            )}
                            {it.period && (
                              <div
                                style={{ fontSize: '8px', lineHeight: '10.5px', color: '#64748B' }}
                              >
                                {it.period}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    <div style={{ width: '0.8px', backgroundColor: '#64748B' }} />

                    <div style={{ width: `${colW}px`, paddingLeft: '14px' }}>
                      <div
                        className="font-bold uppercase mb-2"
                        style={{
                          fontFamily: fontOption.headingCss,
                          fontSize: '9.5px',
                          lineHeight: '12px',
                          letterSpacing: '0.06em',
                          color: palette.primaryDarkHex,
                        }}
                      >
                        {block.rightTitle}
                      </div>
                      <div className="space-y-2">
                        {block.rightItems.map((it, i) => (
                          <div key={i}>
                            <div
                              className="font-bold"
                              style={{ fontSize: '8.8px', lineHeight: '11.5px', color: '#0F172A' }}
                            >
                              {it.title}
                            </div>
                            {it.subtitle && (
                              <div
                                style={{ fontSize: '8.2px', lineHeight: '10.5px', color: '#334155' }}
                              >
                                {it.subtitle}
                              </div>
                            )}
                            {it.period && (
                              <div
                                style={{ fontSize: '8px', lineHeight: '10.5px', color: '#64748B' }}
                              >
                                {it.period}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              );
            }

            if (block.kind === 'table-segment') {
              return (
                <div
                  key={bIdx}
                  className="absolute"
                  style={{
                    left: `${mainArea.x}px`,
                    top: `${block.y}px`,
                    width: `${mainArea.width}px`,
                  }}
                >
                  {block.showSectionTitle && (
                    <div
                      className="text-center font-bold mb-1.5"
                      style={{
                        fontFamily: fontOption.headingCss,
                        fontSize: '10.5px',
                        lineHeight: '14px',
                        color: palette.primaryDarkHex,
                      }}
                    >
                      {block.sectionTitle}
                    </div>
                  )}

                  <table
                    className="w-full border-collapse table-fixed"
                    style={{ border: '0.6px solid #0F172A' }}
                  >
                    <thead>
                      <tr>
                        {block.columns.map((col, cIdx) => (
                          <th
                            key={cIdx}
                            className="text-white font-bold text-center"
                            style={{
                              width: `${col.width}px`,
                              height: '22px',
                              backgroundColor: palette.primaryHex,
                              border: '0.6px solid #0F172A',
                              fontFamily: fontOption.headingCss,
                              fontSize: '9px',
                              lineHeight: '12px',
                              padding: '0 4px',
                            }}
                          >
                            {col.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {block.rows.map((row, rIdx) => (
                        <tr
                          key={rIdx}
                          style={{
                            height: `${row.height}px`,
                            backgroundColor: row.shaded ? palette.tintBgHex : '#FFFFFF',
                          }}
                        >
                          {row.cells.map((cell, cIdx) => (
                            <td
                              key={cIdx}
                              className="align-top"
                              style={{
                                border: '0.6px solid #0F172A',
                                padding: '5px 6px',
                                fontSize: '8.8px',
                                lineHeight: '11.8px',
                                color: '#0F172A',
                              }}
                            >
                              <div className={cell.bold ? 'font-bold' : ''}>
                                {cell.lines.map((ln, lIdx) => (
                                  <div key={lIdx}>{ln}</div>
                                ))}
                              </div>
                              {cell.subLines && cell.subLines.length > 0 && (
                                <div
                                  className="mt-0.5"
                                  style={{
                                    fontSize: '8.2px',
                                    lineHeight: '10.8px',
                                    color: '#475569',
                                  }}
                                >
                                  {cell.subLines.map((ln, lIdx) => (
                                    <div key={lIdx}>{ln}</div>
                                  ))}
                                </div>
                              )}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            }

            return null;
          })}

          {/* D. SUBTLE PAGE FOOTER */}
          {layout.pages.length > 1 && (
            <div
              className="absolute text-right"
              style={{
                left: `${
                  isModern && pageModel.pageNumber === 1 && modernSidebar ? mainArea.x : 36
                }px`,
                width: `${
                  isModern && pageModel.pageNumber === 1 && modernSidebar
                    ? mainArea.width
                    : A4_WIDTH_PT - 72
                }px`,
                top: `${A4_HEIGHT_PT - 24}px`,
                fontSize: '8px',
                lineHeight: '10px',
                color: '#64748B',
              }}
            >
              Page {pageModel.pageNumber} of {pageModel.totalPages}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Live Preview & Style Controls Toolbar (Hidden on Print) */}
      <div
        data-tour="cv-preview-toolbar"
        className="print-hide print:hidden bg-white border border-slate-200/80 rounded-2xl p-3.5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3"
      >
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onBackToEditor}
            className="min-h-11 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-xs font-semibold transition-colors cursor-pointer"
          >
            <PencilSquareIcon className="w-4 h-4 shrink-0" />
            <span>Edit Selection</span>
          </button>

          <div className="w-36">
            <FormDropdown
              options={templateDropdownOptions}
              value={theme}
              onChange={(val) => onThemeChange(val as CVTemplateType)}
              placeholder="Template"
            />
          </div>

          <div className="w-48">
            <FormDropdown
              options={fontDropdownOptions}
              value={fontStyle}
              onChange={(val) => onFontStyleChange(val as CVFontStyle)}
              placeholder="Font Style"
            />
          </div>

          <div className="w-44">
            <FormDropdown
              options={colorDropdownOptions}
              value={colorTheme}
              onChange={(val) => onColorThemeChange(val as CVColorThemeId)}
              placeholder="Color Theme"
            />
          </div>

          {identity.photoUrl && onIncludePhotoChange && (
            <button
              type="button"
              onClick={() => onIncludePhotoChange(!includePhoto)}
              className={`min-h-11 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                includePhoto
                  ? 'border-primary bg-sky-50/70 text-primary'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-primary hover:text-primary'
              }`}
              title={includePhoto ? 'Click to hide profile photo' : 'Click to show profile photo'}
            >
              <User className="w-3.5 h-3.5 shrink-0" />
              <span>{includePhoto ? 'Photo: On' : 'Photo: Off'}</span>
            </button>
          )}
        </div>

        <div
          data-tour="cv-preview-export"
          className="flex flex-wrap items-center justify-between lg:justify-end gap-2"
        >
          <span className="text-xs font-medium text-slate-500 tabular-nums mr-1">
            {layout.pages.length} {layout.pages.length === 1 ? 'A4 Page' : 'A4 Pages'}
          </span>

          <button
            type="button"
            onClick={handlePrint}
            className="min-h-11 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-xs font-semibold transition-colors cursor-pointer"
          >
            <PrinterIcon className="w-4 h-4 shrink-0" />
            <span>Print CV</span>
          </button>

          <button
            type="button"
            disabled={isExportingPdf}
            onClick={() => void handleDownloadPdf()}
            className="min-h-11 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer disabled:opacity-50"
          >
            <ArrowDownTrayIcon className="w-4 h-4 shrink-0" />
            <span>{isExportingPdf ? 'Exporting PDF...' : 'Download PDF'}</span>
          </button>
        </div>
      </div>

      {/* Paginated A4 Sheet Canvas */}
      <div
        ref={stageContainerRef}
        data-tour="cv-preview-sheet"
        className="w-full rounded-2xl bg-slate-100/80 border border-slate-200/80 p-3 sm:p-6 print:bg-white print:border-none print:p-0"
      >
        {!hasAnySection ? (
          <div className="bg-white rounded-2xl border border-slate-200 py-14 px-6 text-center text-sm text-slate-500">
            No CV sections or Professional Statement selected yet. Return to Configure to select records.
          </div>
        ) : (
          <div
            id="cv-print-sheet"
            className="flex flex-col items-center gap-6 print:block"
          >
            {layout.pages.map((pageModel) => renderPage(pageModel))}
          </div>
        )}
      </div>
    </div>
  );
};
