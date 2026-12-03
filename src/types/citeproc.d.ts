declare module 'citeproc' {
  export interface CslName {
    family?: string;
    given?: string;
    literal?: string;
    'non-dropping-particle'?: string;
    'dropping-particle'?: string;
    suffix?: string;
  }

  export interface CslDateParts {
    'date-parts'?: Array<Array<number | string>>;
    literal?: string;
  }

  export interface CslItem {
    id: string;
    type: string;
    title?: string;
    author?: CslName[];
    editor?: CslName[];
    issued?: CslDateParts;
    accessed?: CslDateParts;
    'container-title'?: string;
    volume?: string;
    issue?: string;
    page?: string;
    publisher?: string;
    'publisher-place'?: string;
    DOI?: string;
    ISSN?: string;
    ISBN?: string;
    PMID?: string;
    URL?: string;
    abstract?: string;
    [key: string]: unknown;
  }

  export interface CslSys {
    retrieveLocale: (lang: string) => string;
    retrieveItem: (id: string) => CslItem;
  }

  export interface CslBibResult {
    maxoffset?: number;
    entryspacing?: number;
    linespacing?: number;
    hangingindent?: boolean;
    second_field_align?: string | false;
    bibstart?: string;
    bibend?: string;
  }

  export interface CslCitationCluster {
    citationID?: string;
    citationItems: Array<{
      id: string;
      locator?: string;
      label?: string;
      prefix?: string;
      suffix?: string;
      'suppress-author'?: boolean;
      'author-only'?: boolean;
    }>;
    properties: {
      noteIndex: number;
    };
  }

  export class Engine {
    constructor(sys: CslSys, styleXml: string, lang?: string, forceLang?: boolean);
    updateItems(ids: string[]): void;
    makeCitationCluster(items: Array<{ id: string; 'suppress-author'?: boolean; 'author-only'?: boolean }>): string;
    processCitationCluster(
      citation: CslCitationCluster,
      citationsPre: Array<[string, number]>,
      citationsPost: Array<[string, number]>
    ): [Record<string, unknown>, Array<[number, string, string]>];
    makeBibliography(): [CslBibResult, string[]] | false;
  }

  const CSL: {
    Engine: typeof Engine;
    PROCESSOR_VERSION?: string;
  };
  export default CSL;
}
